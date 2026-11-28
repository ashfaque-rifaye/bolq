import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { record, vertexToken } from "./llm";

const CHIRP_LANGS = new Set(["bn-IN", "en-IN", "en-US", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "ta-IN", "te-IN"]);
const CACHE = path.join(process.env.DATA_DIR || (process.env.VERCEL ? "/tmp/bolq" : path.resolve("data")), "tts-cache");
let chirpDownUntil = 0;

export function chirpAvailable(): boolean {
  return Boolean(process.env.GOOGLE_CLOUD_PROJECT) && process.env.CHIRP !== "off" && Date.now() > chirpDownUntil;
}

/** Chirp 3 speech recognition (any Indian language, code-mixed speech, in the speaker's own script). */
export async function chirpStt(audio: Buffer): Promise<{ transcript: string; language: string | null }> {
  const p = process.env.GOOGLE_CLOUD_PROJECT!;
  const t0 = Date.now();
  const res = await fetch(`https://us-speech.googleapis.com/v2/projects/${p}/locations/us/recognizers/_:recognize`, {
    method: "POST",
    headers: { authorization: `Bearer ${await vertexToken()}`, "x-goog-user-project": p, "content-type": "application/json" },
    body: JSON.stringify({ config: { autoDecodingConfig: {}, model: "chirp_3", languageCodes: ["hi-IN", "en-IN"], features: { enableAutomaticPunctuation: true } }, content: audio.toString("base64") }),
    signal: AbortSignal.timeout(20_000),
  });
  const j = (await res.json()) as { results?: { alternatives?: { transcript?: string }[]; languageCode?: string }[]; error?: { message: string } };
  const secs = Math.max(1, Math.round(audio.length / 4000)); // ~32 kbps opus
  record({ provider: "vertex", model: "chirp3-stt", purpose: "stt", ok: res.ok, status: res.status, ms: Date.now() - t0, inTok: res.ok ? secs : 0, outTok: 0, images: 0, error: j.error?.message?.slice(0, 140) });
  if (!res.ok) throw new Error(j.error?.message ?? `STT ${res.status}`);
  const r = j.results ?? [];
  return { transcript: r.map((x) => x.alternatives?.[0]?.transcript ?? "").join(" ").trim(), language: r[0]?.languageCode ?? null };
}
/** Chirp 3 HD speech (MP3). Identical lines are cached on disk, so repeated prompts cost nothing. */
export async function chirpTts(text: string, lang: string, rate = 1, voiceName?: string): Promise<Buffer> {
  const code = CHIRP_LANGS.has(lang) ? lang : "hi-IN";
  const voice = `${code}-Chirp3-HD-${voiceName || process.env.CHIRP_VOICE || "Aoede"}`;
  const clean = text.slice(0, 600);
  const key = crypto.createHash("sha1").update(`${voice}|${rate}|${clean}`).digest("hex");
  const file = path.join(CACHE, `${key}.mp3`);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const t0 = Date.now();
  let status = 0;
  try {
    const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
      method: "POST",
      headers: { authorization: `Bearer ${await vertexToken()}`, "x-goog-user-project": process.env.GOOGLE_CLOUD_PROJECT!, "content-type": "application/json" },
      body: JSON.stringify({ input: { text: clean }, voice: { languageCode: code, name: voice }, audioConfig: { audioEncoding: "MP3", speakingRate: Math.min(1.4, Math.max(0.8, rate)) } }),
      signal: AbortSignal.timeout(15_000),
    });
    status = res.status;
    const j = (await res.json()) as { audioContent?: string; error?: { message: string } };
    record({ provider: "vertex", model: "chirp3-hd", purpose: "tts", ok: res.ok, status, ms: Date.now() - t0, inTok: res.ok ? clean.length : 0, outTok: 0, images: 0, error: j.error?.message?.slice(0, 140) });
    if (!res.ok || !j.audioContent) throw new Error(j.error?.message ?? `TTS ${status}`);
    const buf = Buffer.from(j.audioContent, "base64");
    try { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(file, buf); } catch { /* cache optional */ }
    return buf;
  } catch (e) {
    if (!status) chirpDownUntil = Date.now() + 5 * 60_000; // no credentials here (e.g. Docker): stop trying for a while
    throw e;
  }
}

// Voice for spoken replies, best first:
//  1. Google Cloud Text-to-Speech, Chirp 3 HD voices (project in GOOGLE_CLOUD_PROJECT, gcloud credentials)
//  2. Sarvam AI bulbul:v3 (SARVAM_API_KEY)
//  3. the browser's built-in voices (no server call)
// Premium Indian-language voice via Sarvam AI (optional; needs SARVAM_API_KEY).
// Speech-to-text: saaras:v4 with automatic language detection (works on code-mixed Hinglish).
// Text-to-speech: bulbul:v3 natural Indian voices.
// Without a key the app uses the browser's built-in speech, so it always starts.

const BASE = "https://api.sarvam.ai";

export function sarvamAvailable(): boolean {
  return Boolean(process.env.SARVAM_API_KEY);
}

export async function sarvamStt(audio: Buffer, mime: string): Promise<{ transcript: string; language: string | null }> {
  const form = new FormData();
  const ext = mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : mime.includes("wav") ? "wav" : "webm";
  form.append("file", new Blob([new Uint8Array(audio)], { type: mime || "audio/webm" }), `speech.${ext}`);
  form.append("model", "saaras:v4");
  form.append("mode", "transcribe");
  form.append("language_code", "unknown");
  const res = await fetch(`${BASE}/speech-to-text`, {
    method: "POST",
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY! },
    body: form,
  });
  if (!res.ok) throw new Error(`Sarvam STT ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { transcript: string; language_code: string | null };
  return { transcript: j.transcript ?? "", language: j.language_code ?? null };
}

const TTS_LANGS = new Set(["bn-IN", "en-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"]);

export async function sarvamTts(text: string, lang: string, pace = 1): Promise<Buffer> {
  const res = await fetch(`${BASE}/text-to-speech`, {
    method: "POST",
    headers: { "api-subscription-key": process.env.SARVAM_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: text.slice(0, 2400),
      language_code: TTS_LANGS.has(lang) ? lang : "hi-IN",
      model: "bulbul:v3",
      speaker: process.env.SARVAM_SPEAKER || "priya",
      pace: Math.min(2, Math.max(0.5, pace)),
      output_audio_codec: "mp3",
    }),
  });
  if (!res.ok) throw new Error(`Sarvam TTS ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { audios: string[] };
  return Buffer.from(j.audios[0], "base64");
}
