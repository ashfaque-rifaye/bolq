// Tiny paid smoke test of each model route (a few hundred tokens each). Run: npx tsx scripts/llm-smoke.ts
import "../server/env";
import { getCity } from "../shared/data";
import { claudeJson, gemini, geminiJson, usage } from "../server/llm";

const schema = { type: "object", properties: { from: { type: "string" }, to: { type: "string" } }, required: ["from", "to"], additionalProperties: false };
const sys = "Extract the start and destination place names from the rider's sentence. Use \"\" if missing.";
const user = "bhaiya Egmore se Kilambakkam jaana hai, sasta wala";

async function step(name: string, fn: () => Promise<unknown>) {
  try { console.log(name, "→", JSON.stringify(await fn())); } catch (e) { console.log(name, "FAILED:", (e as Error).message.slice(0, 200)); }
}

await step("claude haiku", () => claudeJson({ purpose: "smoke", system: sys, user, schema, maxTokens: 100 }));
process.env.GEMINI_VIA = "";
await step("gemini vertex", async () => { const r = await gemini("gemini-3.1-flash-lite", { contents: [{ role: "user", parts: [{ text: `${sys}\n\n${user}\nReply as JSON {"from","to"}.` }] }], generationConfig: { responseMimeType: "application/json", maxOutputTokens: 60 } }, "smoke"); return { via: r.via, text: r.candidates?.[0]?.content?.parts?.[0]?.text }; });
process.env.GEMINI_VIA = "aistudio";
await step("gemini aistudio", () => geminiJson({ purpose: "smoke", system: sys, user, schema }));
void getCity;
const u = usage();
console.log("spent $", u.spentUsd, "calls", u.calls, JSON.stringify(u.byModel));
