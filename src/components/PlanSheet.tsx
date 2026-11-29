import { useMemo, useState } from "react";
import { getCity } from "../../shared/data";
import { costSplit, guide } from "../../shared/guide";
import { modeName } from "../../shared/i18n";
import { cheapest, quotes } from "../../shared/rides";
import type { LangCode, Plan, PlanSet, Pref } from "../../shared/types";
import type { Agent } from "../lib/agent";
import { AppTile, Icon, ModeTile } from "./Icon";
import { JourneyMap, planSegments } from "./JourneyMap";
import { Orb } from "./Orb";

const PREFS: { k: Pref; label: string }[] = [
  { k: "cheapest", label: "Sabse sasta" },
  { k: "fastest", label: "Sabse jaldi" },
  { k: "least_walking", label: "Kam chalna" },
];

export function nm(n: { en: string; hi?: string; ta?: string; te?: string }, lang: LangCode) {
  return lang === "hi" ? n.hi ?? n.en : lang === "ta" ? n.ta ?? n.en : lang === "te" ? n.te ?? n.en : n.en;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function PlanSheet({ agent, stage }: { agent: Agent; stage: { set: PlanSet; plan: Plan } }) {
  const p = stage.plan;
  const L = agent.lang();
  const dirs = p.isReturn ? 2 : 1;
  const city = getCity(p.cityId);
  const [view, setView] = useState<"map" | "steps" | "legs">("map");
  const { segments, markers } = useMemo(() => planSegments(p), [p.id]);
  const split = costSplit(p);
  const steps = guide(p, L);
  const mL = (m: Parameters<typeof modeName>[0]) => cap(modeName(m, L === "hi" ? "hi" : L === "ta" || L === "te" ? L : "hinglish"));
  const autoQuotes = useMemo(() => p.legs.map((l) => (l.mode === "auto" && l.path ? cheapest(quotes(city, l.path[0], l.path[l.path.length - 1], p.pax, ["auto"])) : null)), [p.id]);

  return (
    <div className="sheet" role="dialog" aria-label="Your trip plan">
      <div className="grabber" />
      <div className="sheet-mini">
        <Orb state={agent.busy === "idle" ? "idle" : agent.busy} size={40} />
        <div className="grow muted" style={{ fontSize: 12.5, fontWeight: 700 }}>{agent.busy === "listening" ? "Listening for “haan, book karo”…" : `${city.name.en} · ${p.legs.filter((l) => l.mode !== "walk").length} rides · ${p.minutes} min`}</div>
        <button className="iconbtn" onClick={agent.cancel} aria-label="Cancel trip"><Icon name="x" size={18} /></button>
      </div>

      <div className="trip-head">
        <h3>{nm(p.from, L)} <span className="muted">→</span><br />{nm(p.to, L)}</h3>
        <div className="price"><b>₹{p.total}</b>{p.discount.amount > 0 && <s>₹{p.fareBeforeDiscount}</s>}</div>
      </div>
      <div className="meta">
        <span className="tag"><Icon name="users" size={13} /> {p.pax}</span>
        <span className="tag"><Icon name="clock" size={13} /> {p.minutes} min</span>
        {p.isReturn && <span className="tag"><Icon name="swap" size={13} /> Return</span>}
        {p.walkMinutes > 0 && <span className="tag"><Icon name="walk" size={13} /> {p.walkMinutes} min walk</span>}
        {p.discount.pct > 0 && <span className="tag royal"><Icon name="crown" size={12} /> {p.discount.pct}% off metro</span>}
      </div>

      <div className="row" style={{ gap: 6, margin: "2px 0 6px" }}>
        {p.legs.map((l, i) => (
          <span key={i} style={{ display: "contents" }}>
            {i > 0 && <Icon name="chevron" size={14} className="muted" />}
            <ModeTile mode={l.mode} size="sm" />
          </span>
        ))}
      </div>

      <div className="seg-toggle" style={{ marginTop: 8 }} role="tablist">
        {(["map", "steps", "legs"] as const).map((v) => (
          <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)} role="tab" aria-selected={view === v}>{v === "map" ? "Map" : v === "steps" ? "Steps" : "Fares"}</button>
        ))}
      </div>

      {view === "map" && (
        <div className="map-card rise">
          <JourneyMap city={city} segments={segments} markers={markers} iso />
        </div>
      )}

      {view === "steps" && (
        <div className="steps-list stagger">
          {steps.map((s, i) => (
            <div key={i} className="stepc">
              <span className="n">{i + 1}</span>
              <span><b>{s.title}</b><span>{s.detail}</span></span>
            </div>
          ))}
        </div>
      )}

      {view === "legs" && (
        <div className="timeline stagger">
          {p.legs.map((l, i) => (
            <div className="leg" key={i}>
              <ModeTile mode={l.mode} />
              <div>
                <div className="t">{mL(l.mode)}{l.line ? ` · ${l.line}` : ""}</div>
                <div className="s">{nm(l.from, L)} → {nm(l.to, L)} · {l.km} km · {l.minutes} min{l.stops && l.stops.length > 2 ? ` · ${l.stops.length - 1} stops` : ""}</div>
                {autoQuotes[i] && (
                  <div className="appline">
                    <AppTile app={autoQuotes[i]!.app} size="sm" /> Best: {autoQuotes[i]!.label} ₹{autoQuotes[i]!.price}
                    <button className="pill sm" onClick={() => agent.hailLeg({ name: l.from.en, x: l.path![0].x, y: l.path![0].y }, { name: l.to.en, x: l.path![l.path!.length - 1].x, y: l.path![l.path!.length - 1].y }, p.pax)}>Compare</button>
                  </div>
                )}
              </div>
              <div className="f">{l.fareTotal ? `₹${l.fareTotal * dirs}` : "Free"}{l.fareTotal > 0 && <small>{l.mode === "auto" ? `₹${l.unitFare}/auto` : `₹${l.unitFare} × ${p.pax}`}{dirs > 1 ? " × 2" : ""}</small>}</div>
            </div>
          ))}
          <div className="end-dot"><span /> {nm(p.to, L)}</div>
        </div>
      )}

      <div className="split">
        <div className="glass"><small>Pay now · one QR</small><b>₹{split.now}</b><small>{p.legs.filter((l) => l.mode === "metro" || l.mode === "bus" || l.mode === "train").map((l) => mL(l.mode)).join(" + ") || "Nothing"}</small></div>
        <div className="glass"><small>On the way</small><b>₹{split.later}</b><small>{split.later ? "Autos, paid to the driver's QR at the end" : "No autos needed"}</small></div>
      </div>

      <div className="alts" role="group" aria-label="Other options">
        {PREFS.map((x) => {
          const o = stage.set.byPref[x.k];
          return (
            <button key={x.k} className={`alt ${p.pref === x.k ? "on" : ""}`} onClick={() => agent.pickPref(x.k)} aria-pressed={p.pref === x.k}>
              <em>{x.label}</em><b>₹{o.total}</b><span>{o.minutes} min · {o.legs.filter((l) => l.mode !== "walk").map((l) => l.mode[0].toUpperCase()).join("·") || "W"}</span>
            </button>
          );
        })}
      </div>

      {p.discount.amount > 0 && <div className="fare"><div className="disc"><span>{p.discount.label || "Discount"} · {p.discount.pct}% on metro</span><span>−₹{p.discount.amount}</span></div></div>}

      <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
        <button className="btn iri" onClick={agent.confirm}>
          <Icon name="bolt" size={18} /> {split.now > 0 ? `Haan, book karo · ₹${split.now}` : "Find the best auto"}
        </button>
        <button className={`mic ${agent.busy === "listening" ? "listening" : ""}`} style={{ width: 58, height: 58, flex: "none" }} onClick={agent.toggleMic} aria-label="Answer by voice"><Icon name="mic" size={24} /></button>
      </div>
      <p className="hint">Say <b>“haan, book karo”</b> · <b>“nahi, sabse jaldi wala”</b> · <b>“map dikhao”</b> · <b>“ruko”</b></p>
    </div>
  );
}
