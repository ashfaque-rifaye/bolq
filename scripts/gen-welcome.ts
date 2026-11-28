// Renders the opening greeting with Google Chirp 3 HD (American English) into public/audio.
// Run: npx tsx scripts/gen-welcome.ts   (a few cents at most; metered in data/usage.json)
import "../server/env";
import fs from "node:fs";
import { chirpTts } from "../server/voice";

const TEXT = "Hey champ, welcome to Bolq! Just tell me where you want to go, and I'll take care of the rest.";
for (const v of (process.argv[2] ?? "Aoede,Zephyr,Puck").split(",")) {
  const mp3 = await chirpTts(TEXT, "en-US", 1, v);
  fs.writeFileSync(`public/audio/welcome-${v.toLowerCase()}.mp3`, mp3);
  console.log(v, mp3.length, "bytes");
}
