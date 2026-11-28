// Transcribe an audio file with Chirp 3. Run: npx tsx scripts/stt-smoke.ts <file>
import "../server/env";
import fs from "node:fs";
import { chirpStt } from "../server/voice";
console.log(await chirpStt(fs.readFileSync(process.argv[2])).catch((e) => (e as Error).message));
