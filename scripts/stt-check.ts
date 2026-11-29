// Compare speech recognition engines on spoken samples: Chirp 3 vs Gemini transcription.
// Usage: npx tsx scripts/stt-check.ts <dir-with-wav-files>
import "../server/env";
import fs from "node:fs";
import path from "node:path";
import { chirpStt, geminiStt } from "../server/voice";

const dir = process.argv[2];
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".wav"))) {
  const buf = fs.readFileSync(path.join(dir, f));
  const hint = f.split("__")[1]?.replace(".wav", "").replace(/-/g, " ") ?? "";
  let t = Date.now();
  const c = await chirpStt(buf).catch((e) => ({ transcript: `ERR ${e.message}` }));
  const cm = Date.now() - t; t = Date.now();
  const g = await geminiStt(buf, "audio/wav", hint).catch((e) => ({ transcript: `ERR ${e.message}` }));
  console.log(`${f}\n  chirp  ${cm}ms  ${c.transcript}\n  gemini ${Date.now() - t}ms  ${g.transcript}`);
}
