// One tiny Claude Haiku call through the metered gateway. Run: npx tsx scripts/claude-smoke.ts
import "../server/env";
import { claudeJson } from "../server/llm";
const schema = { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"], additionalProperties: false };
console.log(await claudeJson({ purpose: "smoke", system: "Extract start and destination place names as they'd appear on a map. Empty string if missing.", user: "bhaiya Kempegowda airport se Google campus le chalo", schema, maxTokens: 80 }).catch((e) => (e as Error).message));
