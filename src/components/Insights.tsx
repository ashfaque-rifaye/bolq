import { useEffect, useState } from "react";
import { getCity } from "../../shared/data";
import { api, type DemandSummary } from "../lib/api";
import type { Settings } from "../lib/store";
import { BackButton, Icon } from "./Icon";

// Categorical palette validated for colour-blind separation (dataviz validator, light mode).
const LANG_COLOR: Record<string, string> = { hinglish: "#5b8cff", hi: "#d94f9f", en: "#b97d14", ta: "#9466f0", te: "#1ea6ba" };
const LANG_NAME: Record<string, string> = { hinglish: "Hinglish", hi: "Hindi", en: "English", ta: "Tamil", te: "Telugu" };

export function Insights({ settings, onCity, onBack }: { settings: Settings; onCity: () => void; onBack: () => void }) {
  const city = getCity(settings.cityId);
  const [d, setD] = useState<DemandSummary | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    setD(null);
    setErr(false);
    api.demand(city.id).then(setD).catch(() => setErr(true));
  }, [city.id]);

  return (
    <div className="screen">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="topbar">
        <div className="title-row"><BackButton onClick={onBack} /><h1 className="display">City <span className="g">demand</span></h1></div>
        <button className="pill" onClick={onCity}><Icon name="pin" size={16} /> {city.name.en} <Icon name="down" size={14} /></button>
      </div>
      <p className="muted" style={{ margin: "6px 0 16px", fontSize: 14, lineHeight: 1.5 }}>
        For the transit authority: what riders ask for by voice, and where the network doesn't serve them yet. Anonymous: only the two places, group size, time and language.
      </p>
      {err && <div className="card muted">Connect to the internet to load demand data.</div>}
      {!d && !err && <div className="card muted">Loading…</div>}
      {d && <div className="stagger"><Body d={d} /></div>}
    </div>
  );
}

function Body({ d }: { d: DemandSummary }) {
  const maxRoute = Math.max(1, ...d.topRoutes.map((r) => r.count));
  const maxHour = Math.max(1, ...d.byHour);
  const langs = Object.entries(d.byLang).sort((a, b) => b[1] - a[1]);
  const langTotal = langs.reduce((s, [, v]) => s + v, 0) || 1;
  const peak = d.byHour.indexOf(maxHour);

  return (
    <div className="fade-in">
      <div className="stats">
        <div className="stat hero-stat"><b>{d.total.toLocaleString("en-IN")}</b><span>trip requests</span></div>
        <div className="stat"><b>{d.riders.toLocaleString("en-IN")}</b><span>riders</span></div>
        <div className="stat"><b>{d.metroShare}%</b><span>trips the metro helps</span></div>
        <div className="stat"><b>{peak}:00</b><span>busiest hour</span></div>
      </div>

      <h2 className="h2">Where people want to go <small>bubble = requests</small></h2>
      <CityMap d={d} />

      <h2 className="h2">Top routes <small>last 7 days</small></h2>
      <div className="glass" style={{ padding: "6px 16px" }}>
        {d.topRoutes.map((r) => (
          <div key={r.fromId + r.toId} className="routebar" title={`${r.from.en} → ${r.to.en}: ${r.count} requests`}>
            <span className="nm">{r.from.en} → {r.to.en}</span>
            <span className="ct">{r.count} {!r.usesMetro && <span className="tag warn" style={{ height: 20, marginLeft: 4 }}>no metro</span>}</span>
            <span className="bb"><i style={{ width: `${(r.count / maxRoute) * 100}%`, background: r.usesMetro ? "#5b8cff" : "#b97d14" }} /></span>
          </div>
        ))}
      </div>

      <h2 className="h2">When people ask <small>by hour</small></h2>
      <div className="glass">
        <svg viewBox="0 0 312 120" width="100%" role="img" aria-label={`Requests by hour, busiest at ${peak}:00`}>
          {d.byHour.map((v, h) => {
            const bh = Math.max(2, (v / maxHour) * 92);
            return (
              <g key={h}>
                <rect x={h * 13 + 1} y={100 - bh} width={10} height={bh} rx={3} fill={h === peak ? "#8a4ff0" : "rgba(156,91,255,.35)"}>
                  <title>{`${h}:00 · ${v} requests`}</title>
                </rect>
                <rect x={h * 13} y={0} width={13} height={100} fill="transparent"><title>{`${h}:00 · ${v} requests`}</title></rect>
              </g>
            );
          })}
          <line x1="0" x2="312" y1="100.5" y2="100.5" style={{ stroke: "rgba(var(--w),.12)" }} />
          {[0, 6, 12, 18, 23].map((h) => (
            <text key={h} x={h * 13 + 6} y={116} fontSize="10" textAnchor="middle" fill="var(--mute)" fontWeight="600">{h}:00</text>
          ))}
        </svg>
      </div>

      <h2 className="h2">Languages riders speak</h2>
      <div className="glass">
        <div style={{ display: "flex", gap: 2, height: 14, borderRadius: 99, overflow: "hidden" }} role="img" aria-label={langs.map(([k, v]) => `${LANG_NAME[k]} ${Math.round((v / langTotal) * 100)}%`).join(", ")}>
          {langs.map(([k, v]) => <i key={k} title={`${LANG_NAME[k]}: ${v}`} style={{ flex: v, background: LANG_COLOR[k], borderRadius: 4 }} />)}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", marginTop: 12 }}>
          {langs.map(([k, v]) => (
            <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>
              <i style={{ width: 10, height: 10, borderRadius: 3, background: LANG_COLOR[k] }} />
              {LANG_NAME[k]} <span className="muted">{Math.round((v / langTotal) * 100)}%</span>
            </span>
          ))}
        </div>
      </div>

      {d.unserved.length > 0 && (
        <>
          <h2 className="h2">Suggested feeder buses</h2>
          {d.unserved.slice(0, 3).map((r) => (
            <div key={r.fromId + r.toId} className="callout">
              <Icon name="bus" />
              <span><b>{r.from.en} ↔ {r.to.en}</b>: {r.count} requests this week and no metro on the way. A feeder bus here would carry riders who now take autos.</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function CityMap({ d }: { d: DemandSummary }) {
  const pts = [...d.hotspots.map((h) => ({ x: h.x, y: h.y })), ...d.stations];
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const minX = Math.min(...xs) - 1, maxX = Math.max(...xs) + 1, minY = Math.min(...ys) - 1, maxY = Math.max(...ys) + 1;
  const W = 312, H = 220;
  const sx = (x: number) => ((x - minX) / (maxX - minX)) * W;
  const sy = (y: number) => H - ((y - minY) / (maxY - minY)) * H;
  const maxC = Math.max(1, ...d.hotspots.map((h) => h.count));
  const top = [...d.hotspots].sort((a, b) => b.count - a.count).slice(0, 4).map((h) => h.id);
  const line = d.stations.map((s) => `${sx(s.x)},${sy(s.y)}`).join(" ");
  return (
    <div className="glass" style={{ padding: 10, background: "#0d0d18" }}>
      <svg viewBox={`-10 -10 ${W + 20} ${H + 20}`} width="100%" role="img" aria-label="Map of requested places with the metro line">
        <defs>
          <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="rgba(255,255,255,.05)" /></pattern>
        </defs>
        <rect x={-10} y={-10} width={W + 20} height={H + 20} fill="url(#grid)" />
        {d.stations.length > 1 && <polyline points={line} fill="none" stroke={d.stations[0].color} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />}
        {d.stations.map((s, i) => <circle key={i} cx={sx(s.x)} cy={sy(s.y)} r={3.5} fill="#0b0b14" stroke="#fff" strokeWidth={1.5} />)}
        {d.hotspots.map((h) => (
          <g key={h.id}>
            <circle cx={sx(h.x)} cy={sy(h.y)} r={5 + (h.count / maxC) * 16} fill="#5b8cff" fillOpacity={0.25} stroke="#5b8cff" strokeWidth={1.5} strokeOpacity={0.6}>
              <title>{`${h.name.en}: ${h.count} requests`}</title>
            </circle>
            {top.includes(h.id) && (
              <text x={sx(h.x)} y={sy(h.y) - 9 - (h.count / maxC) * 16} fontSize="10.5" fontWeight="700" textAnchor="middle" fill="#fff" paintOrder="stroke" stroke="#0d0d18" strokeWidth={3}>{h.name.en}</text>
            )}
          </g>
        ))}
      </svg>
      <div style={{ display: "flex", gap: 14, fontSize: 12, fontWeight: 600, color: "var(--text-2)", padding: "4px 6px 2px" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><i style={{ width: 14, height: 4, borderRadius: 2, background: d.stations[0]?.color ?? "#ffd23f" }} /> Metro line</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><i style={{ width: 10, height: 10, borderRadius: 99, background: "#5b8cff", opacity: 0.6 }} /> Requests</span>
      </div>
    </div>
  );
}
