import { apiUrl } from "./base";
import type { LangCode, PayTier, Plan, Pref } from "../../shared/types";

async function call<T>(url: string, body?: unknown, timeoutMs = 6000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl(url), {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  } finally {
    clearTimeout(t);
  }
}

export interface TripReq { cityId: string; fromId: string; toId: string; pax: number; isReturn: boolean; pref: Pref }

export const api = {
  config: () => call<{ ai: string; payments: string; network: string }>("/api/config"),
  select: (t: TripReq) => call<{ message: { order: { quote_id: string; quote: { price: { value: string } }; plan: Plan } } }>("/api/beckn/select", t),
  init: (quoteId: string) => call<{ message: { order: { payment: { uri: string } } } }>("/api/beckn/init", { quoteId }),
  confirm: (quoteId: string, method: PayTier) =>
    call<{ message: { order: { id: string; ticket: { qrPayload: string; signature: string }; plan: Plan } } }>("/api/beckn/confirm", {
      quoteId,
      payment: { method, approvedAt: new Date().toISOString() },
    }),
  bookRide: (b: { appId: string; kind: string; price: number; cityId: string; from: { name: string; x: number; y: number }; to: { name: string; x: number; y: number } }) =>
    call<{ bookingId: string }>("/api/rides/book", b, 4000),
  logDemand: (d: TripReq & { lang: LangCode }) => call<void>("/api/demand", d, 3000).catch(() => undefined),
  demand: (cityId: string) => call<DemandSummary>(`/api/demand?city=${encodeURIComponent(cityId)}`),
  aiParse: (text: string, cityId: string) =>
    call<{ fromId: string; toId: string; pax: number; isReturn: boolean; pref: Pref | "none"; unknownPlace: string; hail: "none" | "auto" | "cab" | "bike"; _via?: string }>("/api/parse", { text, cityId }, 12000),
  ask: (q: string, context: string, lang: string) => call<{ say: string; lang: LangCode; _via?: string }>("/api/ask", { q, context, lang }, 12000),
  usage: () => call<Usage>("/api/usage"),
  onboard: (step: string, text: string) => call<{ yes: boolean; no: boolean; name: string; apps: string[]; upi: string }>("/api/onboard", { step, text }, 12000),
};

export interface DemandRoute { fromId: string; toId: string; count: number; usesMetro: boolean; from: { en: string; hi?: string }; to: { en: string; hi?: string } }
export interface DemandSummary {
  cityId: string;
  total: number;
  live: number;
  riders: number;
  metroShare: number;
  topRoutes: DemandRoute[];
  unserved: DemandRoute[];
  byHour: number[];
  byLang: Record<string, number>;
  byPref: Record<string, number>;
  hotspots: { id: string; name: { en: string; hi?: string }; count: number; x: number; y: number }[];
  stations: { x: number; y: number; color: string }[];
}

export interface Usage {
  budgetUsd: number;
  spentUsd: number;
  leftUsd: number;
  calls: number;
  since: string;
  byModel: Record<string, { calls: number; inTok: number; outTok: number; images: number; usd: number; errors: number }>;
  monitor: Record<"vertex" | "aistudio" | "anthropic", { recentCalls: number; errors: number; lastStatus: number | null; lastAt: string | null; avgMs: number | null }>;
  available: { anthropic: boolean; aistudio: boolean; vertex: boolean };
}
