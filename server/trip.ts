// Door-to-door trip planner on real geography, anywhere in India.
// Road options (auto / cab / bike / walk) come from OSRM road routes. Transit options run Dijkstra
// over every metro and suburban line in India (OpenStreetMap stations, shared/transit-india.json),
// with walk or auto to the first station and from the last one, interchanges included.

import transit from "../shared/transit-india.json";
import { autoFare, bikeFare, cabFare, metroDiscount, metroFare, suburbanFare, type GeoPoint, type TLeg, type TOption, type TripPlan } from "../shared/trip";
import { haversine, roadRoute } from "./geo";

interface Station { name: string; lat: number; lon: number }
interface Line { id: string; city: string; mode: "metro" | "suburban"; name: string; ref: string; color: string; network: string; stations: Station[] }

// bundled with the server (works the same on a laptop, in Docker and on Vercel)
let LINES: Line[] = JSON.parse(JSON.stringify((transit as { lines: Line[] }).lines));
// tidy names from OpenStreetMap: "Majestic (Purple Line)" -> "Majestic", "Train MEMU 66591: A -> B" -> "A – B MEMU"
const cleanStation = (n: string) => n.replace(/\s*\((?:[A-Za-z ]+ Line|Metro|Platform[^)]*)\)/gi, "").replace(/\s+(Metro|Metro Station|Railway Station)$/i, "").trim();
for (const l of LINES) {
  const m = l.name.match(/^Train\s+(\w+)\s+\d+\s*:\s*(.+)$/i);
  if (m) l.name = `${m[2].replace(/\s*->\s*/g, " – ")} ${m[1]}`;
  l.name = l.name.replace(/\s*->\s*/g, " – ").replace(/\s+suburban line$/i, " local").replace(/^Chennai Central\/ Beach/, "Chennai Beach");
  for (const s of l.stations) s.name = cleanStation(s.name);
}
// OSM's Tambaram–Chengalpattu relation lists only its southern stops; fill in the full line.
const TBM_NORTH: [string, number, number][] = [["Perungalathur", 12.9043, 80.0975], ["Vandalur", 12.8919, 80.0816], ["Urapakkam", 12.8637, 80.0692], ["Guduvancheri", 12.8452, 80.0599], ["Potheri", 12.8236, 80.0426], ["Kattankulathur", 12.8133, 80.0386], ["Maraimalai Nagar", 12.796, 80.0263], ["Singaperumal Koil", 12.759, 80.009]];
{
  const tbm = LINES.find((l) => /^Chennai Beach - Tambaram/.test(l.name))?.stations.find((x) => x.name === "Tambaram");
  for (const l of LINES) if (/^Tambaram - Chengalpattu/.test(l.name) && l.stations.length < 10 && tbm) {
    const south = l.stations[0].name === "Paranur" ? l.stations : [...l.stations].reverse();
    l.stations = [{ ...tbm }, ...TBM_NORTH.map(([name, lat, lon]) => ({ name, lat, lon })), ...south.filter((x) => !TBM_NORTH.some(([n]) => n === x.name))];
  }
}
if (process.env.TRIP_DEBUG) for (const l of LINES) if (/tambaram/i.test(l.name)) console.log("line", JSON.stringify(l.name), l.stations.length, l.stations[0]?.name, l.stations[l.stations.length - 1]?.name);
const key = (n: string) => n.toLowerCase().replace(/\b(junction|jn|metro|station|railway|halt|terminus|road)\b/g, "").replace(/[^a-z]/g, "");

// ---------- graph ----------
interface Plat { li: number; si: number; lat: number; lon: number }
const plats: Plat[] = [];
const platIndex = new Map<string, number>();
LINES.forEach((l, li) => l.stations.forEach((s, si) => { platIndex.set(`${li}:${si}`, plats.length); plats.push({ li, si, lat: s.lat, lon: s.lon }); }));
const grid = new Map<string, number[]>();
const cell = (lat: number, lon: number) => `${Math.floor(lat / 0.02)}:${Math.floor(lon / 0.02)}`;
plats.forEach((p, i) => { const k = cell(p.lat, p.lon); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); });

function near(lat: number, lon: number, km: number): number[] {
  const r = Math.ceil(km / 2.2);
  const [a, b] = cell(lat, lon).split(":").map(Number);
  const out: number[] = [];
  for (let x = a - r; x <= a + r; x++) for (let y = b - r; y <= b + r; y++) for (const i of grid.get(`${x}:${y}`) ?? []) if (haversine({ lat, lon }, plats[i]) <= km) out.push(i);
  return out;
}
// interchanges: any other line within 450 m, or a same-named station within 1.5 km (OSM stop positions can sit apart)
const transfers: number[][] = plats.map((p, i) => {
  const k = key(LINES[p.li].stations[p.si].name);
  return near(p.lat, p.lon, 1.5).filter((j) => j !== i && plats[j].li !== p.li && (haversine(p, plats[j]) <= 0.45 || key(LINES[plats[j].li].stations[plats[j].si].name) === k));
});

const SPEED = { metro: 34, suburban: 42 };
const WAIT = { metro: 4, suburban: 8 };
const walkMin = (km: number) => (km * 1.25 * 60) / 4.6;

function cityOf(lat: number, lon: number): string {
  const c = near(lat, lon, 25).sort((a, b) => haversine({ lat, lon }, plats[a]) - haversine({ lat, lon }, plats[b]))[0];
  return c !== undefined ? LINES[plats[c].li].city : "India";
}

interface Access { mode: "walk" | "auto"; km: number; min: number; fare: number }
function access(city: string, a: { lat: number; lon: number }, b: { lat: number; lon: number }, walkUpTo: number): Access {
  const d = haversine(a, b);
  if (d <= walkUpTo) return { mode: "walk", km: d * 1.25, min: walkMin(d), fare: 0 };
  const km = d * 1.35;
  return { mode: "auto", km, min: (km / 18) * 60 + 4, fare: autoFare(city, km) };
}

interface Found { total: number; startAccess: Access; endAccess: Access; chain: number[] }

function search(city: string, from: GeoPoint, to: GeoPoint, walkUpTo: number, fareWeight: number): Found | null {
  // stations within 4 km, or within 8 km (an auto ride) where the network is sparse, e.g. Indore
  const ring = (p: GeoPoint) => { const a = near(p.lat, p.lon, 4); return a.length ? a : near(p.lat, p.lon, 8); };
  const starts = ring(from).slice(0, 60);
  const ends = new Set(ring(to));
  if (!starts.length || !ends.size) return null;
  const dist = new Map<number, number>();
  const prev = new Map<number, number>();
  const startAcc = new Map<number, Access>();
  const pq: [number, number][] = [];
  const push = (n: number, c: number) => { pq.push([c, n]); };
  for (const s of starts) {
    const acc = access(city, from, plats[s], walkUpTo);
    const c = acc.min + acc.fare * fareWeight + WAIT[LINES[plats[s].li].mode];
    if (c < (dist.get(s) ?? Infinity)) { dist.set(s, c); startAcc.set(s, acc); push(s, c); }
  }
  let best: Found | null = null;
  let bestCost = Infinity;
  const seen = new Set<number>();
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [c, n] = pq.shift()!;
    if (seen.has(n)) continue;
    seen.add(n);
    if (c > bestCost) break;
    const p = plats[n];
    if (ends.has(n)) {
      const acc = access(city, p, to, walkUpTo);
      const tot = c + acc.min + acc.fare * fareWeight;
      if (tot < bestCost) {
        bestCost = tot;
        const chain = [n];
        let k = n;
        while (prev.has(k)) { k = prev.get(k)!; chain.unshift(k); }
        best = { total: tot, startAccess: startAcc.get(chain[0])!, endAccess: acc, chain };
      }
    }
    const line = LINES[p.li];
    for (const dsi of [-1, 1]) {
      const m = platIndex.get(`${p.li}:${p.si + dsi}`);
      if (m === undefined) continue;
      const km = haversine(p, plats[m]);
      const nc = c + (km / SPEED[line.mode]) * 60 + 0.6;
      if (nc < (dist.get(m) ?? Infinity)) { dist.set(m, nc); prev.set(m, n); push(m, nc); }
    }
    for (const m of transfers[n]) {
      const nc = c + 4 + walkMin(haversine(p, plats[m])) + WAIT[LINES[plats[m].li].mode];
      if (nc < (dist.get(m) ?? Infinity)) { dist.set(m, nc); prev.set(m, n); push(m, nc); }
    }
  }
  return best;
}

const st = (i: number): GeoPoint => { const p = plats[i]; const s = LINES[p.li].stations[p.si]; return { name: s.name, lat: s.lat, lon: s.lon }; };

async function transitLegs(city: string, from: GeoPoint, to: GeoPoint, f: Found, pax: number, trips = 1): Promise<TLeg[]> {
  const legs: TLeg[] = [];
  const first = st(f.chain[0]);
  const last = st(f.chain[f.chain.length - 1]);
  const roadLeg = async (mode: "walk" | "auto", a: GeoPoint, b: GeoPoint, acc: Access): Promise<TLeg> => {
    if (mode === "walk") return { mode, from: a, to: b, km: acc.km, min: Math.max(1, Math.round(acc.min)), fare: 0, payNow: false, path: [[a.lat, a.lon], [b.lat, b.lon]] };
    const r = await roadRoute(a, b, "driving");
    return { mode, from: a, to: b, km: r.km, min: Math.round(r.min) + 3, fare: autoFare(city, r.km), payNow: false, path: r.coords, waitMin: 3 };
  };
  if (f.startAccess.km > 0.05) legs.push(await roadLeg(f.startAccess.mode, from, first, f.startAccess));
  // group the chain into ride runs (same line) and transfers
  let run: number[] = [f.chain[0]];
  const flush = () => {
    if (run.length < 2) return;
    const p0 = plats[run[0]], p1 = plats[run[run.length - 1]];
    const line = LINES[p0.li];
    let km = 0;
    for (let i = 1; i < run.length; i++) km += haversine(plats[run[i - 1]], plats[run[i]]);
    const towards = p1.si > p0.si ? line.stations[line.stations.length - 1].name : line.stations[0].name;
    legs.push({
      mode: line.mode, from: st(run[0]), to: st(run[run.length - 1]), km, min: Math.round((km / SPEED[line.mode]) * 60 + run.length * 0.6), fare: 0, payNow: true,
      line: { name: line.name, ref: line.ref, color: line.color, towards, network: line.network, stations: run.map((i) => st(i).name) },
      path: run.map((i) => [plats[i].lat, plats[i].lon] as [number, number]), waitMin: WAIT[line.mode],
    });
  };
  for (let i = 1; i < f.chain.length; i++) {
    const a = f.chain[i - 1], b = f.chain[i];
    if (plats[a].li === plats[b].li) run.push(b);
    else {
      flush();
      const A = st(a), B = st(b), d = haversine(A, B);
      if (d > 0.03) legs.push({ mode: "walk", from: A, to: B, km: d * 1.25, min: Math.max(2, Math.round(walkMin(d) + 2)), fare: 0, payNow: false, path: [[A.lat, A.lon], [B.lat, B.lon]] });
      run = [b];
    }
  }
  flush();
  if (f.endAccess.km > 0.05) legs.push(await roadLeg(f.endAccess.mode, last, to, f.endAccess));
  // fares: one metro journey per network (interchanges inside the paid area), per person
  const metroKm = legs.filter((l) => l.mode === "metro").reduce((a, l) => a + l.km, 0);
  const firstMetro = legs.find((l) => l.mode === "metro");
  if (firstMetro) firstMetro.fare = metroFare(city, metroKm) * pax * trips;
  for (const l of legs) if (l.mode === "suburban") l.fare = suburbanFare(l.km) * pax * trips;
  return legs.filter((l) => !(l.mode === "walk" && l.km < 0.06));
}

function option(id: string, kind: TOption["kind"], title: string, legs: TLeg[], now: Date, why = ""): TOption {
  let t = now.getTime();
  for (const l of legs) t += ((l.waitMin ?? 0) + l.min) * 60_000;
  const min = Math.round((t - now.getTime()) / 60_000);
  const fareNow = legs.filter((l) => l.payNow).reduce((a, l) => a + l.fare, 0);
  const fareLater = legs.filter((l) => !l.payNow).reduce((a, l) => a + l.fare, 0);
  return { id, kind, title, legs, min, fare: fareNow + fareLater, fareNow, fareLater, walkMin: legs.filter((l) => l.mode === "walk").reduce((a, l) => a + l.min, 0), departAt: now.toISOString(), arriveAt: new Date(t).toISOString(), tags: [], why };
}

export async function planTrip(from: GeoPoint, to: GeoPoint, pax = 1, when?: string, isReturn = false): Promise<TripPlan> {
  const trips = isReturn ? 2 : 1;
  const now = when ? new Date(when) : new Date();
  const city = cityOf(from.lat, from.lon) !== "India" ? cityOf(from.lat, from.lon) : cityOf(to.lat, to.lon);
  const road = await roadRoute(from, to, "driving");
  const opts: TOption[] = [];
  const direct = (mode: "auto" | "cab" | "bike", fare: number, wait: number): TLeg => ({ mode, from, to, km: road.km, min: Math.round(road.min * (mode === "bike" ? 0.85 : 1)), fare, payNow: false, path: road.coords, waitMin: wait });
  const vehicles = (cap: number) => Math.max(1, Math.ceil(pax / cap));
  const both = isReturn ? " · both ways" : "";
  opts.push(option("auto", "auto", "Auto", [direct("auto", autoFare(city, road.km) * vehicles(3) * trips, 4)], now, "Door to door, no changes" + both));
  opts.push(option("cab", "cab", "Cab", [direct("cab", cabFare(road.km, road.min) * vehicles(4) * trips, 5)], now, "AC, door to door" + both));
  if (pax === 1 && road.km <= 30) opts.push(option("bike", "bike", "Bike taxi", [direct("bike", bikeFare(road.km) * trips, 3)], now, "Quickest through traffic" + both));
  if (road.km <= 2.5) {
    const w = await roadRoute(from, to, "foot");
    opts.push(option("walk", "walk", "Walk", [{ mode: "walk", from, to, km: w.km, min: Math.round(w.min), fare: 0, payNow: false, path: w.coords }], now, "Free"));
  }
  if (LINES.length && road.km > 2) {
    const seen = new Set<string>();
    for (const [walkUpTo, fw, label] of [[0.9, 0.12, "best"], [1.6, 0.6, "cheap"]] as const) {
      const f = search(city, from, to, walkUpTo, fw);
      if (process.env.TRIP_DEBUG) console.log("search", label, f ? f.chain.map((i) => `${LINES[plats[i].li].name.slice(0, 12)}:${LINES[plats[i].li].stations[plats[i].si].name}`).join(" | ") : "none");
      if (!f) continue;
      const key = f.chain.join(",") + f.startAccess.mode + f.endAccess.mode;
      if (seen.has(key)) continue;
      seen.add(key);
      const legs = await transitLegs(city, from, to, f, pax, trips);
      // the larger metro discount (group or return), never both
      const disc = metroDiscount(city, pax, isReturn);
      let saved = 0;
      if (disc) for (const l of legs) if (l.mode === "metro" && l.fare) { const cut = Math.round(l.fare * disc.pct / 100); l.fare -= cut; saved += cut; }
      // autos on the way are paid each way too
      if (trips > 1) for (const l of legs) if (l.mode === "auto") l.fare *= trips;
      const rides = legs.filter((l) => l.mode === "metro" || l.mode === "suburban");
      if (!rides.length) continue;
      const sig = rides.map((l) => l.line?.name).join(">");
      if (seen.has(sig)) continue;
      seen.add(sig);
      const title = [...new Set(rides.map((l) => (l.mode === "metro" ? "Metro" : "Local train")))].join(" + ") + (legs.some((l) => l.mode === "auto") ? " + auto" : "");
      const o = option(`transit-${label}`, "transit", title, legs, now, rides.map((l) => l.line?.name).join(" → ") + both);
      if (disc && saved) o.discount = { ...disc, saved };
      // skip transit that is both slower and pricier than a plain auto
      const auto = opts.find((x) => x.id === "auto")!;
      // (a metro option with a discount, or within 15% of the auto fare, is still worth showing)
      if (!o.discount && o.min > auto.min * 2.2 && o.fare > auto.fare * 1.15) continue;
      if (o.min > Math.max(auto.min * 2.5, auto.min + 90)) continue;
      opts.push(o);
    }
  }
  // tags
  const by = (f: (o: TOption) => number) => opts.reduce((a, b) => (f(b) < f(a) ? b : a));
  by((o) => o.fare).tags.push("cheapest");
  by((o) => o.min).tags.push("fastest");
  if (opts.length > 2) by((o) => o.walkMin + (o.kind === "walk" ? 999 : 0)).tags.push("least_walk");
  by((o) => o.min + o.fare * 0.09 + o.walkMin * 0.4).tags.push("best");
  opts.sort((a, b) => Number(b.tags.includes("best")) - Number(a.tags.includes("best")) || a.min + a.fare * 0.09 - (b.min + b.fare * 0.09));
  return { id: `trip-${Date.now().toString(36)}`, from, to, city, pax, when, isReturn, options: opts, source: LINES.length ? "OpenStreetMap transit + OSRM roads" : "OSRM roads" };
}

export const transitStats = () => {
  const byCity: Record<string, number> = {};
  for (const l of LINES) byCity[l.city] = (byCity[l.city] ?? 0) + 1;
  return { lines: LINES.length, stations: plats.length, byCity };
};
