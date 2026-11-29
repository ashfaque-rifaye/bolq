// Real places and roads for all of India, from free OpenStreetMap services (no keys, no cost):
//  - Photon (komoot) for place search and "where am I" (reverse geocoding)
//  - OSRM for road routes (car / auto / bike) and walking routes
// Results are cached; every call is logged with status and latency so the endpoints are monitored.

const UA = { "user-agent": "Bolq/1.0 (voice travel app)" };
const INDIA_BBOX = "68.1,6.5,97.4,35.7";

export interface Place { name: string; sub: string; lat: number; lon: number; kind: string }
export interface RoadRoute { km: number; min: number; coords: [number, number][] }

const cache = new Map<string, { at: number; v: unknown }>();
const TTL = 6 * 3600_000;
export const geoHealth: Record<string, { calls: number; errors: number; lastStatus: number; avgMs: number }> = {};

async function getJson<T>(service: string, url: string, timeout = 8000): Promise<T> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.v as T;
  const h = (geoHealth[service] ??= { calls: 0, errors: 0, lastStatus: 0, avgMs: 0 });
  const t0 = Date.now();
  try {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(timeout) });
    h.calls++; h.lastStatus = res.status; h.avgMs = Math.round((h.avgMs * (h.calls - 1) + (Date.now() - t0)) / h.calls);
    if (!res.ok) { h.errors++; throw new Error(`${service} ${res.status}`); }
    const v = (await res.json()) as T;
    cache.set(url, { at: Date.now(), v });
    if (cache.size > 2000) cache.delete(cache.keys().next().value!);
    return v;
  } catch (e) {
    if (h.lastStatus === 200 || !h.lastStatus) { h.errors++; h.lastStatus = 0; }
    throw e;
  }
}

interface PhotonFeature { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> }

function toPlace(f: PhotonFeature): Place {
  const p = f.properties;
  const name = p.name || [p.housenumber, p.street].filter(Boolean).join(" ") || p.district || p.city || "Pinned place";
  const sub = [p.district !== name ? p.district : undefined, p.city !== name ? p.city : undefined, p.state].filter(Boolean).slice(0, 2).join(", ");
  return { name, sub, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], kind: p.osm_value ?? p.type ?? "place" };
}

// Landmarks people name in ways map search gets wrong ("Google campus" -> Google Ananta, not a college campus).
const KNOWN: { re: RegExp; place: Place }[] = [
  { re: /\bgoogle\s*(campus|office|ananta)?\b/i, place: { name: "Google Ananta campus", sub: "Mahadevapura, Bengaluru", lat: 12.9828, lon: 77.6917, kind: "company" } },
  { re: /\b(delhi|igi|indira gandhi)\s*(international\s*)?airport\b|\bigi\b/i, place: { name: "Indira Gandhi International Airport", sub: "Terminal 3, New Delhi", lat: 28.5562, lon: 77.087, kind: "aerodrome" } },
  { re: /\b(chennai|madras)\s*(international\s*)?airport\b/i, place: { name: "Chennai International Airport", sub: "Meenambakkam, Chennai", lat: 12.99, lon: 80.1693, kind: "aerodrome" } },
  { re: /\b(mumbai|bombay|csmia)\s*(international\s*)?airport\b/i, place: { name: "Chhatrapati Shivaji Maharaj International Airport", sub: "Mumbai", lat: 19.0896, lon: 72.8656, kind: "aerodrome" } },
  { re: /\b(kempegowda|bengaluru|bangalore)\s*(international\s*)?airport\b|\bkia\b/i, place: { name: "Kempegowda International Airport", sub: "Devanahalli, Bengaluru", lat: 13.1986, lon: 77.7066, kind: "aerodrome" } },
];

export async function searchPlaces(q: string, near?: { lat: number; lon: number }): Promise<Place[]> {
  const known = KNOWN.filter((k) => k.re.test(q)).map((k) => k.place);
  if (known.length) {
    const rest = await searchPlacesRaw(q, near).catch(() => [] as Place[]);
    return [...known, ...rest.filter((p) => !known.some((k) => k.name === p.name))].slice(0, 7);
  }
  return searchPlacesRaw(q, near);
}

async function searchPlacesRaw(q: string, near?: { lat: number; lon: number }): Promise<Place[]> {
  const bias = near ? `&lat=${near.lat}&lon=${near.lon}&location_bias_scale=0.4` : "";
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q.slice(0, 120))}&limit=7&lang=en&bbox=${INDIA_BBOX}${bias}`;
  const j = await getJson<{ features: PhotonFeature[] }>("photon", url);
  const seen = new Set<string>();
  const out = j.features.map(toPlace).filter((p) => { const k = `${p.name}|${p.sub}`; if (seen.has(k)) return false; seen.add(k); return true; });
  // Riders mean the place in their own city: anything within ~60 km beats a namesake in another state.
  if (near) out.sort((x, y) => Number(haversine(near, x) > 60) - Number(haversine(near, y) > 60));
  return out;
}

export async function reversePlace(lat: number, lon: number): Promise<Place | null> {
  // Inside a well-known landmark (an airport, a campus): name the landmark.
  const k = KNOWN.map((x) => x.place).find((p) => haversine({ lat, lon }, p) < 1.5);
  if (k) return k;
  const url = `https://photon.komoot.io/reverse?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&limit=12&radius=1&lang=en`;
  const j = await getJson<{ features: PhotonFeature[] }>("photon", url);
  const fs = j.features ?? [];
  if (!fs.length) return null;
  const dist = (f: PhotonFeature) => haversine({ lat, lon }, { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] });
  const kindOf = (f: PhotonFeature) => `${f.properties.osm_key}:${f.properties.osm_value}`;
  const byDist = [...fs].sort((a, b) => dist(a) - dist(b));
  const near = byDist[0].properties;
  // Name the area and street the rider is on. A landmark only when they are really at it (a station, an airport,
  // a campus, a mall within 200 m), never the nearest clinic or shop, which reads as "you are somewhere else".
  const major = byDist.find((f) => dist(f) < 0.2 && /aerodrome|terminal|railway:(station|halt)|public_transport:station|university|college|mall|stadium/.test(kindOf(f)) && f.properties.name);
  const areaF = byDist.find((f) => /place:(suburb|neighbourhood|quarter|locality|village|hamlet)/.test(kindOf(f)));
  const area = near.locality || areaF?.properties.name || near.district || "";
  const street = near.street || byDist.find((f) => f.properties.osm_key === "highway" && f.properties.name && !/route/i.test(f.properties.name))?.properties.name || "";
  const city = near.city || near.county || "";
  const clip = (t: string) => (t.length > 44 ? `${t.slice(0, 42)}…` : t);
  if (major) return { name: clip(major.properties.name!), sub: [area, city].filter(Boolean).join(", "), lat, lon, kind: major.properties.osm_value ?? "place" };
  const name = street && area && street !== area ? `${street}, ${area}` : area || street || city || "Your location";
  return { name: clip(name), sub: [area && name.includes(area) ? "" : area, city, area ? "" : near.state].filter(Boolean).join(", "), lat, lon, kind: "here" };
}

/** Road route. profile: "driving" (car/auto/bike taxi) or "foot". Falls back to a straight-line estimate. */
export async function roadRoute(a: { lat: number; lon: number }, b: { lat: number; lon: number }, profile: "driving" | "foot" = "driving"): Promise<RoadRoute> {
  const pts = `${a.lon.toFixed(5)},${a.lat.toFixed(5)};${b.lon.toFixed(5)},${b.lat.toFixed(5)}`;
  const url = profile === "driving"
    ? `https://router.project-osrm.org/route/v1/driving/${pts}?overview=full&geometries=geojson`
    : `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${pts}?overview=full&geometries=geojson`;
  try {
    const j = await getJson<{ routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] } }[] }>(profile === "driving" ? "osrm" : "osrm-foot", url);
    const r = j.routes?.[0];
    if (!r) throw new Error("no route");
    // OSRM's car speeds are optimistic for Indian city traffic: scale by 1.6.
    const min = profile === "driving" ? (r.duration / 60) * 1.6 : r.duration / 60;
    return { km: r.distance / 1000, min, coords: r.geometry.coordinates.map(([x, y]) => [y, x]) };
  } catch {
    const km = haversine(a, b) * (profile === "driving" ? 1.35 : 1.25);
    return { km, min: profile === "driving" ? (km / 18) * 60 : (km / 4.6) * 60, coords: [[a.lat, a.lon], [b.lat, b.lon]] };
  }
}

export function haversine(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371, dLat = ((b.lat - a.lat) * Math.PI) / 180, dLon = ((b.lon - a.lon) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
