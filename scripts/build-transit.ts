// Builds shared/transit-india.json from OpenStreetMap (Overpass API, free, ODbL): every metro /
// light-rail / monorail line in India, plus suburban rail in the big metros, as ordered stations
// with real coordinates and line colours.  Run: npx tsx scripts/build-transit.ts
import fs from "node:fs";

const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
const UA = { "user-agent": "Bolq/1.0 (transit data build)" };

// Suburban rail only inside these metro regions (south, west, north, east).
const SUBURBAN_BOXES = [
  { city: "Chennai", box: "12.6,79.9,13.35,80.35" },
  { city: "Mumbai", box: "18.85,72.75,19.75,73.45" },
  { city: "Kolkata", box: "22.3,88.1,23.0,88.6" },
  { city: "Hyderabad", box: "17.2,78.2,17.65,78.7" },
  { city: "Delhi", box: "28.35,76.85,28.9,77.45" },
  { city: "Bengaluru", box: "12.75,77.4,13.25,77.85" },
];

async function overpass(q: string) {
  let last = "";
  for (let round = 0; round < 3; round++) {
    for (const m of MIRRORS) {
      try {
        const res = await fetch(m, { method: "POST", headers: { ...UA, "content-type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(100_000) });
        if (res.ok) return (await res.json()) as { elements: El[] };
        last = `${m} ${res.status}`;
      } catch (e) { last = `${m} ${(e as Error).message}`; }
      console.log("  retry:", last);
    }
    await new Promise((r) => setTimeout(r, 10_000));
  }
  throw new Error(last);
}
interface El { type: "node" | "way" | "relation"; id: number; lat?: number; lon?: number; tags?: Record<string, string>; members?: { type: string; ref: number; role: string }[] }

const CITY_CENTERS: [string, number, number][] = [
  ["Delhi", 28.61, 77.21], ["Bengaluru", 12.97, 77.59], ["Chennai", 13.08, 80.27], ["Mumbai", 19.07, 72.88], ["Kolkata", 22.57, 88.36],
  ["Hyderabad", 17.39, 78.49], ["Pune", 18.52, 73.86], ["Ahmedabad", 23.03, 72.58], ["Jaipur", 26.91, 75.79], ["Lucknow", 26.85, 80.95],
  ["Kochi", 9.98, 76.28], ["Nagpur", 21.15, 79.09], ["Kanpur", 26.45, 80.33], ["Agra", 27.18, 78.01], ["Indore", 22.72, 75.86],
  ["Bhopal", 23.26, 77.41], ["Patna", 25.59, 85.14], ["Surat", 21.17, 72.83], ["Navi Mumbai", 19.03, 73.03], ["Gurugram", 28.46, 77.03],
  ["Noida", 28.54, 77.39], ["Meerut", 28.98, 77.71], ["Thane", 19.2, 72.97],
];
function nearestCity(lat: number, lon: number) {
  let best = CITY_CENTERS[0], d = Infinity;
  for (const c of CITY_CENTERS) { const x = (c[1] - lat) ** 2 + (c[2] - lon) ** 2; if (x < d) { d = x; best = c; } }
  // NCR satellites ride the Delhi network
  return ["Gurugram", "Noida"].includes(best[0]) ? "Delhi" : best[0] === "Thane" || best[0] === "Navi Mumbai" ? "Mumbai" : best[0];
}

function build(els: El[], mode: "metro" | "suburban", cityHint?: string) {
  const nodes = new Map<number, El>();
  for (const e of els) if (e.type === "node") nodes.set(e.id, e);
  const lines: Line[] = [];
  for (const r of els) {
    if (r.type !== "relation" || !r.members) continue;
    const t = r.tags ?? {};
    const stops = r.members.filter((m) => m.type === "node" && /stop|platform|^$/.test(m.role)).map((m) => nodes.get(m.ref)).filter((n): n is El => Boolean(n && n.lat && (n.tags?.name || n.tags?.["name:en"])));
    // keep one node per station name, in order
    const seen = new Set<string>();
    const st: Station[] = [];
    for (const n of stops) {
      const name = (n.tags!["name:en"] || n.tags!.name).replace(/\s+(metro|railway)\s+station$/i, "").replace(/\s+station$/i, "").trim();
      if (seen.has(name)) continue;
      seen.add(name);
      st.push({ name, lat: +n.lat!.toFixed(5), lon: +n.lon!.toFixed(5) });
    }
    if (st.length < 3) continue;
    const city = cityHint ?? nearestCity(st[0].lat, st[0].lon);
    const name = (t["name:en"] || t.name || t.ref || "Line").replace(/\s*:\s*.*â†’.*$/, "").replace(/\s*\(.*\)\s*$/, "").trim();
    lines.push({ id: `${mode}-${r.id}`, city, mode, name, ref: t.ref ?? "", color: t.colour || t.color || (mode === "suburban" ? "#ff6fd8" : "#5b7bff"), network: t.network ?? "", stations: st });
  }
  // relations usually exist once per direction: keep the longest per (city, name)
  const best = new Map<string, Line>();
  for (const l of lines) {
    const k = `${l.city}|${l.mode}|${l.name}|${l.ref}`;
    const cur = best.get(k);
    if (!cur || l.stations.length > cur.stations.length) best.set(k, l);
  }
  return [...best.values()];
}
interface Station { name: string; lat: number; lon: number }
interface Line { id: string; city: string; mode: "metro" | "suburban"; name: string; ref: string; color: string; network: string; stations: Station[] }

// Metro per city region (a whole-India query is too heavy for the free Overpass servers).
const METRO_BOXES: [string, string][] = [
  ["Delhi", "28.35,76.85,28.9,77.55"], ["Bengaluru", "12.75,77.4,13.25,77.85"], ["Chennai", "12.8,80.05,13.25,80.35"], ["Mumbai", "18.85,72.75,19.35,73.15"],
  ["Kolkata", "22.4,88.25,22.75,88.55"], ["Hyderabad", "17.3,78.3,17.55,78.6"], ["Pune", "18.45,73.75,18.65,73.95"], ["Ahmedabad", "22.95,72.45,23.15,72.7"],
  ["Jaipur", "26.8,75.7,27.0,75.9"], ["Lucknow", "26.75,80.85,26.95,81.05"], ["Kochi", "9.9,76.2,10.1,76.4"], ["Nagpur", "21.05,78.95,21.25,79.2"],
  ["Kanpur", "26.4,80.25,26.55,80.4"], ["Agra", "27.1,77.95,27.25,78.1"], ["Indore", "22.65,75.75,22.8,75.95"], ["Bhopal", "23.15,77.3,23.35,77.5"], ["Patna", "25.55,85.0,25.65,85.25"],
];
const metro: Line[] = [];
for (const [city, box] of METRO_BOXES) {
  const q = `[out:json][timeout:90];relation["type"="route"]["route"~"^(subway|light_rail|monorail)$"](${box});out body;node(r);out body qt;`;
  try {
    const ls = build((await overpass(q)).elements, "metro", city);
    console.log(city, ls.length, "metro lines");
    metro.push(...ls);
  } catch (e) { console.log(city, "failed", (e as Error).message); }
  await new Promise((r) => setTimeout(r, 2500));
}

const suburban: Line[] = [];
for (const b of SUBURBAN_BOXES) {
  const q = `[out:json][timeout:120];relation["type"="route"]["route"="train"](${b.box});out body;node(r);out body qt;`;
  try {
    const ls = build((await overpass(q)).elements, "suburban", b.city).filter((l) => /suburban|local|mrts|emu|mmts|commuter|ring/i.test(`${l.name} ${l.network}`) && l.stations.length <= 60);
    console.log(b.city, ls.length, "suburban lines");
    suburban.push(...ls);
  } catch (e) { console.log(b.city, "failed", (e as Error).message); }
  await new Promise((r) => setTimeout(r, 4000));
}

const all = [...metro, ...suburban];
fs.writeFileSync("shared/transit-india.json", JSON.stringify({ source: "Â© OpenStreetMap contributors (ODbL), via Overpass API", built: new Date().toISOString().slice(0, 10), lines: all }));
const byCity: Record<string, number> = {};
for (const l of all) byCity[l.city] = (byCity[l.city] ?? 0) + 1;
console.log("lines by city", byCity, "size", (fs.statSync("shared/transit-india.json").size / 1024).toFixed(0), "KB");
