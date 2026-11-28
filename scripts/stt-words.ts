// Transcribe audio with Chirp 3 and print word timings (seconds). Run: npx tsx scripts/stt-words.ts <file> [offsetSeconds]
import "../server/env";
import fs from "node:fs";
import { record, vertexToken } from "../server/llm";

(async () => {
  const file = process.argv[2];
  const offset = Number(process.argv[3] ?? 0);
  const audio = fs.readFileSync(file);
  const p = process.env.GOOGLE_CLOUD_PROJECT!;
  const t0 = Date.now();
  const res = await fetch(`https://us-speech.googleapis.com/v2/projects/${p}/locations/us/recognizers/_:recognize`, {
    method: "POST",
    headers: { authorization: `Bearer ${await vertexToken()}`, "x-goog-user-project": p, "content-type": "application/json" },
    body: JSON.stringify({ config: { autoDecodingConfig: {}, model: "chirp_3", languageCodes: ["hi-IN", "en-IN"], features: { enableWordTimeOffsets: true, enableAutomaticPunctuation: true } }, content: audio.toString("base64") }),
  });
  const j = (await res.json()) as { results?: { alternatives?: { transcript?: string; words?: { word: string; startOffset?: string; endOffset?: string }[] }[] }[]; error?: { message: string } };
  record({ provider: "vertex", model: "chirp3-stt", purpose: "stt-words", ok: res.ok, status: res.status, ms: Date.now() - t0, inTok: res.ok ? Math.round(audio.length / 16000) : 0, outTok: 0, images: 0, error: j.error?.message });
  if (!res.ok) return console.log("ERROR", j.error?.message);
  const sec = (s?: string) => (s ? Number(s.replace("s", "")) : 0) + offset;
  for (const r of j.results ?? []) {
    const a = r.alternatives?.[0];
    if (!a?.words?.length) continue;
    console.log(`[${sec(a.words[0].startOffset).toFixed(2)}–${sec(a.words[a.words.length - 1].endOffset).toFixed(2)}] ${a.transcript}`);
    console.log("   " + a.words.map((w) => `${w.word}@${sec(w.startOffset).toFixed(2)}`).join(" "));
  }
})();
