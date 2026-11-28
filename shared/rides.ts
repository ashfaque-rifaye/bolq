// Ride-hailing agents: one agent per app (Uber, Ola, Rapido, Namma Yatri) "opens" the app,
// reads the fare and the pickup time, and reports back. In this prototype the fares are
// simulated from distance, time of day and each app's pricing style (deterministic, realistic).
// Real integrations: Namma Yatri runs on the open ONDC/Beckn network; others need partner APIs
// or on-device app automation.

import type { City, Point } from "./types";
import { autoFare, dist } from "./planner";

export type AppId = "uber" | "ola" | "rapido" | "nammayatri";
export type RideKind = "bike" | "auto" | "cab" | "xl";

export interface RideApp {
  id: AppId;
  name: string;
  glyph: string;
  tint: [string, string];
  wallet: string | null;
  ondc: boolean;
  note: string;
  kinds: Partial<Record<RideKind, { label: string; factor: number }>>;
  surgeMax: number;
}

export const RIDE_APPS: Record<AppId, RideApp> = {
  uber: {
    id: "uber", name: "Uber", glyph: "U", tint: ["#2b2b33", "#0b0b0f"], wallet: "Uber Cash", ondc: false,
    note: "Surge pricing at busy hours",
    kinds: { bike: { label: "Moto", factor: 1.05 }, auto: { label: "Auto", factor: 1.08 }, cab: { label: "Go", factor: 1.1 }, xl: { label: "XL", factor: 1.12 } },
    surgeMax: 1.45,
  },
  ola: {
    id: "ola", name: "Ola", glyph: "O", tint: ["#c6f05a", "#5aa02c"], wallet: "Ola Money", ondc: false,
    note: "Often cheaper on cabs",
    kinds: { bike: { label: "Bike", factor: 1.0 }, auto: { label: "Auto", factor: 1.04 }, cab: { label: "Mini", factor: 1.02 }, xl: { label: "Prime SUV", factor: 1.08 } },
    surgeMax: 1.35,
  },
  rapido: {
    id: "rapido", name: "Rapido", glyph: "R", tint: ["#ffe27a", "#f2b705"], wallet: "Rapido Wallet", ondc: false,
    note: "Cheapest bikes and autos",
    kinds: { bike: { label: "Bike", factor: 0.86 }, auto: { label: "Auto", factor: 0.93 }, cab: { label: "Cab Economy", factor: 0.97 } },
    surgeMax: 1.2,
  },
  nammayatri: {
    id: "nammayatri", name: "Namma Yatri", glyph: "N", tint: ["#7fd3ff", "#2a7de1"], wallet: null, ondc: true,
    note: "Open network (ONDC), zero commission: the driver keeps the full fare",
    kinds: { auto: { label: "Auto", factor: 0.97 }, cab: { label: "Cab", factor: 0.95 } },
    surgeMax: 1.0,
  },
};
export const APP_IDS = Object.keys(RIDE_APPS) as AppId[];

export const KIND_SEATS: Record<RideKind, number> = { bike: 1, auto: 3, cab: 4, xl: 6 };
export const KIND_NAME: Record<RideKind, string> = { bike: "Bike", auto: "Auto", cab: "Cab", xl: "XL cab" };

export interface Place { id?: string; name: string; x: number; y: number }

export interface Quote {
  id: string;
  app: AppId;
  kind: RideKind;
  label: string;
  price: number;
  eta: number;
  surge: number;
  km: number;
  minutes: number;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
}

function basePrice(city: City, kind: RideKind, km: number, minutes: number): number {
  if (kind === "auto") return autoFare(city, km);
  if (kind === "bike") return 18 + km * 6;
  if (kind === "cab") return 48 + km * 13.5 + minutes * 1;
  return 75 + km * 19 + minutes * 1.4;
}

export function quotes(city: City, from: Point, to: Point, pax: number, kinds?: RideKind[], now = new Date()): Quote[] {
  const km = Math.round(Math.max(0.8, dist(from, to) * 1.3) * 10) / 10;
  const hourBlock = now.getHours();
  const peak = (hourBlock >= 8 && hourBlock <= 11) || (hourBlock >= 17 && hourBlock <= 21);
  const out: Quote[] = [];
  for (const app of Object.values(RIDE_APPS)) {
    for (const [kind, cfg] of Object.entries(app.kinds) as [RideKind, { label: string; factor: number }][]) {
      if (kinds && kinds.length && !kinds.includes(kind)) continue;
      if (KIND_SEATS[kind] < pax) continue;
      const speed = kind === "bike" ? 24 : kind === "auto" ? 20 : 22;
      const minutes = Math.round((km / speed) * 60);
      const seed = hash(`${app.id}|${kind}|${from.x.toFixed(2)},${from.y.toFixed(2)}|${to.x.toFixed(2)},${to.y.toFixed(2)}|${hourBlock}`);
      const surge = app.surgeMax > 1 ? Math.round((1 + (peak ? 0.6 : 0.25) * seed * (app.surgeMax - 1) * 2) * 100) / 100 : 1;
      const cappedSurge = Math.min(app.surgeMax, surge);
      const price = Math.round((basePrice(city, kind, km, minutes) * cfg.factor * cappedSurge) / 1) + (app.id === "nammayatri" && kind === "auto" ? 10 : 0);
      const eta = 2 + Math.round(hash(`${app.id}|${kind}|eta|${hourBlock}|${from.x}`) * 7);
      out.push({ id: `${app.id}-${kind}`, app: app.id, kind, label: `${app.name} ${cfg.label}`, price, eta, surge: cappedSurge, km, minutes });
    }
  }
  return out;
}

export type RidePref = "cheapest" | "fastest" | "comfort";

export function rank(qs: Quote[], pref: RidePref): Quote[] {
  const score = (q: Quote) =>
    pref === "fastest" ? q.eta * 12 + q.minutes + q.price * 0.05
    : pref === "comfort" ? (q.kind === "xl" ? 0 : q.kind === "cab" ? 40 : 200) + q.price * 0.4 + q.eta * 3
    : q.price + q.eta * 2;
  return [...qs].sort((a, b) => score(a) - score(b));
}

export function cheapest(qs: Quote[]) { return qs.reduce((a, b) => (b.price < a.price ? b : a)); }
export function quickest(qs: Quote[]) { return qs.reduce((a, b) => (b.eta < a.eta ? b : a)); }

// ---------- driver (simulated) ----------
const DRIVERS = ["Ravi Kumar", "Suresh Yadav", "Mohammed Irfan", "Lakshmi", "Arjun Patel", "Senthil Murugan", "Prakash", "Vijay Singh", "Kannan", "Imran Khan"];
const VEHICLES: Record<RideKind, string[]> = {
  bike: ["Honda Shine", "Hero Splendor", "TVS Apache"],
  auto: ["Bajaj RE Auto", "Piaggio Ape", "Mahindra Treo (EV)"],
  cab: ["Maruti Dzire", "Hyundai Aura", "Tata Tigor EV"],
  xl: ["Maruti Ertiga", "Toyota Innova"],
};
const PLATE: Record<string, string> = { indore: "MP 09", delhi: "DL 1R", chennai: "TN 09" };

export interface Driver { name: string; vehicle: string; plate: string; rating: number; otp: string; upi: string; phoneMasked: string }

export function assignDriver(q: Quote, cityId: string): Driver {
  const h = hash(`${q.id}|${Date.now() >> 16}`);
  const name = DRIVERS[Math.floor(h * DRIVERS.length)];
  const vs = VEHICLES[q.kind];
  const vehicle = vs[Math.floor(hash(name) * vs.length)];
  const plate = `${PLATE[cityId] ?? "KA 01"} ${String.fromCharCode(65 + Math.floor(h * 20))}${String.fromCharCode(65 + Math.floor(hash(name + "x") * 20))} ${1000 + Math.floor(h * 8999)}`;
  const otp = String(1000 + Math.floor(hash(q.id + "otp" + Date.now()) * 8999));
  const handle = name.toLowerCase().split(" ")[0];
  return { name, vehicle, plate, rating: Math.round((4.5 + h * 0.45) * 10) / 10, otp, upi: `${handle}.${q.app}@upi`, phoneMasked: `+91 9••••${String(10000 + Math.floor(h * 89999)).slice(-5)}` };
}
