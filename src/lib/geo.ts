// Where the rider is, place search and trip planning (client side).
import { useEffect, useState } from "react";
import { apiUrl } from "./base";
import type { TripAsk } from "../../shared/extract";
import type { GeoPoint, TripPlan } from "../../shared/trip";

export interface Here extends GeoPoint { source: "gps" | "city"; accuracy?: number }

/** Featured cities: Bengaluru, Delhi, Chennai. Any place in India works. */
export const CITY_CENTERS: Record<string, GeoPoint> = {
  bengaluru: { name: "MG Road", sub: "Bengaluru", lat: 12.9757, lon: 77.6063 },
  delhi: { name: "Connaught Place", sub: "New Delhi", lat: 28.6315, lon: 77.2167 },
  chennai: { name: "Egmore", sub: "Chennai", lat: 13.0732, lon: 80.2609 },
  indore: { name: "Rajwada", sub: "Indore", lat: 22.7186, lon: 75.8553 },
};

const KEY = "bolq.here";
function readHere(): Here | null {
  try { const v = localStorage.getItem(KEY); return v ? (JSON.parse(v) as Here) : null; } catch { return null; }
}

/**
 * The best GPS fix within a few seconds. The first fix on a phone is often a rough network guess
 * (hundreds of metres off); watching briefly lets the real GPS fix arrive.
 */
export function bestFix(ms = 5000, enough = 35): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("no geolocation"));
    let best: GeolocationPosition | null = null;
    const finish = () => { navigator.geolocation.clearWatch(id); clearTimeout(t); if (best) resolve(best); else reject(new Error("no fix")); };
    const id = navigator.geolocation.watchPosition(
      (p) => { if (!best || p.coords.accuracy < best.coords.accuracy) best = p; if (p.coords.accuracy <= enough) finish(); },
      (e) => { if (e.code === e.PERMISSION_DENIED || !best) { navigator.geolocation.clearWatch(id); clearTimeout(t); reject(e); } },
      { enableHighAccuracy: true, maximumAge: 0, timeout: ms + 4000 },
    );
    const t = setTimeout(finish, ms);
  });
}

/** The rider's location: GPS when allowed (reverse-geocoded to a place name), else the chosen city. */
export function useHere(cityId: string, ask = true) {
  const [here, setHere] = useState<Here>(() => readHere() ?? { ...(CITY_CENTERS[cityId] ?? CITY_CENTERS.bengaluru), source: "city" });
  const [status, setStatus] = useState<"idle" | "locating" | "denied" | "ok">("idle");
  const locate = () => {
    if (!navigator.geolocation) return setStatus("denied");
    setStatus("locating");
    bestFix(5000).then(
      async (pos) => {
        const { latitude: lat, longitude: lon, accuracy } = pos.coords;
        let name = "Your location", sub = "";
        try { const p = await geo.reverse(lat, lon); if (p) { name = p.name; sub = p.sub ?? ""; } } catch { /* offline */ }
        const h: Here = { name, sub, lat, lon, source: "gps", accuracy };
        setHere(h);
        setStatus("ok");
        try { localStorage.setItem(KEY, JSON.stringify(h)); } catch { /* ignore */ }
      },
      () => setStatus("denied"),
    );
  };
  useEffect(() => { if (ask) locate(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [ask]);
  useEffect(() => { if (here.source === "city" && CITY_CENTERS[cityId]) setHere({ ...CITY_CENTERS[cityId], source: "city" }); }, [cityId, here.source]);
  return { here, setHere, status, locate };
}

async function j<T>(url: string, body?: unknown, ms = 15000): Promise<T> {
  const r = await fetch(apiUrl(url), { method: body ? "POST" : "GET", headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json() as Promise<T>;
}

export const geo = {
  search: (q: string, near?: GeoPoint) => j<(GeoPoint & { kind: string })[]>(`/api/geo/search?q=${encodeURIComponent(q)}${near ? `&lat=${near.lat}&lon=${near.lon}` : ""}`),
  reverse: (lat: number, lon: number) => j<(GeoPoint & { kind: string }) | null>(`/api/geo/reverse?lat=${lat}&lon=${lon}`),
  understand: (text: string, near?: GeoPoint) => j<{ ask: TripAsk | null; from: GeoPoint | null; to: GeoPoint | null; check?: boolean }>("/api/understand", { text, near, area: near ? [near.name, near.sub].filter(Boolean).join(", ") : "" }, 15000),
  plan: (from: GeoPoint, to: GeoPoint, pax = 1, when?: string, isReturn = false) => j<TripPlan>("/api/trip/plan", { from, to, pax, when, isReturn }, 30000),
};

// ---------- recents & scheduled ----------
export interface Scheduled { id: string; from: GeoPoint; to: GeoPoint; when: string; mode: string; label: string; price: number }
const RK = "bolq.recent", SK = "bolq.scheduled";
const read = <T,>(k: string): T[] => { try { return JSON.parse(localStorage.getItem(k) ?? "[]") as T[]; } catch { return []; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
export const recents = {
  list: () => read<GeoPoint>(RK),
  add: (p: GeoPoint) => write(RK, [p, ...read<GeoPoint>(RK).filter((x) => x.name !== p.name)].slice(0, 8)),
};
export const scheduled = {
  list: () => read<Scheduled>(SK).filter((s) => new Date(s.when).getTime() > Date.now() - 3600_000),
  add: (s: Scheduled) => write(SK, [...read<Scheduled>(SK), s].sort((a, b) => a.when.localeCompare(b.when))),
  remove: (id: string) => write(SK, read<Scheduled>(SK).filter((s) => s.id !== id)),
};

/** Smart destination ideas: time of day, the big hubs near you, and recents. */
export function suggestions(here: GeoPoint, cityId: string): (GeoPoint & { why: string; icon: string })[] {
  const h = new Date().getHours();
  const city: Record<string, (GeoPoint & { why: string; icon: string })[]> = {
    bengaluru: [
      { name: "Google Ananta campus", sub: "Mahadevapura, Bengaluru", lat: 12.9828, lon: 77.6917, why: "Tech park", icon: "route" },
      { name: "Kempegowda International Airport", sub: "Bengaluru", lat: 13.1976, lon: 77.7075, why: "Airport", icon: "guide" },
      { name: "KSR Bengaluru City Junction", sub: "Majestic, Bengaluru", lat: 12.9784, lon: 77.5697, why: "Railway station", icon: "train" },
      { name: "Whitefield", sub: "Bengaluru", lat: 12.9964, lon: 77.7614, why: h < 11 ? "Office hub" : "Popular now", icon: "metro" },
    ],
    delhi: [
      { name: "Indira Gandhi International Airport", sub: "Delhi", lat: 28.5554, lon: 77.0848, why: "Airport", icon: "guide" },
      { name: "New Delhi Railway Station", sub: "Paharganj, Delhi", lat: 28.6421, lon: 77.2195, why: "Railway station", icon: "train" },
      { name: "Hauz Khas", sub: "South Delhi", lat: 28.5494, lon: 77.2001, why: h >= 17 ? "Evening out" : "Popular now", icon: "metro" },
      { name: "Cyber City", sub: "Gurugram", lat: 28.4951, lon: 77.0886, why: "Office hub", icon: "cab" },
    ],
    chennai: [
      { name: "Chennai International Airport", sub: "Meenambakkam, Chennai", lat: 12.99, lon: 80.1693, why: "Airport", icon: "guide" },
      { name: "Kilambakkam Bus Terminus", sub: "Chennai", lat: 12.8723, lon: 80.0815, why: "Outstation buses", icon: "bus" },
      { name: "Marina Beach", sub: "Chennai", lat: 13.05, lon: 80.2824, why: h >= 16 ? "Evening out" : "Popular", icon: "walk" },
      { name: "T. Nagar", sub: "Chennai", lat: 13.0418, lon: 80.2341, why: "Shopping", icon: "auto" },
    ],
  };
  const rec = recents.list().slice(0, 2).map((r) => ({ ...r, why: "Recent", icon: "route" }));
  const base = city[cityId] ?? city.bengaluru;
  return [...rec, ...base].filter((p) => Math.abs(p.lat - here.lat) + Math.abs(p.lon - here.lon) > 0.004).slice(0, 5);
}
