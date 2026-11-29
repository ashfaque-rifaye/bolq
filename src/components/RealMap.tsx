// Real street map (OpenStreetMap data, OpenFreeMap vector tiles, MapLibre). Styled like ride apps:
// light or dark base, coloured route legs, pulsing "you are here", pins, a moving vehicle, tilt + 3D.
import maplibregl, { type LngLatBoundsLike, type Map as MLMap, type Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";

export interface MapLeg { coords: [number, number][]; color: string; dashed?: boolean; dim?: boolean }
export interface MapPin { lat: number; lon: number; kind: "you" | "from" | "to" | "stop" | "change"; label?: string; color?: string }

// Light: OpenFreeMap Liberty (green parks, coloured roads, water, 3D buildings). Dark: CARTO Dark Matter.
// No key needed. If a provider is slow or blocked, the other one takes over so the map is never blank.
const STYLE = { light: "https://tiles.openfreemap.org/styles/liberty", dark: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json" };
const FALLBACK = { light: "https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json", dark: "https://tiles.openfreemap.org/styles/positron" };

function theme(): "light" | "dark" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function pinEl(p: MapPin): HTMLElement {
  const el = document.createElement("div");
  el.className = `mpin mpin-${p.kind}`;
  if (p.color) el.style.setProperty("--pc", p.color);
  el.innerHTML = p.kind === "to" ? `<svg width="30" height="38" viewBox="0 0 30 38"><path d="M15 37C12 32 2 24 2 14a13 13 0 0 1 26 0c0 10-10 18-13 23Z" fill="var(--pc,#ff4f9a)" stroke="#fff" stroke-width="2.5"/><circle cx="15" cy="14" r="5" fill="#fff"/></svg>` : "<i></i>";
  if (p.label) {
    const l = document.createElement("span");
    l.className = "mpin-label";
    l.textContent = p.label;
    el.appendChild(l);
  }
  return el;
}

export function RealMap({ center, zoom = 13, legs = [], pins = [], vehicle, follow = false, fit = true, tilt = false, interactive = true, padding = 40, className }: {
  center: [number, number]; zoom?: number; legs?: MapLeg[]; pins?: MapPin[]; vehicle?: { lat: number; lon: number; icon?: string; label?: string; heading?: number } | null;
  /** keep the camera on the moving vehicle (live ride tracking) */ follow?: boolean;
  fit?: boolean; tilt?: boolean; interactive?: boolean; padding?: number | { top: number; bottom: number; left: number; right: number }; className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const vMarker = useRef<Marker | null>(null);
  const ready = useRef(false);
  const latest = useRef({ legs, pins, fit, padding, tilt });
  const centerRef = useRef(center);
  centerRef.current = center;
  latest.current = { legs, pins, fit, padding, tilt };

  const draw = () => {
    const m = map.current;
    if (!m || !ready.current) return;
    const { legs: L, pins: P, fit: F, padding: pad } = latest.current;
    const fc = { type: "FeatureCollection" as const, features: L.map((l, i) => ({ type: "Feature" as const, properties: { color: l.color, dashed: l.dashed ? 1 : 0, dim: l.dim ? 1 : 0, i }, geometry: { type: "LineString" as const, coordinates: l.coords.map(([a, b]) => [b, a]) } })) };
    (m.getSource("legs") as maplibregl.GeoJSONSource | undefined)?.setData(fc);
    markers.current.forEach((x) => x.remove());
    markers.current = P.map((p) => new maplibregl.Marker({ element: pinEl(p), anchor: p.kind === "to" ? "bottom" : "center" }).setLngLat([p.lon, p.lat]).addTo(m));
    if (F) {
      const pts: [number, number][] = [...L.flatMap((l) => l.coords), ...P.map((p) => [p.lat, p.lon] as [number, number])];
      if (pts.length > 1) {
        const lats = pts.map((p) => p[0]), lons = pts.map((p) => p[1]);
        const b: LngLatBoundsLike = [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]];
        m.fitBounds(b, { padding: pad, duration: 900, maxZoom: 16, pitch: latest.current.tilt ? 50 : 0, bearing: latest.current.tilt ? -14 : 0 });
      }
    }
  };

  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({ container: box.current, style: STYLE[theme()], center: [center[1], center[0]], zoom, attributionControl: { compact: true }, interactive, pixelRatio: Math.min(3, window.devicePixelRatio || 1), maxPitch: 70, pitch: tilt ? 50 : 0, fadeDuration: 0 });
    map.current = m;
    const setup = () => {
      if (!m.getSource("legs")) {
        m.addSource("legs", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        m.addLayer({ id: "legs-glow", type: "line", source: "legs", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 12, "line-opacity": ["case", ["==", ["get", "dim"], 1], 0.05, 0.22], "line-blur": 4 } });
        m.addLayer({ id: "legs-casing", type: "line", source: "legs", filter: ["==", ["get", "dashed"], 0], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffffff", "line-width": 9, "line-opacity": ["case", ["==", ["get", "dim"], 1], 0.2, 0.95] } });
        m.addLayer({ id: "legs-line", type: "line", source: "legs", filter: ["==", ["get", "dashed"], 0], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 6, "line-opacity": ["case", ["==", ["get", "dim"], 1], 0.3, 1] } });
        m.addLayer({ id: "legs-dash", type: "line", source: "legs", filter: ["==", ["get", "dashed"], 1], layout: { "line-cap": "round" }, paint: { "line-color": ["get", "color"], "line-width": 4, "line-dasharray": [0.2, 1.6] } });
      }
      // 3D buildings when tilted
      if (latest.current.tilt && !m.getLayer("bolq-3d") && m.getSource("openmaptiles")) {
        try {
          m.addLayer({ id: "bolq-3d", type: "fill-extrusion", source: "openmaptiles", "source-layer": "building", minzoom: 14, paint: { "fill-extrusion-color": theme() === "dark" ? "#1d1b33" : "#ddd6ee", "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.75 } }, "legs-glow");
        } catch { /* style without buildings */ }
      }
      ready.current = true;
      draw();
    };
    m.on("load", setup);
    // never leave a blank map: if the base style hasn't drawn in 6 s, switch provider
    let fellBack = false;
    const fallback = () => { if (fellBack || !map.current) return; fellBack = true; m.setStyle(FALLBACK[theme()]); };
    const guard = window.setTimeout(() => { if (!m.isStyleLoaded() || !m.areTilesLoaded()) fallback(); }, 6000);
    m.on("error", (e) => { const msg = String((e as { error?: Error }).error?.message ?? ""); if (!ready.current && /style|Failed to fetch|NetworkError/i.test(msg)) fallback(); });
    m.on("style.load", () => { ready.current = false; setup(); });
    // follow light / dark, and keep the canvas sized to its box (it may mount inside an animating sheet)
    const obs = new MutationObserver(() => m.setStyle((fellBack ? FALLBACK : STYLE)[theme()]));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const ro = new ResizeObserver(() => { m.resize(); if (!latest.current.fit) m.jumpTo({ center: [centerRef.current[1], centerRef.current[0]] }); });
    ro.observe(box.current);
    return () => { window.clearTimeout(guard); obs.disconnect(); ro.disconnect(); m.remove(); map.current = null; ready.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(draw, [JSON.stringify(legs.map((l) => [l.color, l.coords.length, l.coords[0], l.dim])), JSON.stringify(pins)]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!fit && !legs.length) m.easeTo({ center: [center[1], center[0]], zoom, duration: 800 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center[0], center[1]]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!vehicle) { vMarker.current?.remove(); vMarker.current = null; return; }
    if (!vMarker.current) {
      const el = document.createElement("div");
      el.className = "mveh";
      el.innerHTML = `<span class="mveh-ring"></span><img src="/icons/${vehicle.icon ?? "cab"}.webp" alt="" /><b class="mveh-label"></b>`;
      vMarker.current = new maplibregl.Marker({ element: el }).setLngLat([vehicle.lon, vehicle.lat]).addTo(m);
    } else vMarker.current.setLngLat([vehicle.lon, vehicle.lat]);
    const lab = vMarker.current.getElement().querySelector(".mveh-label") as HTMLElement | null;
    if (lab) { lab.textContent = vehicle.label ?? ""; lab.style.display = vehicle.label ? "" : "none"; }
    // live tracking: the camera rides along with the vehicle
    if (follow) m.easeTo({ center: [vehicle.lon, vehicle.lat], zoom: 15.6, pitch: 52, bearing: vehicle.heading ?? m.getBearing(), duration: 1000, easing: (t) => t });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vehicle?.lat, vehicle?.lon, vehicle?.icon, vehicle?.label, follow]);

  return <div ref={box} className={`realmap ${className ?? ""}`} />;
}
