// One gateway for every model call: Claude (Haiku / Sonnet only), Gemini via Vertex AI and
// Gemini via Google AI Studio. Every call is metered (tokens, cost, latency, status) into
// DATA_DIR/usage.json, Google endpoints are health-monitored, and a hard budget stops calls.
// Keys come from the environment only and are never logged or sent to the browser.

import { addShared, federatedGoogleToken, federationConfigured, onVercel, refreshShared, sharedOverBudget, sharedStore, sharedSpend } from "./cloud";
import Anthropic from "@anthropic-ai/sdk";
import { waitUntil } from "@vercel/functions";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// ---------- prices (USD per 1M tokens; images per image) ----------
// Claude: platform docs. Gemini: aistudio.google.com/docs/pricing (paid tier, Nov 2026).
export const PRICES: Record<string, { in: number; out: number; image?: number }> = {
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  // Google Cloud TTS Chirp 3 HD: $30 per 1M characters (characters counted as input)
  "chirp3-hd": { in: 30, out: 0 },
  // Chirp 3 speech-to-text: ~$0.016 per minute; seconds counted as input → $0.000267/s
  "chirp3-stt": { in: 267, out: 0 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "gemini-3.1-flash-lite": { in: 0.25, out: 1.5 },
  "gemini-3.5-flash-lite": { in: 0.3, out: 2.5 },
  "gemini-nano-banana-2.1": { in: 1.5, out: 7.5, image: 0.0336 },
  "gemini-3.1-flash-image": { in: 0.5, out: 3, image: 0.067 },
};
/** Only these Claude models may ever be called (demo budget). */
const CLAUDE_ALLOWED = new Set(["claude-haiku-5-5", "claude-sonnet-5-5"]);
export const MODELS = {
  claudeFast: "claude-haiku-5-5",
  claudeSmart: "claude-sonnet-5-5",
  gemini: process.env.GEMINI_MODEL || "gemini-3.1-flash-lite",
};

type Provider = "anthropic" | "vertex" | "aistudio";
export interface UsageEntry {
  at: string;
  provider: Provider;
  model: string;
  purpose: string;
  ok: boolean;
  status: number;
  ms: number;
  inTok: number;
  outTok: number;
  images: number;
  usd: number;
  error?: string;
}
interface Ledger {
  since: string;
  totalUsd: number;
  calls: number;
  byModel: Record<string, { calls: number; inTok: number; outTok: number; images: number; usd: number; errors: number }>;
  recent: UsageEntry[];
}

const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? "/tmp/bolq" : path.resolve("data"));
const FILE = path.join(DATA_DIR, "usage.json");
export const BUDGET_USD = Number(process.env.LLM_BUDGET_USD || 2);

function load(): Ledger {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8")) as Ledger;
  } catch {
    return { since: new Date().toISOString(), totalUsd: 0, calls: 0, byModel: {}, recent: [] };
  }
}
let ledger = load();
function save() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(ledger, null, 1));
  } catch { /* read-only fs: keep in memory */ }
}

export function costOf(model: string, inTok: number, outTok: number, images = 0): number {
  const p = PRICES[model];
  if (!p) return 0;
  return (inTok * p.in + outTok * p.out) / 1e6 + images * (p.image ?? 0);
}

export function record(e: Omit<UsageEntry, "at" | "usd"> & { usd?: number }) {
  const usd = e.usd ?? costOf(e.model, e.inTok, e.outTok, e.images);
  const entry: UsageEntry = { ...e, usd, at: new Date().toISOString() };
  ledger = load(); // re-read so several processes (server, scripts) never overwrite each other's entries
  ledger.totalUsd += usd;
  ledger.calls += 1;
  const m = (ledger.byModel[`${e.provider}:${e.model}`] ??= { calls: 0, inTok: 0, outTok: 0, images: 0, usd: 0, errors: 0 });
  m.calls += 1; m.inTok += e.inTok; m.outTok += e.outTok; m.images += e.images; m.usd += usd; if (!e.ok) m.errors += 1;
  ledger.recent = [entry, ...ledger.recent].slice(0, 200);
  save();
  // On Vercel the function may pause right after the response; keep it alive until the shared total is written.
  const write = addShared(usd);
  if (onVercel) waitUntil(write);
  const tag = e.ok ? "ok" : `FAIL ${e.status} ${e.error ?? ""}`;
  console.log(`[llm] ${e.provider}/${e.model} ${e.purpose} ${tag} ${e.ms}ms in=${e.inTok} out=${e.outTok}${e.images ? ` img=${e.images}` : ""} $${usd.toFixed(5)} (total $${ledger.totalUsd.toFixed(4)} / $${BUDGET_USD})`);
  return entry;
}

export function usage() {
  ledger = load(); // pick up build-script calls too
  const google = ledger.recent.filter((r) => r.provider !== "anthropic");
  const health = (p: Provider) => {
    const rs = ledger.recent.filter((r) => r.provider === p).slice(0, 20);
    const last = rs[0];
    return { recentCalls: rs.length, errors: rs.filter((r) => !r.ok).length, lastStatus: last?.status ?? null, lastAt: last?.at ?? null, avgMs: rs.length ? Math.round(rs.reduce((a, r) => a + r.ms, 0) / rs.length) : null };
  };
  return {
    budgetUsd: BUDGET_USD,
    shared: sharedStore ? sharedSpend() : undefined,
    spentUsd: Math.round(ledger.totalUsd * 1e5) / 1e5,
    leftUsd: Math.max(0, Math.round((BUDGET_USD - ledger.totalUsd) * 1e5) / 1e5),
    calls: ledger.calls,
    since: ledger.since,
    byModel: ledger.byModel,
    monitor: { vertex: health("vertex"), aistudio: health("aistudio"), anthropic: health("anthropic"), googleErrorsRecent: google.slice(0, 20).filter((r) => !r.ok).map((r) => ({ at: r.at, provider: r.provider, status: r.status, error: r.error })) },
    recent: ledger.recent.slice(0, 15),
    available: available(),
  };
}

/** True once this server's total or the shared total (all Vercel instances) reaches a cap. */
export async function overBudget() {
  ledger = load();
  if (sharedStore) await refreshShared(10_000);
  return ledger.totalUsd >= BUDGET_USD || sharedOverBudget(BUDGET_USD);
}

export function available() {
  return {
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY) && !anthropicBadKey,
    aistudio: Boolean(process.env.GEMINI_API_KEY),
    vertex: Boolean(process.env.GOOGLE_CLOUD_PROJECT),
  };
}
export const anyModel = () => { const a = available(); return a.anthropic || a.aistudio || a.vertex; };

// ---------- Claude ----------
let anthropic: Anthropic | null = null;
let anthropicBadKey = false; // a rejected key is not retried until restart

export async function claudeJson<T>(opts: { purpose: string; system: string; user: string; schema: object; model?: string; maxTokens?: number }): Promise<T> {
  const model = opts.model ?? MODELS.claudeFast;
  if (!CLAUDE_ALLOWED.has(model)) throw new Error(`Model ${model} is not allowed (Haiku or Sonnet only)`);
  if (!process.env.ANTHROPIC_API_KEY || anthropicBadKey) throw new Error("Anthropic key not set or rejected");
  if (await overBudget()) throw new Error("AI budget reached");
  anthropic ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 10_000 });
  const t0 = Date.now();
  try {
    const r = await anthropic.messages.create({
      model,
      max_tokens: opts.maxTokens ?? 400,
      thinking: { type: "disabled" },
      output_config: { effort: "low", format: { type: "json_schema", schema: opts.schema } },
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
    } as Anthropic.MessageCreateParamsNonStreaming);
    record({ provider: "anthropic", model, purpose: opts.purpose, ok: r.stop_reason !== "refusal", status: 200, ms: Date.now() - t0, inTok: r.usage.input_tokens, outTok: r.usage.output_tokens, images: 0 });
    if (r.stop_reason === "refusal") throw new Error("Model declined");
    const block = r.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") throw new Error("No answer");
    return JSON.parse(block.text) as T;
  } catch (e) {
    const status = (e as { status?: number }).status ?? 0;
    if (status === 401 || status === 403) anthropicBadKey = true;
    if (status) record({ provider: "anthropic", model, purpose: opts.purpose, ok: false, status, ms: Date.now() - t0, inTok: 0, outTok: 0, images: 0, error: (e as Error).message.slice(0, 120) });
    throw e;
  }
}

// ---------- Gemini (Vertex AI first, AI Studio as fallback) ----------
let vToken: { v: string; exp: number } | null = null;
let vertexDownUntil = 0;

export function vertexToken(): Promise<string> {
  if (onVercel && federationConfigured()) return federatedGoogleToken();
  if (vToken && vToken.exp > Date.now()) return Promise.resolve(vToken.v);
  return new Promise((resolve, reject) => {
    const cmd = process.platform === "win32" ? "gcloud.cmd" : "gcloud";
    execFile(cmd, ["auth", "application-default", "print-access-token"], { timeout: 15_000, shell: process.platform === "win32" }, (err, out) => {
      if (err || !out.trim().startsWith("ya29")) return reject(new Error("No Google Cloud credentials (gcloud ADC)"));
      vToken = { v: out.trim(), exp: Date.now() + 40 * 60_000 };
      resolve(vToken.v);
    });
  });
}

interface GeminiPart { text?: string; inlineData?: { mimeType: string; data: string } }
interface GeminiResp {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  error?: { code: number; message: string };
}

async function geminiCall(provider: "vertex" | "aistudio", model: string, body: object, purpose: string, imagesOut = 0): Promise<GeminiResp> {
  let url: string;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (provider === "vertex") {
    const p = process.env.GOOGLE_CLOUD_PROJECT!;
    const loc = process.env.GOOGLE_CLOUD_LOCATION || "global";
    const host = loc === "global" ? "aiplatform.googleapis.com" : `${loc}-aiplatform.googleapis.com`;
    url = `https://${host}/v1/projects/${p}/locations/${loc}/publishers/google/models/${model}:generateContent`;
    headers.authorization = `Bearer ${await vertexToken()}`;
  } else {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    headers["x-goog-api-key"] = process.env.GEMINI_API_KEY!;
  }
  const t0 = Date.now();
  let status = 0;
  try {
    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(45_000) });
    status = res.status;
    const j = (await res.json()) as GeminiResp;
    const u = j.usageMetadata ?? {};
    const inTok = u.promptTokenCount ?? 0;
    const outTok = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0);
    const imgs = imagesOut ? (j.candidates?.[0]?.content?.parts ?? []).filter((p) => p.inlineData).length : 0;
    // Image models bill images per image; don't double count their image tokens.
    const usd = imagesOut ? costOf(model, inTok, 0, imgs) : undefined;
    record({ provider, model, purpose, ok: res.ok, status, ms: Date.now() - t0, inTok, outTok: imagesOut ? 0 : outTok, images: imgs, usd, error: res.ok ? undefined : j.error?.message?.slice(0, 160) });
    if (!res.ok) throw Object.assign(new Error(j.error?.message ?? `HTTP ${status}`), { status });
    return j;
  } catch (e) {
    if (!status) record({ provider, model, purpose, ok: false, status: 0, ms: Date.now() - t0, inTok: 0, outTok: 0, images: 0, error: (e as Error).message.slice(0, 160) });
    throw e;
  }
}

/** Gemini with failover: Vertex (project tesselle) → AI Studio. A failing Vertex is skipped for 5 minutes. */
export async function gemini(model: string, body: object, purpose: string, imagesOut = 0): Promise<GeminiResp & { via: Provider }> {
  if (await overBudget()) throw new Error("AI budget reached");
  const a = available();
  const order: ("vertex" | "aistudio")[] = [];
  const via = process.env.GEMINI_VIA;
  if (a.vertex && Date.now() > vertexDownUntil && via !== "aistudio") order.push("vertex");
  if (a.aistudio && via !== "vertex") order.push("aistudio");
  let last: unknown = new Error("No Gemini access configured");
  for (const p of order) {
    try {
      return { ...(await geminiCall(p, model, body, purpose, imagesOut)), via: p };
    } catch (e) {
      last = e;
      // Rate limits (429) are temporary; anything else takes Vertex out of rotation for 5 minutes.
      if (p === "vertex" && (e as { status?: number }).status !== 429) vertexDownUntil = Date.now() + 5 * 60_000;
    }
  }
  throw last;
}

export async function geminiJson<T>(opts: { purpose: string; system: string; user: string; schema: object; model?: string }): Promise<T> {
  const r = await gemini(opts.model ?? MODELS.gemini, {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts: [{ text: opts.user }] }],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: opts.schema, maxOutputTokens: 400, temperature: 0.2 },
  }, opts.purpose);
  const txt = r.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  return JSON.parse(txt) as T;
}

let claudeDownUntil = 0;
/** Structured JSON from the cheapest working model: Claude Haiku first, Gemini as backup. */
export async function smartJson<T>(opts: { purpose: string; system: string; user: string; schema: object }): Promise<T & { _via: string }> {
  const a = available();
  // Claude first; if it fails (key revoked, outage, rate limit) Gemini answers, and Claude is skipped for
  // 3 minutes so riders don't wait on a failing call every time.
  if (a.anthropic && Date.now() > claudeDownUntil) {
    try { return { ...(await claudeJson<T>(opts)), _via: MODELS.claudeFast }; } catch (e) {
      if ((e as Error).message === "AI budget reached") throw e;
      claudeDownUntil = Date.now() + 3 * 60_000;
    }
  }
  return { ...(await geminiJson<T>(opts)), _via: MODELS.gemini };
}
