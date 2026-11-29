// Real-geography trips for all of India: types, fares and ride-app quotes.
// Planning itself (metro graph + road routes) runs on the server: server/trip.ts.

import { RIDE_APPS, type AppId, type RideKind } from "./rides";

export interface GeoPoint { name: string; sub?: string; lat: number; lon: number }
export type TMode = "walk" | "auto" | "cab" | "bike" | "metro" | "suburban";

export interface TLine { name: string; ref: string; color: string; towards: string; stations: string[]; network: string }
export interface TLeg {
  mode: TMode;
  from: GeoPoint;
  to: GeoPoint;
  km: number;
  min: number;
  fare: number;
  /** Paid upfront as one QR ticket (metro / suburban) vs paid to a driver on the way (auto / cab). */
  payNow: boolean;
  line?: TLine;
  path: [number, number][];
  waitMin?: number;
}
export type OptionKind = "transit" | "auto" | "cab" | "bike" | "walk";
export interface TOption {
  id: string;
  kind: OptionKind;
  title: string;
  legs: TLeg[];
  min: number;
  fare: number;
  fareNow: number;
  fareLater: number;
  walkMin: number;
  departAt: string;
  arriveAt: string;
  tags: ("best" | "cheapest" | "fastest" | "least_walk")[];
  why: string;
  /** metro discount applied, e.g. { pct: 35, label: "group" } */
  discount?: { pct: number; label: "group" | "return"; saved: number };
}
export interface TripPlan { id: string; from: GeoPoint; to: GeoPoint; city: string; pax: number; when?: string; isReturn?: boolean; options: TOption[]; source: string }

/** Metro ticket discounts by city: the larger one applies, never both. Indore Metro: 30% off return tickets, 35% off groups of 3 or more. */
export const METRO_DISCOUNT: Record<string, { ret: number; group: number; groupMin: number }> = {
  Indore: { ret: 0.3, group: 0.35, groupMin: 3 },
};
export function metroDiscount(city: string, pax: number, isReturn: boolean): { pct: number; label: "group" | "return" } | null {
  const d = METRO_DISCOUNT[city];
  if (!d) return null;
  const g = pax >= d.groupMin ? d.group : 0, r = isReturn ? d.ret : 0;
  if (!g && !r) return null;
  return g >= r ? { pct: Math.round(g * 100), label: "group" } : { pct: Math.round(r * 100), label: "return" };
}

// ---------- fares (published city tariffs; approximate where a city has none listed) ----------
type Slab = [number, number][]; // [upToKm, fare]
const METRO_SLABS: Record<string, Slab> = {
  Delhi: [[2, 11], [5, 21], [12, 32], [21, 43], [32, 54], [999, 64]],
  Bengaluru: [[2, 10], [4, 20], [6, 30], [8, 40], [10, 50], [15, 60], [20, 70], [25, 80], [999, 90]],
  Chennai: [[2, 10], [5, 20], [12, 30], [21, 40], [999, 50]],
  Mumbai: [[3, 10], [12, 20], [18, 30], [999, 40]],
  Hyderabad: [[2, 12], [4, 18], [6, 30], [9, 40], [12, 50], [15, 55], [18, 60], [21, 66], [24, 70], [999, 75]],
  Kolkata: [[2, 5], [5, 10], [10, 15], [20, 20], [999, 25]],
};
const DEFAULT_METRO: Slab = [[2, 10], [5, 20], [12, 30], [21, 40], [999, 50]];
export function metroFare(city: string, km: number) {
  const s = METRO_SLABS[city] ?? DEFAULT_METRO;
  return s.find(([k]) => km <= k)![1];
}
export function suburbanFare(km: number) {
  return km <= 10 ? 5 : km <= 20 ? 10 : km <= 35 ? 15 : km <= 50 ? 20 : 25;
}
const AUTO: Record<string, [number, number, number]> = {
  // [base fare, base km, per km after]
  Bengaluru: [36, 2, 18], Delhi: [30, 1.5, 11], Chennai: [50, 1.8, 18], Mumbai: [26, 1.5, 17.14], Hyderabad: [30, 1.6, 15], Kolkata: [30, 2, 15],
};
export function autoFare(city: string, km: number) {
  const [b, bk, pk] = AUTO[city] ?? [30, 1.5, 15];
  return Math.round(b + Math.max(0, km - bk) * pk);
}
export function cabFare(km: number, min: number) { return Math.round(60 + km * 16 + min * 1.5); }
export function bikeFare(km: number) { return Math.round(20 + km * 7); }

// ---------- per-app quotes for a road trip ----------
export interface AppQuote { id: string; app: AppId; kind: RideKind; label: string; price: number; eta: number; surge: number; km: number; minutes: number }

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

export function appQuotes(city: string, km: number, minutes: number, seed: string, kinds?: RideKind[], now = new Date()): AppQuote[] {
  const hr = now.getHours();
  const peak = (hr >= 8 && hr <= 11) || (hr >= 17 && hr <= 21);
  const out: AppQuote[] = [];
  for (const app of Object.values(RIDE_APPS)) {
    for (const [kind, cfg] of Object.entries(app.kinds) as [RideKind, { label: string; factor: number }][]) {
      if (kinds?.length && !kinds.includes(kind)) continue;
      const base = kind === "auto" ? autoFare(city, km) : kind === "bike" ? bikeFare(km) : kind === "xl" ? Math.round(cabFare(km, minutes) * 1.45) : cabFare(km, minutes);
      const r = hash(`${app.id}|${kind}|${seed}|${hr}`);
      const surge = app.surgeMax > 1 ? Math.min(app.surgeMax, Math.round((1 + (peak ? 0.6 : 0.25) * r * (app.surgeMax - 1) * 2) * 100) / 100) : 1;
      const price = Math.round(base * cfg.factor * surge) + (app.id === "nammayatri" && kind === "auto" ? 10 : 0);
      const eta = 2 + Math.round(hash(`${app.id}|${kind}|eta|${seed}`) * 7);
      out.push({ id: `${app.id}-${kind}`, app: app.id, kind, label: `${app.name} ${cfg.label}`, price, eta, surge, km: Math.round(km * 10) / 10, minutes: Math.round(minutes) });
    }
  }
  return out;
}

export const MODE_COLOR: Record<TMode, string> = { walk: "#8f8fa8", auto: "#22c55e", cab: "#38bdf8", bike: "#a78bfa", metro: "#4d7cff", suburban: "#ff6fd8" };
export const MODE_NAME: Record<TMode, string> = { walk: "Walk", auto: "Auto", cab: "Cab", bike: "Bike taxi", metro: "Metro", suburban: "Local train" };

export function hhmm(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}
