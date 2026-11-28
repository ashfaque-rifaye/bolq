// Anonymous demand log: every spoken trip request (start, destination, group size, time, language).
// No names, phone numbers or locations beyond the two landmarks are stored.
// The transit authority sees which trips people ask for, and which ones the network doesn't serve.

import fs from "node:fs";
import path from "node:path";
import { CITIES, getCity, getLandmark } from "../shared/data";
import { plan } from "../shared/planner";
import type { LangCode, Pref } from "../shared/types";

interface DemandRec {
  cityId: string; fromId: string; toId: string; pax: number; isReturn: boolean;
  pref: Pref; lang: LangCode; usesMetro: boolean; ts: number; seed?: boolean;
}

const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? "/tmp/bolq" : path.resolve("data"));
const FILE = path.join(DATA_DIR, "demand.json");
let records: DemandRec[] = [];
let dirty = false;

function servedByMetro(cityId: string, fromId: string, toId: string): boolean {
  const city = getCity(cityId);
  const a = getLandmark(city, fromId), b = getLandmark(city, toId);
  if (!a || !b) return false;
  return plan(city, a, b, 1, false, "cheapest").byPref.cheapest.usesMetro;
}

// Small deterministic PRNG so the sample data is the same on every machine.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const SEED_PAIRS: Record<string, [string, string, number][]> = {
  indore: [
    ["rajwada", "supercorridor", 9], ["rajwada", "airport", 8], ["vijaynagar", "tcs", 7], ["palasia", "airport", 5],
    ["chhappan", "rajwada", 5], ["bhanwarkuan", "supercorridor", 6], ["myh", "vijaynagar", 4], ["railway", "tcs", 6],
    ["sarwate", "gandhinagar", 3], ["khajrana", "rajwada", 3], ["rajwada", "myh", 4], ["marimata", "tcs", 3], ["radisson", "airport", 4],
  ],
  delhi: [
    ["cp", "hauzkhas", 8], ["karolbagh", "aiims", 6], ["ndls", "saket", 7], ["chandnichowk", "indiagate", 5], ["lajpatnagar", "cp", 6],
    ["kashmeregate", "aiims", 5], ["sarojini", "cp", 4], ["jamamasjid", "dillihaat", 3],
  ],
  chennai: [
    ["central", "annanagar", 8], ["tnagar", "koyambedu", 7], ["marina", "vadapalani", 5], ["egmore", "ashoknagar", 6], ["mylapore", "guindy", 6],
    ["central", "stthomasmount", 4], ["annanagar", "tnagar", 5],
  ],
};

function seed(): DemandRec[] {
  const out: DemandRec[] = [];
  const r = rng(42);
  const now = Date.now();
  const langsFor: Record<string, [LangCode, number][]> = {
    indore: [["hinglish", 0.45], ["hi", 0.4], ["en", 0.15]],
    delhi: [["hinglish", 0.5], ["hi", 0.3], ["en", 0.2]],
    chennai: [["ta", 0.6], ["en", 0.3], ["te", 0.1]],
  };
  const pick = <T,>(items: [T, number][]): T => {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let x = r() * total;
    for (const [v, w] of items) { if ((x -= w) <= 0) return v; }
    return items[items.length - 1][0];
  };
  for (const city of CITIES) {
    const pairs = SEED_PAIRS[city.id] ?? [];
    const served = new Map(pairs.map(([a, b]) => [`${a}|${b}`, servedByMetro(city.id, a, b)]));
    for (let i = 0; i < 360; i++) {
      const [a, b] = pick(pairs.map(([a, b, w]) => [[a, b] as [string, string], w]));
      // Commute peaks around 9:00 and 18:00.
      const hour = r() < 0.7 ? Math.round((r() < 0.5 ? 9 : 18) + (r() - 0.5) * 4) : Math.floor(r() * 24);
      const day = Math.floor(r() * 7);
      const ts = now - day * 86400000 - ((new Date(now).getHours() - hour + 24) % 24) * 3600000 - Math.floor(r() * 3600000);
      out.push({
        cityId: city.id, fromId: a, toId: b, pax: r() < 0.6 ? 1 : 2 + Math.floor(r() * 3), isReturn: r() < 0.35,
        pref: pick<Pref>([["cheapest", 0.55], ["fastest", 0.3], ["least_walking", 0.15]]), lang: pick(langsFor[city.id]),
        usesMetro: served.get(`${a}|${b}`) ?? false, ts, seed: true,
      });
    }
  }
  return out;
}

function load() {
  try {
    records = JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    records = seed();
    dirty = true;
  }
}
load();

setInterval(() => {
  if (!dirty) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(records.slice(-20000)));
    dirty = false;
  } catch (e) {
    console.warn("Could not save demand data:", e instanceof Error ? e.message : e);
  }
}, 5000).unref();

const LANGS = new Set(["hinglish", "hi", "en", "ta", "te"]);

export function logDemand(body: unknown) {
  const b = body as Partial<DemandRec>;
  if (!b || typeof b.cityId !== "string" || typeof b.fromId !== "string" || typeof b.toId !== "string") return;
  const city = getCity(b.cityId);
  if (!getLandmark(city, b.fromId) || !getLandmark(city, b.toId) || b.fromId === b.toId) return;
  records.push({
    cityId: city.id, fromId: b.fromId, toId: b.toId,
    pax: Math.min(10, Math.max(1, Number(b.pax) || 1)), isReturn: Boolean(b.isReturn),
    pref: b.pref === "fastest" || b.pref === "least_walking" ? b.pref : "cheapest",
    lang: LANGS.has(String(b.lang)) ? (b.lang as LangCode) : "en",
    usesMetro: servedByMetro(city.id, b.fromId, b.toId), ts: Date.now(),
  });
  dirty = true;
}

export function demandSummary(cityId: string) {
  const city = getCity(cityId);
  const rs = records.filter((r) => r.cityId === city.id);
  const routes = new Map<string, { fromId: string; toId: string; count: number; usesMetro: boolean }>();
  const byHour = Array(24).fill(0) as number[];
  const byLang: Record<string, number> = {};
  const byPref: Record<string, number> = {};
  const spots = new Map<string, number>();
  let riders = 0;
  for (const r of rs) {
    const k = `${r.fromId}|${r.toId}`;
    const e = routes.get(k) ?? { fromId: r.fromId, toId: r.toId, count: 0, usesMetro: r.usesMetro };
    e.count++;
    routes.set(k, e);
    byHour[new Date(r.ts).getHours()]++;
    byLang[r.lang] = (byLang[r.lang] ?? 0) + 1;
    byPref[r.pref] = (byPref[r.pref] ?? 0) + 1;
    spots.set(r.fromId, (spots.get(r.fromId) ?? 0) + 1);
    spots.set(r.toId, (spots.get(r.toId) ?? 0) + 1);
    riders += r.pax;
  }
  const named = (id: string) => getLandmark(city, id)?.name ?? { en: id };
  const top = [...routes.values()].sort((a, b) => b.count - a.count);
  return {
    cityId: city.id,
    total: rs.length,
    live: rs.filter((r) => !r.seed).length,
    riders,
    metroShare: rs.length ? Math.round((rs.filter((r) => r.usesMetro).length / rs.length) * 100) : 0,
    topRoutes: top.slice(0, 8).map((r) => ({ ...r, from: named(r.fromId), to: named(r.toId) })),
    unserved: top.filter((r) => !r.usesMetro).slice(0, 4).map((r) => ({ ...r, from: named(r.fromId), to: named(r.toId) })),
    byHour,
    byLang,
    byPref,
    hotspots: [...spots.entries()].map(([id, count]) => {
      const lm = getLandmark(city, id);
      return { id, name: named(id), count, x: lm?.x ?? 0, y: lm?.y ?? 0 };
    }),
    stations: city.metroLines.flatMap((l) => l.stations.map((s) => ({ x: s.x, y: s.y, color: l.color }))),
  };
}
