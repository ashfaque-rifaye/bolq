// Running on Vercel: no gcloud, no writable disk, many short-lived instances.
//  - Google access tokens come from Vercel's OIDC identity, exchanged through Google Workload
//    Identity Federation for a service account (no Google key stored anywhere).
//  - The spending cap lives in a shared Redis (Upstash, via Vercel's KV env vars) so every
//    instance sees the same total; the local file ledger stays the source on a laptop / Docker.

export const onVercel = Boolean(process.env.VERCEL);

// ---------- keyless Google tokens ----------
let cached: { v: string; exp: number } | null = null;
export function federationConfigured() {
  return Boolean(process.env.GCP_WIF_PROVIDER && process.env.GCP_SERVICE_ACCOUNT);
}
export async function federatedGoogleToken(): Promise<string> {
  if (cached && cached.exp > Date.now()) return cached.v;
  const { getVercelOidcToken } = await import("@vercel/oidc");
  const subjectToken = await getVercelOidcToken();
  const sts = await fetch("https://sts.googleapis.com/v1/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
      audience: `//iam.googleapis.com/${process.env.GCP_WIF_PROVIDER}`,
      scope: "https://www.googleapis.com/auth/cloud-platform",
      requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
      subjectToken,
      subjectTokenType: "urn:ietf:params:oauth:token-type:jwt",
    }),
  });
  const s = (await sts.json()) as { access_token?: string; error_description?: string };
  if (!s.access_token) throw new Error(`Google STS: ${s.error_description ?? sts.status}`);
  const imp = await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${process.env.GCP_SERVICE_ACCOUNT}:generateAccessToken`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${s.access_token}` },
    body: JSON.stringify({ scope: ["https://www.googleapis.com/auth/cloud-platform"], lifetime: "3600s" }),
  });
  const t = (await imp.json()) as { accessToken?: string; error?: { message: string } };
  if (!t.accessToken) throw new Error(`Google impersonation: ${t.error?.message ?? imp.status}`);
  cached = { v: t.accessToken, exp: Date.now() + 45 * 60_000 };
  return cached.v;
}

// ---------- shared spending ----------
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const sharedStore = Boolean(KV_URL && KV_TOKEN);
const day = () => new Date().toISOString().slice(0, 10);
const shared = { total: 0, today: 0 };

async function kv(cmd: (string | number)[]): Promise<unknown> {
  const r = await fetch(KV_URL!, { method: "POST", headers: { authorization: `Bearer ${KV_TOKEN}`, "content-type": "application/json" }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(2000) });
  return ((await r.json()) as { result?: unknown }).result;
}
let readAt = 0;
/** Read the shared totals; with maxAgeMs, reuse a reading that is still that fresh. */
export async function refreshShared(maxAgeMs = 0) {
  if (!sharedStore) return shared;
  if (maxAgeMs && Date.now() - readAt < maxAgeMs) return shared;
  try {
    const [t, d] = await Promise.all([kv(["GET", "bolq:usd:total"]), kv(["GET", `bolq:usd:${day()}`])]);
    shared.total = Number(t ?? 0); shared.today = Number(d ?? 0);
    readAt = Date.now();
  } catch { /* keep last known */ }
  return shared;
}
/** Add a call's cost to the shared totals. The caller keeps the function alive until this settles. */
export function addShared(usd: number): Promise<void> {
  if (!sharedStore || !usd) return Promise.resolve();
  shared.total += usd; shared.today += usd;
  const v = usd.toFixed(8), key = `bolq:usd:${day()}`;
  return Promise.all([
    kv(["INCRBYFLOAT", "bolq:usd:total", v]).then((r) => { shared.total = Number(r); }),
    kv(["INCRBYFLOAT", key, v]).then((r) => { shared.today = Number(r); }),
    kv(["EXPIRE", key, 3 * 86400]),
  ]).then(() => {}, () => {});
}
export const DAILY_USD = Number(process.env.LLM_DAILY_USD || 0.5);
export function sharedOverBudget(totalCap: number) {
  return sharedStore && (shared.total >= totalCap || shared.today >= DAILY_USD);
}
export const sharedSpend = () => ({ ...shared });
if (sharedStore) void refreshShared();
