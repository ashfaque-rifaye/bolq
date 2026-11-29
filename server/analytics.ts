// Visit analytics: who opened Bolq and how far they got (setup done, trip planned, ride booked, voice used).
// Stored in Turso (SQLite over HTTPS) when TURSO_DATABASE_URL is set, otherwise in a local JSON file.
// No IP address, name or exact location is stored: a random visitor id from the browser, the country and
// city from the hosting edge, the device type and the event name.
import { createClient, type Client } from "@libsql/client/web";
import fs from "node:fs";
import path from "node:path";

export interface Hit {
  vid: string; sid: string; name: string; detail?: string; platform?: string; device?: string; lang?: string;
  country?: string; region?: string; city?: string; ref?: string;
}
interface Row extends Hit { at: string }

export const EVENTS = ["visit", "intro_done", "setup_done", "voice_turn", "trip_planned", "ride_booked", "ticket_paid", "ride_done", "android"] as const;

const DIR = process.env.DATA_DIR || (process.env.VERCEL ? "/tmp/bolq" : path.resolve("data"));
const FILE = path.join(DIR, "visits.json");
let db: Client | null = null;
let ready: Promise<void> | null = null;

// Turso only for the deployed app (production); local development keeps test visits in a file.
const useTurso = () => Boolean(process.env.TURSO_DATABASE_URL) && (Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production");
function client(): Client | null {
  if (!useTurso()) return null;
  if (!db) {
    db = createClient({ url: process.env.TURSO_DATABASE_URL!.replace(/^libsql:/, "https:"), authToken: process.env.TURSO_AUTH_TOKEN });
    ready = db.batch([
      `CREATE TABLE IF NOT EXISTS hits (
        id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, vid TEXT NOT NULL, sid TEXT NOT NULL, name TEXT NOT NULL,
        detail TEXT, platform TEXT, device TEXT, lang TEXT, country TEXT, region TEXT, city TEXT, ref TEXT)`,
      "CREATE INDEX IF NOT EXISTS hits_at ON hits(at)",
      "CREATE INDEX IF NOT EXISTS hits_name ON hits(name)",
    ], "write").then(() => undefined);
  }
  return db;
}
export const analyticsStore = () => (useTurso() ? "turso" : "file");

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);

export async function recordHit(h: Hit): Promise<void> {
  const row: Row = {
    at: new Date().toISOString(), vid: clip(h.vid, 40) || "anon", sid: clip(h.sid, 40) || "anon",
    name: (EVENTS as readonly string[]).includes(h.name) ? h.name : "other", detail: clip(h.detail, 80), platform: clip(h.platform, 12),
    device: clip(h.device, 12), lang: clip(h.lang, 12), country: clip(h.country, 4), region: clip(h.region, 8), city: clip(h.city, 40), ref: clip(h.ref, 60),
  };
  const c = client();
  if (c) {
    await ready;
    await c.execute({ sql: "INSERT INTO hits (at, vid, sid, name, detail, platform, device, lang, country, region, city, ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)", args: [row.at, row.vid, row.sid, row.name, row.detail ?? null, row.platform ?? null, row.device ?? null, row.lang ?? null, row.country ?? null, row.region ?? null, row.city ?? null, row.ref ?? null] });
    return;
  }
  const all = readFile();
  all.push(row);
  try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(all.slice(-20000))); } catch { /* read-only disk */ }
}

function readFile(): Row[] {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")) as Row[]; } catch { return []; }
}

export interface Summary {
  store: string; since: string | null; visits: number; visitors: number; sessions: number;
  funnel: { step: string; visitors: number }[];
  days: { day: string; visits: number; visitors: number }[];
  places: { place: string; visitors: number }[];
  platforms: { platform: string; visitors: number }[];
  devices: { device: string; visitors: number }[];
  voiceTurns: number; trips: number; rides: number; tickets: number;
  recent: { at: string; name: string; detail?: string; place: string; platform?: string }[];
}

/** Aggregates only (read-only view). */
export async function summary(): Promise<Summary> {
  let rows: Row[];
  const c = client();
  if (c) {
    await ready;
    const r = await c.execute("SELECT at, vid, sid, name, detail, platform, device, lang, country, region, city FROM hits WHERE at >= datetime('now', '-60 days') ORDER BY at");
    rows = r.rows.map((x) => ({ ...(x as unknown as Row) }));
  } else rows = readFile();
  const uniq = (xs: Row[]) => new Set(xs.map((r) => r.vid)).size;
  const by = <K extends string>(xs: Row[], key: (r: Row) => K) => {
    const m = new Map<K, Set<string>>();
    for (const r of xs) { const k = key(r); if (!m.has(k)) m.set(k, new Set()); m.get(k)!.add(r.vid); }
    return [...m.entries()].map(([k, v]) => [k, v.size] as const).sort((a, b) => b[1] - a[1]);
  };
  const visits = rows.filter((r) => r.name === "visit");
  const place = (r: Row) => [r.city ? decodeURIComponent(r.city) : "", r.country].filter(Boolean).join(", ") || "Unknown";
  const dayMap = new Map<string, Row[]>();
  for (const r of visits) { const d = r.at.slice(0, 10); dayMap.set(d, [...(dayMap.get(d) ?? []), r]); }
  const reached = (name: string) => uniq(rows.filter((r) => r.name === name));
  return {
    store: analyticsStore(),
    since: rows[0]?.at ?? null,
    visits: visits.length,
    visitors: uniq(visits),
    sessions: new Set(visits.map((r) => r.sid)).size,
    funnel: [
      { step: "Opened Bolq", visitors: uniq(visits) },
      { step: "Finished the intro", visitors: reached("intro_done") },
      { step: "Finished voice setup", visitors: reached("setup_done") },
      { step: "Spoke to Bolq", visitors: reached("voice_turn") },
      { step: "Planned a trip", visitors: reached("trip_planned") },
      { step: "Booked a ride or ticket", visitors: uniq(rows.filter((r) => r.name === "ride_booked" || r.name === "ticket_paid")) },
    ],
    days: [...dayMap.entries()].sort().slice(-14).map(([day, xs]) => ({ day, visits: xs.length, visitors: uniq(xs) })),
    places: by(visits, place).slice(0, 10).map(([p, v]) => ({ place: p, visitors: v })),
    platforms: by(visits, (r) => (r.platform || "web") as string).map(([p, v]) => ({ platform: p, visitors: v })),
    devices: by(visits, (r) => (r.device || "unknown") as string).map(([d, v]) => ({ device: d, visitors: v })),
    voiceTurns: rows.filter((r) => r.name === "voice_turn").length,
    trips: rows.filter((r) => r.name === "trip_planned").length,
    rides: rows.filter((r) => r.name === "ride_booked").length,
    tickets: rows.filter((r) => r.name === "ticket_paid").length,
    recent: rows.slice(-12).reverse().map((r) => ({ at: r.at, name: r.name, detail: r.detail, place: place(r), platform: r.platform })),
  };
}
