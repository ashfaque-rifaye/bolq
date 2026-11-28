// Shared types for the Bolq client and server.

export type LangCode = "hinglish" | "hi" | "en" | "ta" | "te";
export type Names = { en: string; hi?: string; ta?: string; te?: string };
export interface Point { x: number; y: number }

export interface Station extends Point { id: string; name: Names; autoGate: number | string }
export interface MetroLine { id: string; name: string; color: string; stations: Station[] }
export interface BusStop extends Point { name: Names }
export interface BusRoute { id: string; name: string; stops: BusStop[] }
export interface Landmark extends Point { id: string; name: Names; aliases: string[]; near?: string[] }

export interface City {
  id: string;
  name: Names;
  speechLang: string;
  auto: { baseFare: number; baseKm: number; perKm: number; kmph: number; pickupMin: number; seats: number };
  bus: { kmph: number; waitMin: number; slabs: [number, number][] };
  metro: {
    kmph: number;
    waitMin: number;
    entryMin: number;
    fareByStations?: [number, number][];
    fareByKm?: [number, number][];
  };
  train: { kmph: number; waitMin: number; slabs: [number, number][] };
  discounts: { label: string; returnPct: number; groupPct: number; groupMin: number };
  metroLines: MetroLine[];
  trainLines: MetroLine[];
  busRoutes: BusRoute[];
  landmarks: Landmark[];
}

export type Mode = "walk" | "auto" | "bus" | "metro" | "train";
export type Pref = "cheapest" | "fastest" | "least_walking";

export interface Leg {
  mode: Mode;
  from: Names;
  to: Names;
  km: number;
  minutes: number;
  /** Fare for one person (bus/metro) or one vehicle (auto). */
  unitFare: number;
  /** Fare for the whole group, one direction. */
  fareTotal: number;
  line?: string;
  color?: string;
  /** Intermediate stops/stations including the first and last, for ride mode. */
  stops?: Names[];
  vehicles?: number;
  autoGate?: number | string;
  /** Map coordinates along the leg. */
  path?: Point[];
}

export interface Plan {
  id: string;
  cityId: string;
  fromId: string;
  toId: string;
  from: Names;
  to: Names;
  legs: Leg[];
  pax: number;
  isReturn: boolean;
  pref: Pref;
  /** One-way door-to-door minutes. */
  minutes: number;
  walkMinutes: number;
  /** Before discount, both directions if return. */
  fareBeforeDiscount: number;
  discount: { pct: number; amount: number; kind: "group" | "return" | null; label: string };
  total: number;
  usesMetro: boolean;
}

export interface PlanSet {
  chosen: Plan;
  /** Best plan for each preference, for "nahi, sabse jaldi wala" style switches. */
  byPref: Record<Pref, Plan>;
}

export type Intent =
  | "trip"
  | "confirm"
  | "deny"
  | "stop"
  | "next_station"
  | "auto_where"
  | "time_left"
  | "start_ride"
  | "pay_method"
  | "driver_status"
  | "otp"
  | "next_step"
  | "show_map"
  | "unknown";

export interface PlaceMatch { landmark: Landmark; score: number; text: string; start: number }

export interface ParseResult {
  raw: string;
  lang: LangCode;
  intent: Intent;
  from?: Landmark;
  to?: Landmark;
  ambiguous?: { slot: "from" | "to"; options: Landmark[] };
  unknownPlace?: { slot: "from" | "to"; text: string };
  pax?: number;
  isReturn?: boolean;
  pref?: Pref;
  wheelchair?: boolean;
  /** Top landmark guesses even when nothing matched well (for tap-to-choose fallback). */
  guesses: Landmark[];
  /** Set when the places named belong to another city. */
  cityId?: string;
  /** Ride-hailing: the rider asked for a cab/auto/bike, optionally from a named app. */
  hail?: { kind?: "bike" | "auto" | "cab" | "xl"; app?: "uber" | "ola" | "rapido" | "nammayatri" };
  /** A payment method named in the sentence ("Google Pay se", "wallet se", "ride ke baad"). */
  payText?: boolean;
  /** "sabse jaldi wala", "Rapido wala", "doosra": choosing among offers. */
  pickApp?: "uber" | "ola" | "rapido" | "nammayatri";
}

export type PayTier = "voice" | "biometric" | "pin";

export interface Wallet {
  enabled: boolean;
  weeklyLimit: number;
  spent: number;
  weekStart: number;
  history: { amount: number; ts: number; method: PayTier }[];
}

export interface Ticket {
  orderId: string;
  plan: Plan;
  method: PayTier;
  issuedAt: number;
  qrPayload: string;
  signature: string;
  provisional: boolean;
  /** Amount paid now (transit tickets); autos on the way are paid to drivers later. */
  paid?: number;
  upiApp?: string;
}
