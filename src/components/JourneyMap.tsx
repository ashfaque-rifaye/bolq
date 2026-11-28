import { useId, useMemo, useState } from "react";
import { cityLines } from "../../shared/planner";
import type { City, Mode, Plan, Point } from "../../shared/types";
import { Icon } from "./Icon";

export interface Segment { pts: Point[]; color: string; dashed?: boolean; mode?: Mode | "car" }
export interface Marker { p: Point; kind: "from" | "to" | "change"; label?: string }

const COLORS: Record<string, string> = { metro: "#ffd23f", bus: "#ff9a3d", train: "#ff6fd8", auto: "#3ee6a0", walk: "#c9c9dc", car: "#5be3ff" };

export function planSegments(p: Plan): { segments: Segment[]; markers: Marker[] } {
  const segments: Segment[] = p.legs.filter((l) => l.path && l.path.length > 1).map((l) => ({ pts: l.path!, color: l.color && l.mode !== "bus" ? l.color : COLORS[l.mode], dashed: l.mode === "walk", mode: l.mode }));
  const markers: Marker[] = [];
  const first = p.legs[0]?.path?.[0];
  const last = p.legs[p.legs.length - 1]?.path?.slice(-1)[0];
  if (first) markers.push({ p: first, kind: "from", label: p.from.en });
  p.legs.slice(0, -1).forEach((l) => {
    const end = l.path?.slice(-1)[0];
    if (end && l.mode !== "walk") markers.push({ p: end, kind: "change", label: l.to.en });
  });
  if (last) markers.push({ p: last, kind: "to", label: p.to.en });
  return { segments, markers };
}

function bez(a: Point, b: Point, t: number, bend = 0.18) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const dx = b.x - a.x, dy = b.y - a.y;
  const cx = mx - dy * bend, cy = my + dx * bend;
  const u = 1 - t;
  return { x: u * u * a.x + 2 * u * t * cx + t * t * b.x, y: u * u * a.y + 2 * u * t * cy + t * t * b.y, cx, cy };
}

function along(pts: Point[], t: number): Point {
  if (pts.length === 2) return bez(pts[0], pts[1], t);
  const lens = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
  const total = lens.reduce((s, l) => s + l, 0) || 1;
  let d = t * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]) { const k = lens[i] ? d / lens[i] : 0; return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k }; }
    d -= lens[i];
  }
  return pts[pts.length - 1];
}

export function JourneyMap({ city, segments, markers, vehicle, iso: isoDefault = true, height = "100%", showTools = true }: {
  city: City;
  segments: Segment[];
  markers: Marker[];
  vehicle?: { seg: number; t: number; icon: string };
  iso?: boolean;
  height?: string | number;
  showTools?: boolean;
}) {
  const [iso, setIso] = useState(isoDefault);
  const uid = useId().replace(/:/g, "");
  const W = 360, H = 300, pad = 34;
  const { sx, sy, ctx } = useMemo(() => {
    const pts = [...segments.flatMap((s) => s.pts), ...markers.map((m) => m.p)];
    if (!pts.length) pts.push({ x: 0, y: 0 });
    let minX = Math.min(...pts.map((p) => p.x)), maxX = Math.max(...pts.map((p) => p.x));
    let minY = Math.min(...pts.map((p) => p.y)), maxY = Math.max(...pts.map((p) => p.y));
    const span = Math.max(maxX - minX, maxY - minY, 1.5);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    minX = cx - span / 2; maxX = cx + span / 2; minY = cy - span / 2; maxY = cy + span / 2;
    const k = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxY - minY));
    const sx = (x: number) => W / 2 + (x - cx) * k;
    const sy = (y: number) => H / 2 - (y - cy) * k;
    const ctx = cityLines(city);
    return { sx, sy, ctx };
  }, [segments, markers, city]);

  const d = (s: Segment) => {
    if (s.pts.length === 2) {
      const a = s.pts[0], b = s.pts[1];
      const m = bez(a, b, 0.5);
      return `M${sx(a.x)},${sy(a.y)} Q${sx(m.cx)},${sy(m.cy)} ${sx(b.x)},${sy(b.y)}`;
    }
    return s.pts.map((p, i) => `${i ? "L" : "M"}${sx(p.x)},${sy(p.y)}`).join(" ");
  };
  const veh = vehicle && segments[vehicle.seg] ? along(segments[vehicle.seg].pts, Math.max(0, Math.min(1, vehicle.t))) : null;

  return (
    <div className={`map ${iso ? "iso" : ""}`} style={{ height }}>
      {showTools && (
        <div className="map-tools">
          <button className="pill sm" onClick={() => setIso(!iso)} aria-pressed={iso}><Icon name="layers" size={15} /> {iso ? "3D" : "2D"}</button>
        </div>
      )}
      <div className="plane">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Route map">
          <defs>
            <pattern id={`g${uid}`} width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="rgba(255,255,255,0.05)" /></pattern>
            <filter id={`glow${uid}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
            <radialGradient id={`v${uid}`}><stop offset="0" stopColor="rgba(156,91,255,0.35)" /><stop offset="1" stopColor="transparent" /></radialGradient>
          </defs>
          <rect x={-200} y={-200} width={W + 400} height={H + 400} fill={`url(#g${uid})`} />
          <ellipse cx={W / 2} cy={H / 2} rx={W * 0.6} ry={H * 0.55} fill={`url(#v${uid})`} />
          {/* city context lines */}
          {ctx.map((l, i) => (
            <polyline key={i} points={l.pts.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ")} fill="none" stroke={l.color} strokeOpacity={l.mode === "bus" ? 0.12 : 0.22} strokeWidth={l.mode === "bus" ? 2 : 3} strokeLinecap="round" strokeLinejoin="round" />
          ))}
          {/* route */}
          {segments.map((s, i) => (
            <g key={i}>
              <path d={d(s)} fill="none" stroke={s.color} strokeOpacity={0.25} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" />
              <path d={d(s)} pathLength={1} className="draw" style={{ animationDelay: `${0.25 + i * 0.35}s` }} fill="none" stroke={s.color} strokeWidth={s.dashed ? 3 : 5} strokeDasharray={s.dashed ? "0.02 0.02" : undefined} strokeLinecap="round" strokeLinejoin="round" filter={`url(#glow${uid})`} />
              {s.pts.length > 2 && s.pts.slice(1, -1).map((p, k) => <circle key={k} cx={sx(p.x)} cy={sy(p.y)} r={2.6} fill="#0b0b14" stroke={s.color} strokeWidth={1.5} />)}
            </g>
          ))}
          {markers.map((m, i) => (
            <g key={i} transform={`translate(${sx(m.p.x)},${sy(m.p.y)})`}>
              {m.kind === "from" && <><circle r={14} fill="rgba(91,227,255,0.2)"><animate attributeName="r" values="8;18;8" dur="2s" repeatCount="indefinite" /></circle><circle r={6.5} fill="#5be3ff" stroke="#fff" strokeWidth={2.5} /></>}
              {m.kind === "to" && <><circle r={16} fill="rgba(255,111,216,0.18)" /><path d="M0 4 C-7 -4 -7 -13 0 -15 C7 -13 7 -4 0 4 Z" fill="#ff6fd8" stroke="#fff" strokeWidth={2} transform="translate(0,-2)" /></>}
              {m.kind === "change" && <circle r={5.5} fill="#fff" stroke="#0b0b14" strokeWidth={2.5} />}
              {m.label && (
                <text y={m.kind === "to" ? -22 : -12} textAnchor="middle" fontSize="10.5" fontWeight="800" fill="#fff" paintOrder="stroke" stroke="#05050a" strokeWidth={4}>{m.label.length > 22 ? m.label.slice(0, 21) + "…" : m.label}</text>
              )}
            </g>
          ))}
          {veh && vehicle && (
            <g transform={`translate(${sx(veh.x)},${sy(veh.y)})`} style={{ transition: "transform 1.4s linear" }}>
              <circle r={16} fill="rgba(255,255,255,0.15)"><animate attributeName="r" values="12;20;12" dur="1.6s" repeatCount="indefinite" /></circle>
              <circle r={11} fill="#fff" />
              <foreignObject x={-8} y={-8} width={16} height={16}><div style={{ color: "#0b0b12", display: "grid", placeItems: "center" }}><Icon name={vehicle.icon} size={14} stroke={2.4} /></div></foreignObject>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
