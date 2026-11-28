// Browser speech: recognition (Web Speech API) and text-to-speech. No API keys needed.
// Chrome/Edge/Android Chrome support recognition; other browsers fall back to typing.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { level } from "./audio";
import { apiUrl } from "./base";
type AnyRec = any;

export interface Alt { text: string; confidence: number }
export interface ListenHandlers {
  onInterim?: (text: string) => void;
  onSpeechStart?: () => void;
  onFinal: (alts: Alt[]) => void;
  onError: (code: "silence" | "no-speech" | "not-allowed" | "network" | "aborted" | "unsupported" | string) => void;
  onEnd?: () => void;
}

const Ctor: AnyRec =
  typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;

// Voice engine: "browser" (Web Speech API, no key) or "sarvam" (premium Indian voices via our server).
let engine: "browser" | "sarvam" = "browser";
export function setEngine(e: "browser" | "sarvam") { engine = e; }
export function currentEngine() { return engine; }
// Server voice for replies (Chirp 3 HD or Sarvam) even when listening uses the browser.
let cloudTts = false;
export function setCloudTts(v: boolean) { cloudTts = v; }
export const cloudVoice = () => cloudTts;

const canRecord = () => typeof window !== "undefined" && "MediaRecorder" in window && Boolean(navigator.mediaDevices?.getUserMedia);
export const recognitionSupported = (): boolean => (engine === "sarvam" ? canRecord() : Boolean(Ctor));
export const ttsSupported = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window;

export const SILENCE_MS = 8000;

/** Sarvam path: record with MediaRecorder, stop on end of speech, transcribe on the server. */
function listenSarvam(h: ListenHandlers): () => void {
  let stopped = false;
  let rec: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let raf = 0;
  const cleanup = () => {
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => {});
  };
  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch {
      h.onError("not-allowed");
      return;
    }
    if (stopped) { cleanup(); return; }
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      cleanup();
      if (stopped) return;
      if (!heard) { h.onError("silence"); h.onEnd?.(); return; }
      const blob = new Blob(chunks, { type: rec?.mimeType || "audio/webm" });
      h.onInterim?.("…");
      try {
        const res = await fetch(apiUrl("/api/stt"), { method: "POST", headers: { "Content-Type": blob.type || "audio/webm" }, body: blob });
        if (res.status === 429) { engine = "browser"; throw new Error("429"); } // server voice limit: use the browser's speech from now on
        if (!res.ok) throw new Error(String(res.status));
        const j = (await res.json()) as { transcript: string };
        if (j.transcript?.trim()) h.onFinal([{ text: j.transcript.trim(), confidence: 0.9 }]);
        else h.onError("no-speech");
      } catch {
        h.onError("network");
      }
      h.onEnd?.();
    };
    rec.start(250);
    // Simple voice-activity detection for end of speech.
    ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(an);
    const buf = new Uint8Array(an.fftSize);
    const t0 = performance.now();
    let heard = false, lastLoud = t0, loudSince = 0;
    const tick = (now: number) => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      level.current = level.current * 0.6 + Math.min(1, rms * 5) * 0.4;
      if (rms > 0.035) {
        if (!loudSince) loudSince = now;
        if (!heard && now - loudSince > 140) { heard = true; h.onSpeechStart?.(); }
        lastLoud = now;
      } else loudSince = 0;
      const endOfSpeech = heard && now - lastLoud > 1100;
      const silent = !heard && now - t0 > SILENCE_MS;
      const tooLong = now - t0 > 14000;
      if (endOfSpeech || silent || tooLong) { if (rec?.state === "recording") rec.stop(); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  })();
  return () => {
    stopped = true;
    try { if (rec?.state === "recording") rec.stop(); } catch { /* ignore */ }
    cleanup();
  };
}

/** Start one listening turn. Returns a function that stops it. */
export function listen(lang: string, h: ListenHandlers): () => void {
  if (engine === "sarvam" && canRecord()) return listenSarvam(h);
  if (!Ctor) {
    h.onError("unsupported");
    return () => {};
  }
  const rec: AnyRec = new Ctor();
  rec.lang = lang;
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 3;
  let heard = false;
  let done = false;
  const silence = setTimeout(() => {
    if (!heard && !done) {
      done = true;
      try { rec.abort(); } catch { /* ignore */ }
      h.onError("silence");
    }
  }, SILENCE_MS);

  rec.onspeechstart = () => { heard = true; h.onSpeechStart?.(); };
  rec.onresult = (e: AnyRec) => {
    heard = true;
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        const alts: Alt[] = [];
        for (let j = 0; j < r.length; j++) alts.push({ text: r[j].transcript.trim(), confidence: r[j].confidence ?? 0 });
        if (!done) { done = true; clearTimeout(silence); h.onFinal(alts); }
      } else interim += r[0].transcript;
    }
    if (interim) h.onInterim?.(interim);
  };
  rec.onerror = (e: AnyRec) => {
    clearTimeout(silence);
    if (done) return;
    done = true;
    h.onError(e.error === "no-speech" ? "silence" : e.error);
  };
  rec.onend = () => {
    clearTimeout(silence);
    if (!done) { done = true; h.onError(heard ? "no-speech" : "silence"); }
    h.onEnd?.();
  };
  try {
    rec.start();
  } catch {
    clearTimeout(silence);
    h.onError("aborted");
  }
  return () => {
    done = true;
    clearTimeout(silence);
    try { rec.abort(); } catch { /* ignore */ }
  };
}

// ---------- text to speech ----------

let voices: SpeechSynthesisVoice[] = [];
function loadVoices() {
  if (!ttsSupported()) return;
  voices = window.speechSynthesis.getVoices();
}
if (ttsSupported()) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const l = lang.toLowerCase();
  const base = l.split("-")[0];
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace("_", "-").toLowerCase();
  return (
    voices.find((v) => norm(v) === l && /google/i.test(v.name)) ||
    voices.find((v) => norm(v) === l) ||
    voices.find((v) => norm(v).startsWith(base))
  );
}

export function hasVoiceFor(lang: string): boolean {
  return Boolean(pickVoice(lang));
}

let currentUtterance: SpeechSynthesisUtterance | null = null;

let currentAudio: HTMLAudioElement | null = null;

async function speakSarvam(text: string, lang: string, rate: number, my: number): Promise<boolean> {
  try {
    const res = await fetch(apiUrl("/api/tts"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang, pace: rate }) });
    if (!res.ok) return false;
    const blob = await res.blob();
    if (my !== speakSeq) return true; // a newer line started while this one was loading
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    currentAudio = audio;
    let tick = 0;
    await new Promise<void>((resolve) => {
      const done = () => { clearInterval(tick); URL.revokeObjectURL(url); resolve(); };
      audio.onended = done;
      audio.onerror = done;
      audio.onpause = () => { if (audio.currentTime < audio.duration) done(); };
      // Pulse the orb while the voice plays.
      tick = window.setInterval(() => { level.current = Math.min(1, level.current + 0.25); }, 140);
      audio.play().catch(done);
    });
    return true;
  } catch {
    return false;
  }
}

/** Speak and resolve when finished (with a safety timeout; some browsers drop `onend`). */
let speakSeq = 0;
export async function speak(text: string, lang: string, rate = 1): Promise<void> {
  // One voice at a time: a new line always cuts the previous one (no two voices talking over each other).
  stopSpeaking();
  const my = ++speakSeq;
  if ((engine === "sarvam" || cloudTts) && text && (await speakSarvam(text, lang, rate, my))) return;
  if (my !== speakSeq) return;
  return speakBrowser(text, lang, rate);
}

function speakBrowser(text: string, lang: string, rate = 1): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsSupported() || !text) return resolve();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    currentUtterance = u;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(guard);
      resolve();
    };
    const guard = setTimeout(finish, 2500 + text.length * 95 / rate);
    u.onend = finish;
    u.onerror = finish;
    window.speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  speakSeq++;
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }
  if (ttsSupported()) window.speechSynthesis.cancel();
  currentUtterance = null;
}
