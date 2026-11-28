// Prints model usage and cost from data/usage.json.  Run: npm run usage
import "../server/env";
import { usage } from "../server/llm";

const u = usage();
console.log(`\nBolq AI usage since ${u.since.slice(0, 16).replace("T", " ")}  ·  $${u.spentUsd.toFixed(4)} of $${u.budgetUsd} budget  ·  ${u.calls} calls\n`);
console.table(Object.fromEntries(Object.entries(u.byModel).map(([k, m]) => [k, { calls: m.calls, errors: m.errors, "in tok": m.inTok, "out tok": m.outTok, images: m.images, "USD": Number(m.usd.toFixed(5)) }])));
console.log("Endpoint health (last 20 calls each):");
console.table(u.monitor ? { vertex: u.monitor.vertex, aistudio: u.monitor.aistudio, anthropic: u.monitor.anthropic } : {});
