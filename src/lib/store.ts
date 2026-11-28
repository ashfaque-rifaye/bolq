// Small persistent store in localStorage (wrapped so private mode / blocked storage still works).

import { freshWallet, rollWeek } from "../../shared/payments";
import type { LangCode, Pref, Ticket, Wallet } from "../../shared/types";
import { defaultLinked, type Linked } from "../../shared/upi";
import type { LiveRide } from "./agent";

export interface Settings {
  lang: LangCode | "auto";
  cityId: string;
  rate: number;
  largeText: boolean;
  highContrast: boolean;
  handsFree: boolean;
  onboarded: boolean;
  pinHash: string;
  demoSpeed: boolean;
  name: string;
  defaultPref: Pref;
  linked: Linked;
  rideKind: "auto" | "cab" | "bike" | "any";
  voiceEngine: "auto" | "browser" | "sarvam";
  theme: "system" | "light" | "dark";
  introSeen: boolean;
  homeCity: "bengaluru" | "delhi" | "chennai";
  perApp?: Partial<Record<import("../../shared/rides").AppId, "wallet" | "upi" | "end">>;
}

export const defaultSettings: Settings = {
  lang: "auto",
  cityId: "indore",
  rate: 1,
  largeText: false,
  highContrast: false,
  handsFree: true,
  onboarded: false,
  pinHash: "",
  demoSpeed: true,
  name: "",
  defaultPref: "cheapest",
  linked: defaultLinked,
  rideKind: "any",
  voiceEngine: "auto",
  theme: "system",
  introSeen: false,
  homeCity: "bengaluru",
};

function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
}
function readArr<T>(key: string): T[] {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T[]) : [];
  } catch {
    return [];
  }
}
function write(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage unavailable */
  }
}

export const loadSettings = () => read<Settings>("bolq.settings", defaultSettings);
export const saveSettings = (s: Settings) => write("bolq.settings", s);
export const loadWallet = (): Wallet => rollWeek(read<Wallet>("bolq.wallet", freshWallet()));
export const saveWallet = (w: Wallet) => write("bolq.wallet", w);
export const loadTickets = () => readArr<Ticket>("bolq.tickets");
export const saveTickets = (t: Ticket[]) => write("bolq.tickets", t.slice(0, 30));
export const loadRides = () => readArr<LiveRide>("bolq.rides");
export const saveRides = (r: LiveRide[]) => write("bolq.rides", r.slice(0, 30));

export function resetAll() {
  try {
    ["bolq.settings", "bolq.wallet", "bolq.tickets", "bolq.rides"].forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

/** Mock UPI PIN hash (demo only; a real app never sees the UPI PIN, the bank's PSP app does). */
export async function hashPin(pin: string): Promise<string> {
  try {
    const data = new TextEncoder().encode(`bolq:${pin}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return `plain:${pin.length}`;
  }
}
