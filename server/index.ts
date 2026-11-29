// Bolq API server.
// - Serves the built app (dist/) on PORT (default 3000).
// - Mock ONDC/Beckn mobility flow: search → select → init → confirm (TRV11-style, simplified).
// - Signs one QR ticket for the whole multi-leg trip.
// - Logs anonymous spoken trip requests as demand data for the transit authority.
// - Optional AI parsing (/api/parse) when ANTHROPIC_API_KEY is set; otherwise "key not set".
// Starts with no secrets and no .env file.

import "./env";
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CITIES, getCity, getLandmark } from "../shared/data";
import { plan } from "../shared/planner";
import type { Plan, Pref } from "../shared/types";
import { aiAsk, aiAvailable, aiParse } from "./ai";
import { available as modelAccess, overBudget, usage } from "./llm";
import { demandSummary, logDemand } from "./demand";
import { geoHealth, haversine, reversePlace, searchPlaces } from "./geo";
import { planTrip, transitStats } from "./trip";
import { extractTrip, type TripAsk } from "../shared/extract";
import type { GeoPoint } from "../shared/trip";
import { smartJson } from "./llm";
import { recordHit, summary } from "./analytics";
import { waitUntil } from "@vercel/functions";
import { chirpAvailable, chirpStt, chirpTts, geminiStt, sarvamAvailable, sarvamStt, sarvamTts } from "./voice";
import { available as llmAvailable } from "./llm";
const geminiSttAvailable = () => { const a = llmAvailable(); return a.vertex || a.aistudio; };

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
// Production (Docker): PORT, default 3000. Development: API on 8787 behind Vite's proxy.
const PORT = Number(process.env.API_PORT ?? (process.env.NODE_ENV === "production" ? process.env.PORT ?? 3000 : 8787));
const TICKET_SECRET = process.env.TICKET_SECRET || "bolq-demo-secret-not-for-production";

const app = express();
// The Android app (capacitor://, https://localhost) calls this server across origins.
app.use("/api", (req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Bolq-Hint");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: "200kb" }));

// ---------- health & config ----------
app.get("/api/health", (_req, res) => res.json({ ok: true, service: "bolq", time: new Date().toISOString() }));
app.get("/api/config", (_req, res) =>
  res.json({
    ai: aiAvailable() ? "enabled" : "key not set",
    models: modelAccess(),
    voice: sarvamAvailable() ? "sarvam" : "browser",
    tts: chirpAvailable() ? "chirp" : sarvamAvailable() ? "sarvam" : "browser",
    stt: geminiSttAvailable() ? "gemini" : chirpAvailable() ? "chirp" : sarvamAvailable() ? "sarvam" : "browser",
    cities: CITIES.map((c) => ({ id: c.id, name: c.name })),
    payments: "simulated (no real money)",
    network: "mock Beckn/ONDC mobility provider",
  }),
);

// ---------- mock Beckn / ONDC mobility ----------
interface TripReq { cityId: string; fromId: string; toId: string; pax: number; isReturn: boolean; pref: Pref }

function readTrip(body: unknown): TripReq | string {
  const b = body as Partial<TripReq>;
  if (!b || typeof b.cityId !== "string" || typeof b.fromId !== "string" || typeof b.toId !== "string") return "cityId, fromId and toId are required";
  const city = getCity(b.cityId);
  if (!getLandmark(city, b.fromId) || !getLandmark(city, b.toId)) return "unknown landmark";
  const pax = Math.min(10, Math.max(1, Math.round(Number(b.pax) || 1)));
  const pref: Pref = b.pref === "fastest" || b.pref === "least_walking" ? b.pref : "cheapest";
  return { cityId: city.id, fromId: b.fromId, toId: b.toId, pax, isReturn: Boolean(b.isReturn), pref };
}

function context(action: string, cityId: string, txn?: string) {
  return {
    domain: "ONDC:TRV11",
    action,
    version: "2.0.1",
    bap_id: "bolq.app",
    bpp_id: "mock-transit.bolq.app",
    city: `std:${cityId}`,
    transaction_id: txn ?? crypto.randomUUID(),
    message_id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };
}

const quotes = new Map<string, { plan: Plan; at: number }>();
setInterval(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [k, v] of quotes) if (v.at < cutoff) quotes.delete(k);
}, 60_000).unref();

app.post("/api/beckn/search", (req, res) => {
  const t = readTrip(req.body);
  if (typeof t === "string") return res.status(400).json({ error: t });
  const city = getCity(t.cityId);
  const set = plan(city, getLandmark(city, t.fromId)!, getLandmark(city, t.toId)!, t.pax, t.isReturn, t.pref);
  res.json({
    context: context("on_search", city.id),
    message: {
      catalog: {
        providers: (["cheapest", "fastest", "least_walking"] as Pref[]).map((k) => ({
          id: `option-${k}`,
          descriptor: { name: k },
          items: [{ id: set.byPref[k].id, price: { currency: "INR", value: String(set.byPref[k].total) }, legs: set.byPref[k].legs.map((l) => l.mode) }],
        })),
      },
    },
  });
});

// Server recomputes the fare so the client can't change the price.
app.post("/api/beckn/select", (req, res) => {
  const t = readTrip(req.body);
  if (typeof t === "string") return res.status(400).json({ error: t });
  const city = getCity(t.cityId);
  const p = plan(city, getLandmark(city, t.fromId)!, getLandmark(city, t.toId)!, t.pax, t.isReturn, t.pref).chosen;
  const quoteId = crypto.randomUUID();
  quotes.set(quoteId, { plan: p, at: Date.now() });
  res.json({
    context: context("on_select", city.id),
    message: {
      order: {
        quote_id: quoteId,
        quote: {
          price: { currency: "INR", value: String(p.total) },
          breakup: [
            ...p.legs.filter((l) => l.fareTotal > 0).map((l) => ({ title: `${l.mode}: ${l.from.en} → ${l.to.en}`, price: l.fareTotal * (p.isReturn ? 2 : 1) })),
            ...(p.discount.amount ? [{ title: `discount (${p.discount.kind}, ${p.discount.pct}%)`, price: -p.discount.amount }] : []),
          ],
        },
        plan: p,
      },
    },
  });
});

app.post("/api/beckn/init", (req, res) => {
  const q = quotes.get(String(req.body?.quoteId));
  if (!q) return res.status(404).json({ error: "quote expired, please search again" });
  res.json({
    context: context("on_init", q.plan.cityId),
    message: {
      order: {
        quote_id: req.body.quoteId,
        payment: {
          collected_by: "BAP",
          type: "PRE-ORDER",
          params: { amount: String(q.plan.total), currency: "INR" },
          uri: `upi://pay?pa=mock-transit@upi&am=${q.plan.total}&cu=INR&tn=Bolq%20trip`,
          note: "Simulated payment. No real money moves in this prototype.",
        },
      },
    },
  });
});

function signTicket(payload: string): string {
  return crypto.createHmac("sha256", TICKET_SECRET).update(payload).digest("base64url").slice(0, 22);
}

app.post("/api/beckn/confirm", (req, res) => {
  const { quoteId, payment } = req.body ?? {};
  const q = quotes.get(String(quoteId));
  if (!q) return res.status(404).json({ error: "quote expired, please search again" });
  const method = payment?.method;
  if (!["voice", "biometric", "pin"].includes(method)) return res.status(400).json({ error: "payment approval missing" });
  quotes.delete(String(quoteId));
  const orderId = `BQ${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
  const p = q.plan;
  const payload = [
    "BOLQ1", orderId, p.cityId, `${p.fromId}>${p.toId}`, `pax=${p.pax}`, p.isReturn ? "ret" : "one", `inr=${p.total}`,
    p.legs.map((l) => l.mode[0].toUpperCase()).join(""), new Date().toISOString().slice(0, 10),
  ].join("|");
  res.json({
    context: context("on_confirm", p.cityId),
    message: {
      order: {
        id: orderId,
        state: "ACTIVE",
        payment: { status: "PAID", method, amount: p.total },
        ticket: { qrPayload: payload, signature: signTicket(payload), validFor: "today" },
        plan: p,
      },
    },
  });
});

app.post("/api/ticket/verify", (req, res) => {
  const { qrPayload, signature } = req.body ?? {};
  res.json({ valid: typeof qrPayload === "string" && signTicket(qrPayload) === signature });
});

// ---------- demand data ----------
app.post("/api/demand", (req, res) => {
  logDemand(req.body);
  res.status(204).end();
});
app.get("/api/demand", (req, res) => res.json(demandSummary(String(req.query.city ?? "indore"))));

// ---------- ride-hailing bookings (simulated partner apps) ----------
const rideBookings: { id: string; at: number; appId: string; kind: string; price: number; cityId: string }[] = [];
app.post("/api/rides/book", (req, res) => {
  const b = req.body ?? {};
  if (typeof b.appId !== "string" || typeof b.price !== "number") return res.status(400).json({ error: "appId and price required" });
  const id = `RB${Date.now().toString(36).toUpperCase()}`;
  rideBookings.push({ id, at: Date.now(), appId: b.appId, kind: String(b.kind), price: b.price, cityId: String(b.cityId) });
  if (rideBookings.length > 500) rideBookings.shift();
  res.json({ bookingId: id, status: "CONFIRMED", note: "Simulated booking. Real integrations: Namma Yatri via ONDC/Beckn; others via partner APIs." });
});

// ---------- premium voice (Sarvam AI, optional) ----------
// Paid voice on a public server: short texts only, a per-person limit, and the shared spending cap.
// When any of these says no, the app quietly uses the phone's own voice instead.
const voiceHits = new Map<string, number[]>();
function voiceLimited(ip: string) {
  const now = Date.now();
  const h = (voiceHits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  h.push(now);
  voiceHits.set(ip, h);
  return h.length > 80;
}
app.post("/api/stt", express.raw({ type: ["audio/*", "application/octet-stream"], limit: "4mb" }), async (req, res) => {
  if (voiceLimited(req.ip ?? "x") || (await overBudget())) return res.status(429).json({ error: "voice limit reached; using the browser's speech" });
  const type = String(req.headers["content-type"] ?? "audio/webm");
  // What the rider is answering ("their name", "yes or no", "a place in Chennai"): helps the ear a lot.
  const hint = String(req.headers["x-bolq-hint"] ?? "").replace(/[^\p{L}\p{N} ,.'-]/gu, "").slice(0, 100);
  // Gemini first (fast, Hinglish in Latin letters, cheap), then Chirp 3, then Sarvam; the app falls back to the phone's own.
  if (geminiSttAvailable()) {
    try { const r = await geminiStt(req.body as Buffer, type, hint); return res.json({ ...r, via: "gemini" }); } catch { /* next */ }
  }
  if (chirpAvailable()) {
    try { return res.json({ ...(await chirpStt(req.body as Buffer)), via: "chirp" }); } catch { /* fall back */ }
  }
  if (!sarvamAvailable()) return res.status(501).json({ error: "key not set", hint: "Set SARVAM_API_KEY for premium Indian-language speech." });
  try {
    res.json(await sarvamStt(req.body as Buffer, type));
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : "STT failed" });
  }
});
app.post("/api/tts", async (req, res) => {
  const text = String(req.body?.text ?? "").slice(0, 400);
  if (!text) return res.status(400).json({ error: "text is required" });
  if (voiceLimited(req.ip ?? "x") || (await overBudget())) return res.status(429).json({ error: "voice limit reached; using the phone's voice" });
  if (chirpAvailable()) {
    try {
      return res.type("audio/mpeg").send(await chirpTts(text, String(req.body?.lang ?? "hi-IN"), Number(req.body?.pace ?? 1)));
    } catch { /* fall through to Sarvam / browser */ }
  }
  if (!sarvamAvailable()) return res.status(501).json({ error: "key not set" });
  try {
    const audio = await sarvamTts(text, String(req.body?.lang ?? "hi-IN"), Number(req.body?.pace ?? 1));
    res.type("audio/mpeg").send(audio);
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : "TTS failed" });
  }
});

// ---------- optional AI (metered, budget-capped, rate-limited) ----------
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now();
  const h = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  h.push(now);
  hits.set(ip, h);
  return h.length > 40;
}
// ---------- visit analytics (read-only summary at /stats) ----------
const hitCount = new Map<string, number[]>();
app.post("/api/hit", (req, res) => {
  const ip = req.ip ?? "x", now = Date.now();
  const h = (hitCount.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  h.push(now); hitCount.set(ip, h);
  if (h.length > 150) return res.status(429).json({ ok: false });
  const b = (req.body ?? {}) as Record<string, string>;
  const ua = String(req.headers["user-agent"] ?? "");
  const write = recordHit({
    vid: b.vid, sid: b.sid, name: b.name, detail: b.detail, platform: b.platform, lang: b.lang, ref: b.ref,
    device: /Mobi|Android|iPhone/i.test(ua) ? "mobile" : /iPad|Tablet/i.test(ua) ? "tablet" : "desktop",
    country: String(req.headers["x-vercel-ip-country"] ?? ""), region: String(req.headers["x-vercel-ip-country-region"] ?? ""), city: String(req.headers["x-vercel-ip-city"] ?? ""),
  }).catch((e) => console.warn("[hit]", (e as Error).message));
  if (process.env.VERCEL) waitUntil(write);
  res.json({ ok: true });
});
app.get("/api/stats", async (_req, res) => {
  try { res.json(await summary()); } catch (e) { res.status(502).json({ error: (e as Error).message }); }
});

app.get("/api/usage", (_req, res) => res.json({ ...usage(), geo: geoHealth, transit: transitStats() }));

// ---------- real places, routes and trips (all India) ----------
const num = (v: unknown) => (v === undefined || v === "" ? undefined : Number(v));
app.get("/api/geo/search", async (req, res) => {
  const q = String(req.query.q ?? "").trim();
  if (q.length < 2) return res.json([]);
  const lat = num(req.query.lat), lon = num(req.query.lon);
  try { res.json(await searchPlaces(q, lat !== undefined && lon !== undefined ? { lat, lon } : undefined)); } catch (e) { res.status(502).json({ error: (e as Error).message }); }
});
app.get("/api/geo/reverse", async (req, res) => {
  const lat = num(req.query.lat), lon = num(req.query.lon);
  if (lat === undefined || lon === undefined) return res.status(400).json({ error: "lat and lon required" });
  try { res.json(await reversePlace(lat, lon)); } catch (e) { res.status(502).json({ error: (e as Error).message }); }
});
app.post("/api/trip/plan", async (req, res) => {
  const f = req.body?.from as GeoPoint | undefined, t = req.body?.to as GeoPoint | undefined;
  if (!f?.lat || !t?.lat) return res.status(400).json({ error: "from and to with lat/lon required" });
  try { res.json(await planTrip(f, t, Math.min(6, Math.max(1, Number(req.body?.pax ?? 1))), req.body?.when, Boolean(req.body?.isReturn))); } catch (e) { res.status(500).json({ error: (e as Error).message }); }
});

/** Understand a spoken trip request and find the places on the map. */
app.post("/api/understand", async (req, res) => {
  const text = String(req.body?.text ?? "").slice(0, 300);
  const near = req.body?.near as { lat: number; lon: number } | undefined;
  const area = String(req.body?.area ?? "").slice(0, 80);
  const look = async (q?: string) => (q ? (await searchPlaces(q, near).catch(() => []))[0] ?? null : null);
  const far = (p: { lat: number; lon: number } | null, q?: string) =>
    Boolean(p && near && haversine(near, p) > 250 && !(q && /delhi|mumbai|bengaluru|bangalore|chennai|kolkata|hyderabad|pune|airport|station|junction|central|terminal/i.test(q)));
  let ask: (TripAsk & { _via?: string }) | null = extractTrip(text);
  let from = null as Awaited<ReturnType<typeof look>>, to = null as Awaited<ReturnType<typeof look>>;
  if (ask) [from, to] = await Promise.all([look(ask.from), look(ask.to)]);
  // Ask the model when the rules miss, or when speech probably misheard a local name (the match is in another state).
  const unsure = !ask || !ask.to || (ask.to && !to) || (ask.from && !from) || far(to, ask?.to) || far(from, ask?.from);
  if (unsure && aiAvailable() && !limited(req.ip ?? "x")) {
    try {
      const a = await smartJson<{ from: string; to: string; mode: string; when_iso: string; pax: number; pref: string; is_return: boolean }>({
        purpose: "understand",
        schema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, mode: { type: "string", enum: ["auto", "cab", "bike", "metro", "any"] }, when_iso: { type: "string" }, pax: { type: "integer" }, pref: { type: "string", enum: ["cheapest", "fastest", "least_walking", "none"] }, is_return: { type: "boolean" } }, required: ["from", "to", "mode", "when_iso", "pax", "pref", "is_return"], additionalProperties: false },
        system: `You read one spoken travel request from a rider in India (any Indian language or mix). It came through speech recognition, so local place names may be misheard (e.g. "egg more" = Egmore, "perun goody" = Perungudi, "majestic" = Kempegowda bus station). ${area ? `The rider is in or near ${area}; prefer real places there.` : ""} Now is ${new Date().toISOString()} (IST = UTC+5:30). Return the start place and destination as they'd appear on a map in English, adding the city (e.g. "Perungudi, Chennai"). Empty string if not said. mode: the ride type they asked for, or any. when_iso: ISO time if they want it later, else "". pax: travellers (0 if not said). pref: cheapest/fastest/least_walking/none. is_return: true if they also want to come back ("wapas bhi aana hai").`,
        user: text,
      });
      if (a.to || a.from) {
        ask = { from: a.from || undefined, to: a.to || undefined, mode: (a.mode as TripAsk["mode"]) || ask?.mode, when: a.when_iso || ask?.when, pax: a.pax || ask?.pax, pref: a.pref !== "none" ? (a.pref as TripAsk["pref"]) : ask?.pref, book: ask?.book, isReturn: a.is_return || ask?.isReturn, _via: a._via };
        [from, to] = await Promise.all([look(ask.from), look(ask.to)]);
      }
    } catch { /* rules only */ }
  }
  if (!ask) return res.json({ ask: null });
  // Still in another state? Don't plan a 1,400 km cab ride: hand back so the app can ask "did you mean…?"
  const check = far(to, ask.to) || far(from, ask.from);
  res.json({ ask, from, to, check });
});

// Setup answers the simple rules missed ("haan bhai jod do sab", "mera naam Ashfaque hai", "PhonePe se karna").
app.post("/api/onboard", async (req, res) => {
  const text = String(req.body?.text ?? "").slice(0, 200);
  const step = String(req.body?.step ?? "").slice(0, 20);
  if (!text || !aiAvailable() || limited(req.ip ?? "x")) return res.json({ yes: false, no: false, name: "", apps: [], upi: "" });
  try {
    const a = await smartJson<{ yes: boolean; no: boolean; name: string; apps: string[]; upi: string }>({
      purpose: "onboard",
      schema: { type: "object", properties: { yes: { type: "boolean" }, no: { type: "boolean" }, name: { type: "string" }, apps: { type: "array", items: { type: "string", enum: ["uber", "ola", "rapido", "nammayatri"] } }, upi: { type: "string", enum: ["gpay", "phonepe", "paytm", "bhim", "amazonpay", ""] } }, required: ["yes", "no", "name", "apps", "upi"], additionalProperties: false },
      system: `A rider is setting up a voice travel app and answered one setup question out loud (any Indian language or mix; speech recognition may garble words). Step: "${step}" (hello = asked their name; location = may we use location; consent = may we scan installed apps; rides = which ride apps to link; upi = which UPI app is main; payments = keep payment choices; voicepay = turn on small voice payments). yes/no: did they agree or decline. name: their first name in Latin letters if they said it, else "". apps: ride apps they named ("sab"/"all" = all four). upi: the UPI app they want as main, else "".`,
      user: text,
    });
    res.json(a);
  } catch {
    res.json({ yes: false, no: false, name: "", apps: [], upi: "" });
  }
});

app.post("/api/ask", async (req, res) => {
  if (!aiAvailable()) return res.status(501).json({ error: "key not set" });
  if (limited(req.ip ?? "x")) return res.status(429).json({ error: "Too many AI requests, try again in a few minutes" });
  const q = String(req.body?.q ?? "").slice(0, 300);
  if (!q) return res.status(400).json({ error: "q is required" });
  try {
    res.json(await aiAsk(q, String(req.body?.context ?? ""), String(req.body?.lang ?? "hinglish")));
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : "AI answer failed" });
  }
});

app.post("/api/parse", async (req, res) => {
  if (!aiAvailable()) return res.status(501).json({ error: "key not set", hint: "Set ANTHROPIC_API_KEY or GEMINI_API_KEY to enable AI understanding. Rule-based understanding works without it." });
  if (limited(req.ip ?? "x")) return res.status(429).json({ error: "Too many AI requests, try again in a few minutes" });
  const text = String(req.body?.text ?? "").slice(0, 500);
  const cityId = String(req.body?.cityId ?? "indore");
  if (!text) return res.status(400).json({ error: "text is required" });
  try {
    res.json(await aiParse(text, getCity(cityId)));
  } catch (e) {
    res.status(502).json({ error: e instanceof Error ? e.message : "AI parse failed" });
  }
});

// ---------- static app ----------
const dist = path.join(root, "dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
} else {
  app.get("/", (_req, res) => res.type("text").send("Bolq API is running. Run `npm run build` (or use Docker) to serve the app here."));
}

// On Vercel the app is exported as a function (api/index.ts); everywhere else it listens.
if (!process.env.VERCEL) app.listen(PORT, () => console.log(`Bolq listening on http://localhost:${PORT}  (AI: ${aiAvailable() ? "enabled" : "key not set"})`));

export default app;
