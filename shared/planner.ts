// Multimodal door-to-door planner over mock city data.
// Builds a graph of every metro/train station and bus stop (platforms per line + station hubs),
// connects the start and destination by walking or auto, and runs Dijkstra with three cost
// profiles (cheapest, fastest, least walking). Each path is priced exactly per leg afterwards,
// discounts are applied, and the best plan per preference is returned.

import type { City, Landmark, Leg, Mode, Names, Plan, PlanSet, Point, Pref } from "./types";

const WALK_KMPH = 5;
const WALK_ROAD = 1.2;
const AUTO_ROAD = 1.3;
const MAX_WALK_KM = 1.0;
const MAX_AUTO_ACCESS_KM = 7;
const TRANSFER_KM = 0.45;

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
const r1 = (n: number) => Math.round(n * 10) / 10;

// ---------- fares ----------
function slab(table: [number, number][], key: number): number {
  for (const [upto, fare] of table) if (key <= upto) return fare;
  return table[table.length - 1][1];
}
export function autoFare(city: City, km: number) {
  const { baseFare, baseKm, perKm } = city.auto;
  return Math.round(baseFare + Math.max(0, km - baseKm) * perKm);
}
function transitFare(city: City, mode: Mode, km: number, hops: number): number {
  if (mode === "bus") return slab(city.bus.slabs, km);
  if (mode === "train") return slab(city.train.slabs, km);
  const t = city.metro.fareByStations ?? city.metro.fareByKm ?? [[999, 20]];
  return slab(t, city.metro.fareByStations ? hops : km * 1.15);
}

// ---------- graph ----------
interface Line { key: string; mode: Mode; name: string; color: string; stops: { hub: string; name: Names; p: Point; gate?: number | string }[] }
interface Hub { key: string; name: Names; p: Point }
type EdgeKind = "walk" | "auto" | "board" | "ride" | "alight";
interface Edge { to: string; kind: EdgeKind; min: number; fare: number; walk: number; km: number; line?: string }

interface Graph { hubs: Map<string, Hub>; lines: Map<string, Line>; adj: Map<string, Edge[]> }
const graphCache = new Map<string, Graph>();

const plat = (line: string, i: number) => `P|${line}|${i}`;

function buildGraph(city: City): Graph {
  const cached = graphCache.get(city.id);
  if (cached) return cached;
  const hubs = new Map<string, Hub>();
  const lines = new Map<string, Line>();
  const adj = new Map<string, Edge[]>();
  const add = (a: string, e: Edge) => { if (!adj.has(a)) adj.set(a, []); adj.get(a)!.push(e); };

  const addLine = (key: string, mode: Mode, name: string, color: string, stops: Line["stops"]) => lines.set(key, { key, mode, name, color, stops });
  for (const l of city.metroLines) addLine(`metro:${l.id}`, "metro", l.name, l.color, l.stations.map((s) => ({ hub: `H|st:${s.id}`, name: s.name, p: s, gate: s.autoGate })));
  for (const l of city.trainLines ?? []) addLine(`train:${l.id}`, "train", l.name, l.color, l.stations.map((s) => ({ hub: `H|st:${s.id}`, name: s.name, p: s, gate: s.autoGate })));
  for (const r of city.busRoutes) addLine(`bus:${r.id}`, "bus", r.name, "#FF9A3D", r.stops.map((s, i) => ({ hub: `H|bs:${r.id}:${i}`, name: s.name, p: s })));

  for (const line of lines.values()) {
    const spd = line.mode === "metro" ? city.metro.kmph : line.mode === "train" ? city.train.kmph : city.bus.kmph;
    const wait = line.mode === "metro" ? city.metro.waitMin + city.metro.entryMin : line.mode === "train" ? city.train.waitMin : city.bus.waitMin;
    const base = transitFare(city, line.mode, 1, 1);
    line.stops.forEach((s, i) => {
      if (!hubs.has(s.hub)) hubs.set(s.hub, { key: s.hub, name: s.name, p: s.p });
      add(s.hub, { to: plat(line.key, i), kind: "board", min: wait, fare: base, walk: 0, km: 0, line: line.key });
      add(plat(line.key, i), { to: s.hub, kind: "alight", min: 0, fare: 0, walk: 0, km: 0, line: line.key });
      for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= line.stops.length) continue;
        const km = dist(s.p, line.stops[j].p) * (line.mode === "bus" ? 1.15 : 1);
        add(plat(line.key, i), { to: plat(line.key, j), kind: "ride", min: (km / spd) * 60 + 0.5, fare: km * (line.mode === "bus" ? 0.8 : 1.2), walk: 0, km, line: line.key });
      }
    });
  }
  // Interchanges: walk between nearby hubs.
  const hs = [...hubs.values()];
  for (let i = 0; i < hs.length; i++) for (let j = i + 1; j < hs.length; j++) {
    const d = dist(hs[i].p, hs[j].p);
    if (d > TRANSFER_KM) continue;
    const km = d * WALK_ROAD;
    const min = (km / WALK_KMPH) * 60 + 2;
    add(hs[i].key, { to: hs[j].key, kind: "walk", min, fare: 0, walk: min, km });
    add(hs[j].key, { to: hs[i].key, kind: "walk", min, fare: 0, walk: min, km });
  }
  const g = { hubs, lines, adj };
  graphCache.set(city.id, g);
  return g;
}

// ---------- search ----------
type Weigh = (e: Edge) => number;
const WEIGHTS: Record<Pref, Weigh> = {
  fastest: (e) => e.min + e.fare * 0.03 + (e.kind === "board" ? 3 : 0),
  cheapest: (e) => e.min * 0.22 + e.fare + (e.kind === "board" ? 1 : 0),
  least_walking: (e) => e.min * 0.6 + e.walk * 6 + e.fare * 0.1 + (e.kind === "board" ? 2 : 0),
};

function accessEdges(city: City, g: Graph, p: Point, pax: number, dir: "out" | "in"): { hub: string; e: Edge }[] {
  const out: { hub: string; e: Edge }[] = [];
  for (const h of g.hubs.values()) {
    const d = dist(p, h.p);
    if (d <= MAX_WALK_KM) {
      const km = d * WALK_ROAD, min = (km / WALK_KMPH) * 60;
      out.push({ hub: h.key, e: { to: dir === "out" ? h.key : "DEST", kind: "walk", min, fare: 0, walk: min, km } });
    } else if (d <= MAX_AUTO_ACCESS_KM) {
      const km = Math.max(0.8, d * AUTO_ROAD);
      const fare = (autoFare(city, km) * Math.ceil(pax / city.auto.seats)) / pax;
      out.push({ hub: h.key, e: { to: dir === "out" ? h.key : "DEST", kind: "auto", min: (km / city.auto.kmph) * 60 + city.auto.pickupMin, fare, walk: 0, km } });
    }
  }
  return out;
}

interface Step { from: string; e: Edge }

function shortest(g: Graph, start: Edge[], arrive: Map<string, Edge>, w: Weigh): Step[] | null {
  const distMap = new Map<string, number>();
  const prev = new Map<string, Step>();
  const pq: [number, string][] = [];
  const push = (d: number, n: string) => { pq.push([d, n]); };
  for (const e of start) {
    const c = w(e);
    if (c < (distMap.get(e.to) ?? Infinity)) { distMap.set(e.to, c); prev.set(e.to, { from: "ORIGIN", e }); push(c, e.to); }
  }
  let best = Infinity, bestHub: string | null = null;
  const done = new Set<string>();
  while (pq.length) {
    let mi = 0;
    for (let i = 1; i < pq.length; i++) if (pq[i][0] < pq[mi][0]) mi = i;
    const [d, n] = pq.splice(mi, 1)[0];
    if (done.has(n)) continue;
    done.add(n);
    if (d >= best) break;
    const fin = arrive.get(n);
    if (fin) { const t = d + w(fin); if (t < best) { best = t; bestHub = n; } }
    for (const e of g.adj.get(n) ?? []) {
      const nd = d + w(e);
      if (nd < (distMap.get(e.to) ?? Infinity)) { distMap.set(e.to, nd); prev.set(e.to, { from: n, e }); push(nd, e.to); }
    }
  }
  if (!bestHub) return null;
  const steps: Step[] = [{ from: bestHub, e: arrive.get(bestHub)! }];
  let cur = bestHub;
  while (cur !== "ORIGIN") {
    const s = prev.get(cur);
    if (!s) return null;
    steps.unshift(s);
    cur = s.from;
  }
  return steps;
}

// ---------- legs ----------
function nameOf(g: Graph, node: string, from: Landmark, to: Landmark): Names {
  if (node === "ORIGIN") return from.name;
  if (node === "DEST") return to.name;
  if (node.startsWith("H|")) return g.hubs.get(node)!.name;
  const [, line, i] = node.split("|");
  return g.lines.get(line)!.stops[Number(i)].name;
}

function pointOf(g: Graph, node: string, from: Landmark, to: Landmark): Point {
  if (node === "ORIGIN") return { x: from.x, y: from.y };
  if (node === "DEST") return { x: to.x, y: to.y };
  if (node.startsWith("H|")) { const p = g.hubs.get(node)!.p; return { x: p.x, y: p.y }; }
  const [, line, i] = node.split("|");
  const p = g.lines.get(line)!.stops[Number(i)].p;
  return { x: p.x, y: p.y };
}

function toLegs(city: City, g: Graph, steps: Step[], from: Landmark, to: Landmark, pax: number): Leg[] {
  const legs: Leg[] = [];
  let i = 0;
  while (i < steps.length) {
    const s = steps[i];
    const fromName = nameOf(g, s.from, from, to);
    if (s.e.kind === "walk") {
      const prev = legs[legs.length - 1];
      const km = r1(s.e.km);
      if (prev && prev.mode === "walk") { prev.km = r1(prev.km + km); prev.minutes += Math.round(s.e.min); prev.to = nameOf(g, s.e.to, from, to); prev.path = [...(prev.path ?? []), pointOf(g, s.e.to, from, to)]; }
      else legs.push({ mode: "walk", from: fromName, to: nameOf(g, s.e.to, from, to), km, minutes: Math.max(1, Math.round(s.e.min)), unitFare: 0, fareTotal: 0, path: [pointOf(g, s.from, from, to), pointOf(g, s.e.to, from, to)] });
      i++;
    } else if (s.e.kind === "auto") {
      const km = r1(s.e.km);
      const unit = autoFare(city, km);
      const vehicles = Math.ceil(pax / city.auto.seats);
      legs.push({ mode: "auto", from: fromName, to: nameOf(g, s.e.to, from, to), km, minutes: Math.round(s.e.min), unitFare: unit, fareTotal: unit * vehicles, vehicles, path: [pointOf(g, s.from, from, to), pointOf(g, s.e.to, from, to)] });
      i++;
    } else if (s.e.kind === "board") {
      const line = g.lines.get(s.e.line!)!;
      let min = s.e.min, km = 0;
      const idxs: number[] = [Number(s.e.to.split("|")[2])];
      i++;
      while (i < steps.length && steps[i].e.kind === "ride") {
        min += steps[i].e.min; km += steps[i].e.km;
        idxs.push(Number(steps[i].e.to.split("|")[2]));
        i++;
      }
      if (i < steps.length && steps[i].e.kind === "alight") i++;
      const stops = idxs.map((k) => line.stops[k]);
      const hops = stops.length - 1;
      const unit = transitFare(city, line.mode, km, hops);
      const last = stops[stops.length - 1];
      // Auto gate of the station you get off at (used for "auto kahan milega?").
      legs.push({
        mode: line.mode, from: stops[0].name, to: last.name, km: r1(km), minutes: Math.round(min),
        unitFare: unit, fareTotal: unit * pax, line: line.name, color: line.color,
        stops: stops.map((x) => x.name), autoGate: last.gate, path: stops.map((x) => ({ x: x.p.x, y: x.p.y })),
      });
    } else i++;
  }
  // Drop tiny walks (e.g. a bus stop right at the landmark); keep real platform changes.
  return legs.filter((l) => !(l.mode === "walk" && (l.km < 0.05 || (l.km <= 0.25 && l.from.en === l.to.en))));
}

function hashId(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

function finalize(city: City, from: Landmark, to: Landmark, legs: Leg[], pax: number, isReturn: boolean, pref: Pref): Plan {
  const dirs = isReturn ? 2 : 1;
  const oneWay = legs.reduce((s, l) => s + l.fareTotal, 0);
  const metroOneWay = legs.filter((l) => l.mode === "metro").reduce((s, l) => s + l.fareTotal, 0);
  const d = city.discounts;
  const groupPct = pax >= d.groupMin ? d.groupPct : 0;
  const returnPct = isReturn ? d.returnPct : 0;
  const pct = metroOneWay ? Math.max(groupPct, returnPct) : 0; // larger one, never stacked
  const kind = pct === 0 ? null : groupPct >= returnPct ? "group" : "return";
  const discountAmt = Math.round((metroOneWay * dirs * pct) / 100);
  return {
    id: hashId(`${city.id}|${from.id}|${to.id}|${pax}|${isReturn}|${legs.map((l) => l.mode + l.km + (l.line ?? "")).join(",")}`),
    cityId: city.id, fromId: from.id, toId: to.id, from: from.name, to: to.name, legs, pax, isReturn, pref,
    minutes: legs.reduce((s, l) => s + l.minutes, 0),
    walkMinutes: legs.filter((l) => l.mode === "walk").reduce((s, l) => s + l.minutes, 0),
    fareBeforeDiscount: oneWay * dirs,
    discount: { pct, amount: discountAmt, kind, label: d.label },
    total: oneWay * dirs - discountAmt,
    usesMetro: legs.some((l) => l.mode === "metro"),
  };
}

export function candidates(city: City, from: Landmark, to: Landmark, pax: number, isReturn: boolean): Plan[] {
  const g = buildGraph(city);
  const plans: Plan[] = [];
  const direct = dist(from, to);
  // Direct options.
  if (direct <= 1.2) {
    const km = r1(direct * WALK_ROAD);
    plans.push(finalize(city, from, to, [{ mode: "walk", from: from.name, to: to.name, km, minutes: Math.max(1, Math.round((km / WALK_KMPH) * 60)), unitFare: 0, fareTotal: 0, path: [{ x: from.x, y: from.y }, { x: to.x, y: to.y }] }], pax, isReturn, "cheapest"));
  }
  const akm = r1(Math.max(0.8, direct * AUTO_ROAD));
  const unit = autoFare(city, akm);
  const veh = Math.ceil(pax / city.auto.seats);
  plans.push(finalize(city, from, to, [{ mode: "auto", from: from.name, to: to.name, km: akm, minutes: Math.round((akm / city.auto.kmph) * 60 + city.auto.pickupMin), unitFare: unit, fareTotal: unit * veh, vehicles: veh, path: [{ x: from.x, y: from.y }, { x: to.x, y: to.y }] }], pax, isReturn, "cheapest"));

  // Transit options via the graph.
  const start = accessEdges(city, g, from, pax, "out").map((x) => x.e);
  const arrive = new Map(accessEdges(city, g, to, pax, "in").map((x) => [x.hub, x.e]));
  // Base profiles plus "transit-first" variants that make autos expensive, so pure-transit
  // routes always reach the shortlist; exact fares then decide.
  const autoHeavy = (w: Weigh): Weigh => (e) => w(e) + (e.kind === "auto" ? 40 + e.fare * 2 : 0);
  const profiles: [Pref, Weigh][] = [
    ["cheapest", WEIGHTS.cheapest], ["fastest", WEIGHTS.fastest], ["least_walking", WEIGHTS.least_walking],
    ["cheapest", autoHeavy(WEIGHTS.cheapest)], ["fastest", autoHeavy(WEIGHTS.fastest)],
  ];
  for (const [pref, weigh] of profiles) {
    const steps = shortest(g, start, arrive, weigh);
    if (!steps) continue;
    const legs = toLegs(city, g, steps, from, to, pax);
    if (!legs.some((l) => l.mode === "metro" || l.mode === "bus" || l.mode === "train")) continue;
    plans.push(finalize(city, from, to, legs, pax, isReturn, pref));
  }
  const seen = new Set<string>();
  return plans.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
}

export function pickBest(plans: Plan[], pref: Pref): Plan {
  const key = (p: Plan): [number, number, number] =>
    pref === "cheapest" ? [p.total, p.minutes, p.walkMinutes]
    : pref === "fastest" ? [p.minutes, p.total, p.walkMinutes]
    : [p.walkMinutes, p.minutes, p.total];
  const sorted = [...plans].sort((a, b) => {
    const ka = key(a), kb = key(b);
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
  });
  return { ...sorted[0], pref };
}

export function plan(city: City, from: Landmark, to: Landmark, pax: number, isReturn: boolean, pref: Pref): PlanSet {
  const all = candidates(city, from, to, pax, isReturn);
  const byPref = {
    cheapest: pickBest(all, "cheapest"),
    fastest: pickBest(all, "fastest"),
    least_walking: pickBest(all, "least_walking"),
  };
  return { chosen: byPref[pref], byPref };
}

/** Lines of a city for drawing maps. */
export function cityLines(city: City) {
  return [
    ...city.metroLines.map((l) => ({ mode: "metro" as Mode, color: l.color, name: l.name, pts: l.stations as Point[] })),
    ...(city.trainLines ?? []).map((l) => ({ mode: "train" as Mode, color: l.color, name: l.name, pts: l.stations as Point[] })),
    ...city.busRoutes.map((r) => ({ mode: "bus" as Mode, color: "#FF9A3D", name: r.name, pts: r.stops as Point[] })),
  ];
}
