// Generates Bolq's 3D icon set with Google's Gemini image model (Nano Banana), metered through
// server/llm.ts. Run: npx tsx scripts/gen-icons.ts [name ...]   (skips icons that already exist)
import "../server/env";
import fs from "node:fs";
import path from "node:path";
import { gemini, usage } from "../server/llm";

process.env.GEMINI_VIA = "vertex"; // image generation is billed on Vertex (AI Studio key has no image quota)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const MODEL = process.env.ICON_MODEL || "gemini-nano-banana-2.1";
const OUT = path.resolve("assets-src/icons");

const STYLE =
  "A single premium 3D icon for a voice-first travel app, part of one cohesive icon set. " +
  "Render style: soft glossy 3D, smooth rounded chunky forms, frosted glass and satin materials with an iridescent gradient of cyan (#5BE3FF), royal blue (#4D7CFF), violet (#9C5BFF) and pink (#FF6FD8), with one small warm gold (#FFD27A) accent. " +
  "Gentle top-left studio light, subtle rim light, soft inner glow, soft contact shadow under the object. " +
  "Three-quarter view, object centered and filling about 68% of the frame. " +
  "Background: plain deep midnight indigo gradient (#1a1240 at top-left to #07060f at bottom-right) with a faint violet glow behind the object, filling the whole square image edge to edge, no border, no frame. " +
  "No text, no letters, no numbers, no logos, no brand marks, no watermark, no people.";

export const ICONS: Record<string, string> = {
  metro: "a sleek modern metro train car seen from the front at an angle, rounded nose, glowing headlights",
  bus: "a modern city bus, rounded boxy shape, big windows",
  train: "an Indian suburban local train (EMU) front coach with a rounded front and a headlight",
  auto: "an Indian auto-rickshaw (three-wheeled tuk-tuk) with a canopy roof, cute and chunky",
  cab: "a compact hatchback taxi car with a small roof light",
  bike: "a motorbike (bike taxi) with a round headlight, side view at an angle",
  walk: "a pair of chunky sneakers stepping forward with two small footprint marks",
  wallet: "a digital wallet with a glowing payment card sliding out and two coins",
  ticket: "a transit ticket with a QR code pattern and a perforated edge",
  route: "a map pin standing on a curved dotted route line that ends in a small dot",
  guide: "a navigation arrow cursor pointing up-right inside a soft ring, like a GPS guide",
  agents: "one glowing central orb connected by thin light beams to four smaller orbs around it, an AI agent network",
  shield: "a shield with a sound-wave cutout and a small check mark, voice payment security",
  mic: "a rounded studio microphone with three sound-wave arcs",
};

async function gen(name: string) {
  const file = path.join(OUT, `${name}.png`);
  if (fs.existsSync(file)) return console.log("skip", name);
  const r = await gemini(MODEL, {
    contents: [{ role: "user", parts: [{ text: `${STYLE}\n\nThe object: ${ICONS[name]}.` }] }],
    generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "1:1", imageSize: "1K" } },
  }, `icon:${name}`, 1);
  const img = r.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
  if (!img) throw new Error(`no image for ${name}`);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(file, Buffer.from(img.data, "base64"));
  console.log("saved", name, "via", r.via);
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(ICONS);
for (const n of names) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try { await gen(n); break; } catch (e) {
      const rate = (e as { status?: number }).status === 429;
      console.log(rate ? `rate-limited on ${n}, waiting` : `FAILED ${n} ${(e as Error).message.slice(0, 160)}`);
      if (!rate) break;
      await sleep(35_000 * (attempt + 1));
    }
  }
  await sleep(8_000);
}
const u = usage();
console.log(`spent so far $${u.spentUsd} of $${u.budgetUsd}`);
