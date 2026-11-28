import { useMemo } from "react";
import { getCity } from "../../shared/data";
import { guide } from "../../shared/guide";
import { modeName } from "../../shared/i18n";
import type { LangCode } from "../../shared/types";
import type { Agent } from "../lib/agent";
import type { Ride } from "../lib/ride";
import { BackButton, Icon, ModeTile } from "./Icon";
import { JourneyMap, planSegments } from "./JourneyMap";
import { Orb } from "./Orb";
import { nm } from "./PlanSheet";

export function RideScreen({ ride, agent, lang, onBook, onBack }: { ride: Ride; agent: Agent; lang: LangCode; onBook: () => void; onBack: () => void }) {
  const r = ride.ride;
  const geo = useMemo(() => (r ? planSegments(r.ticket.plan) : null), [r?.ticket.orderId]);
  if (!r || !geo) {
    return (
      <div className="screen" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
        <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
        <div className="topbar" style={{ position: "absolute", top: 12, left: 18, right: 18 }}><BackButton onClick={onBack} /></div>
        <Orb state="idle" size={170} />
        <h2 className="display" style={{ fontSize: 28, margin: "18px 0 6px" }}>Your <span className="g">guide</span></h2>
        <p className="muted" style={{ maxWidth: 270, lineHeight: 1.55 }}>Book a journey by voice. Bolq walks you through every change, platform and auto, and answers “aage kya karna hai?”</p>
        <button className="btn iri" style={{ width: "auto", marginTop: 16 }} onClick={onBook}><Icon name="mic" size={18} /> Plan by voice</button>
      </div>
    );
  }
  const city = getCity(r.ticket.plan.cityId);
  const cur = r.stops[r.idx];
  const next = r.stops[r.idx + 1];
  const total = r.stops[r.stops.length - 1].at;
  const left = Math.max(0, total - cur.at);
  const L = lang;
  const modeL = (m: Parameters<typeof modeName>[0]) => modeName(m, L === "hi" ? "hi" : L === "ta" || L === "te" ? L : "hinglish");
  const steps = guide(r.ticket.plan, L);
  const step = steps[Math.min(steps.length - 1, (next ?? cur).leg)];
  const legIdx = Math.min(geo.segments.length - 1, cur.leg);
  const legStops = r.stops.filter((s) => s.leg === cur.leg);
  const tInLeg = legStops.length > 1 ? Math.max(0, legStops.indexOf(cur)) / (legStops.length - 1) : 0;

  return (
    <div className="screen">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="topbar">
        <div className="row">
          <BackButton onClick={onBack} />
          <Orb state={agent.busy === "idle" ? "idle" : agent.busy} size={44} />
          <div>
            <div style={{ fontWeight: 800 }}>{r.done ? "Arrived" : "On your way"}</div>
            <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{nm(r.ticket.plan.from, L)} → {nm(r.ticket.plan.to, L)}</div>
          </div>
        </div>
        <button className="pill sm" onClick={ride.stop}>End</button>
      </div>

      <div className="map-card" style={{ height: 220 }}>
        <JourneyMap city={city} segments={geo.segments} markers={geo.markers} vehicle={{ seg: legIdx, t: r.done ? 1 : tInLeg, icon: cur.mode === "walk" ? "walk" : cur.mode }} iso />
      </div>

      <div className="glass edge ride-now rise" style={{ marginTop: 12 }}>
        <span className="chip-dark"><Icon name={cur.mode === "walk" ? "walk" : cur.mode} size={14} /> {r.done ? "Done" : `${modeL(cur.mode)} · ${left} min left`}</span>
        <div className="big">{r.done ? nm(cur.name, L) : next ? nm(next.name, L) : nm(cur.name, L)}</div>
        <div className="muted" style={{ fontSize: 13, fontWeight: 600 }}>{r.done ? "You've reached your destination" : next?.change && next.change !== next.mode ? `Next: change to ${modeL(next.change)}` : "Next stop"}</div>
        <div className="track" aria-hidden="true">
          {r.stops.map((_, i) => (
            <span key={i} style={{ display: "contents" }}>
              {i > 0 && <i className={i <= r.idx ? "done" : ""} />}
              <b className={i < r.idx ? "done" : i === r.idx ? "cur" : ""}>{i === r.idx && <Icon name={cur.mode === "walk" ? "walk" : cur.mode} size={15} />}</b>
            </span>
          ))}
        </div>
      </div>

      {!r.done && step && (
        <div className="stepc rise" style={{ marginTop: 10 }}>
          <span className="n"><Icon name="navigation" size={14} /></span>
          <span><b>{step.title}</b><span>{step.detail}</span></span>
        </div>
      )}

      <div className="ride-answer" aria-live="polite">{ride.msg?.show ?? (agent.busy === "listening" ? "Listening…" : "Ask anything about your journey.")}</div>
      <div className="ask-row">
        <button className="pill" onClick={() => ride.ask("next_step")}>Aage kya karna hai?</button>
        <button className="pill" onClick={() => ride.ask("next_station")}>Agla station?</button>
        <button className="pill" onClick={() => ride.ask("auto_where")}>Auto kahan milega?</button>
        <button className="pill" onClick={() => ride.ask("time_left")}>Kitna time?</button>
        <button className={`pill ${agent.busy === "listening" ? "on" : ""}`} onClick={agent.toggleMic}><Icon name="mic" size={16} /> Ask</button>
      </div>

      <div className="stops">
        {r.stops.map((s, i) => (
          <div key={i} className={`stop ${i < r.idx ? "done" : i === r.idx ? "cur" : ""}`}>
            <span className="d">{i < r.idx ? <Icon name="check" size={14} stroke={3} /> : null}</span>
            <span className="n">
              {nm(s.name, L)}
              {s.change && s.change !== s.mode && !s.end && i > 0 && <span className="chg">→ {modeL(s.change)}</span>}
              {i === 0 && <span className="chg">{modeL(s.mode)}</span>}
            </span>
            <span className="x">{s.at} min</span>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 10, gap: 6, flexWrap: "wrap" }}>{r.ticket.plan.legs.map((l, i) => <ModeTile key={i} mode={l.mode} size="sm" />)}</div>
    </div>
  );
}
