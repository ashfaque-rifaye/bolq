// Checks the keyless Google login used on Vercel (Vercel OIDC → Workload Identity → service account).
// npx tsx --env-file=.env.local scripts/wif-check.ts   (after `vercel env pull .env.local`)
import { federatedGoogleToken } from "../server/cloud";

const P = process.env.GOOGLE_CLOUD_PROJECT || "tesselle-demandfoundry";
const tok = await federatedGoogleToken();
console.log("token ok", tok.slice(0, 6) + "…");
const r = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
  method: "POST",
  headers: { authorization: `Bearer ${tok}`, "x-goog-user-project": P, "content-type": "application/json" },
  body: JSON.stringify({ input: { text: "Hi" }, voice: { languageCode: "en-US", name: "en-US-Chirp3-HD-Aoede" }, audioConfig: { audioEncoding: "MP3" } }),
});
console.log("chirp tts", r.status);
const g = await fetch(`https://aiplatform.googleapis.com/v1/projects/${P}/locations/global/publishers/google/models/gemini-3.1-flash-lite:generateContent`, {
  method: "POST",
  headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
  body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Say OK" }] }], generationConfig: { maxOutputTokens: 5 } }),
});
console.log("vertex gemini", g.status, (await g.text()).slice(0, 100).replace(/\s+/g, " "));
