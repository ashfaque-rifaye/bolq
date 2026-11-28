import { useEffect, useMemo, useState } from "react";
import { getCity } from "../../shared/data";
import { APP_IDS, KIND_NAME, RIDE_APPS, quotes, type Quote, type RideKind } from "../../shared/rides";
import { UPI_APPS, type PayMethod } from "../../shared/upi";
import type { Agent, HailReq } from "../lib/agent";
import type { Settings } from "../lib/store";
import { AppTile, Art3D, Icon, ModeTile, UpiTile } from "./Icon";
import { Orb } from "./Orb";

const LOGS = ["Opening app…", "Setting pickup…", "Reading fares…", "Checking drivers nearby…"];

/** The orchestrator and one agent per ride app, working in parallel. */
export function AgentsSheet({ req, settings }: { req: HailReq; settings: Settings }) {
  const city = getCity(req.cityId);
  const pref = settings.rideKind;
  const kinds = req.kind ? [req.kind] : pref !== "any" && req.pax <= 3 ? [pref as RideKind] : undefined;
  const qs = useMemo(() => quotes(city, req.from, req.to, req.pax, kinds), [req, city, kinds?.join()]);
  const [t, setT] = useState(0);
  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => { setT(now - start); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  const doneAt: Record<string, number> = { rapido: 1300, nammayatri: 1800, ola: 2400, uber: 2900 };
  return (
    <div className="sheet" role="dialog" aria-label="Checking ride apps">
      <div className="grabber" />
      <div className="orchestrator">
        <Orb state="thinking" size={44} />
        <div className="grow">
          <b style={{ fontSize: 15 }}>Bolq orchestrator</b>
          <div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{req.from.name} → {req.to.name} · {req.pax} {req.pax > 1 ? "people" : "person"}{req.kind ? ` · ${KIND_NAME[req.kind]}` : ""}</div>
        </div>
        <span className="tag iri">{APP_IDS.length} agents</span>
      </div>
      <div className="agents stagger">
        {APP_IDS.map((id) => {
          const a = RIDE_APPS[id];
          const mine = qs.filter((q) => q.app === id);
          const done = t > doneAt[id];
          const best = mine.length ? mine.reduce((x, y) => (y.price < x.price ? y : x)) : null;
          const step = Math.min(LOGS.length - 1, Math.floor((t / doneAt[id]) * LOGS.length));
          return (
            <div key={id} className={`agent-row ${done ? "done" : ""}`}>
              <AppTile app={id} />
              <div>
                <b style={{ fontSize: 15 }}>{a.name} agent</b>
                <div className="log">{done ? (best ? `✓ ${mine.length} option${mine.length > 1 ? "s" : ""} · ${best.eta} min away` : "✓ not available for this trip") : LOGS[step]}</div>
              </div>
              {done ? <span className="res rise">{best ? `₹${best.price}` : "—"}</span> : <span className="spinner" />}
              <div className="scan" />
            </div>
          );
        })}
      </div>
      <p className="hint">{settings.linked.rideApps.length ? "Using the apps you linked." : "Checking every app."}</p>
    </div>
  );
}

function why(q: Quote, all: Quote[]): string {
  const cheapest = all.reduce((a, b) => (b.price < a.price ? b : a));
  const fastest = all.reduce((a, b) => (b.eta < a.eta ? b : a));
  const parts: string[] = [];
  if (q.id === cheapest.id) parts.push("cheapest");
  if (q.id === fastest.id) parts.push("closest driver");
  if (q.surge > 1.05) parts.push(`${Math.round((q.surge - 1) * 100)}% surge right now`);
  if (RIDE_APPS[q.app].ondc) parts.push("zero commission, so the driver keeps the full fare");
  return parts.length ? parts.join(" · ") : `${q.eta} min away`;
}

export function HailSheet({ agent, stage }: { agent: Agent; stage: Extract<Agent["stage"], { k: "hail" }> }) {
  const [kind, setKind] = useState<RideKind | "all">("all");
  const kinds = [...new Set(stage.quotes.map((q) => q.kind))];
  const list = stage.ranked.filter((q) => (kind === "all" ? true : q.kind === kind));
  const pick = stage.pick;
  const others = list.filter((q) => q.id !== pick.id);
  const cheapest = stage.quotes.reduce((a, b) => (b.price < a.price ? b : a));
  const maxSave = Math.max(...stage.quotes.filter((q) => q.kind === pick.kind).map((q) => q.price)) - pick.price;
  return (
    <div className="sheet" role="dialog" aria-label="Ride options">
      <div className="grabber" />
      <div className="sheet-mini">
        <Orb state={agent.busy === "idle" ? "idle" : agent.busy} size={40} />
        <div className="grow muted" style={{ fontSize: 12.5, fontWeight: 700 }}>{agent.busy === "listening" ? "Say “book karo”, “Rapido wala”, or “sabse jaldi”" : `${stage.quotes.length} options from ${new Set(stage.quotes.map((q) => q.app)).size} apps`}</div>
        <button className="iconbtn" onClick={agent.cancel} aria-label="Cancel"><Icon name="x" size={18} /></button>
      </div>
      <div className="trip-head">
        <h3>{stage.req.from.name} <span className="muted">→</span><br />{stage.req.to.name}</h3>
        <div className="price"><b>₹{pick.price}</b>{maxSave > 0 && <s style={{ textDecoration: "none", color: "var(--good-ink)", fontWeight: 700 }}>save ₹{maxSave}</s>}</div>
      </div>
      <div className="meta">
        <span className="tag"><Icon name="route" size={14} /> {pick.km} km</span>
        <span className="tag"><Icon name="clock" size={14} /> {pick.minutes} min ride</span>
        <span className="tag"><Icon name="users" size={14} /> {stage.req.pax}</span>
      </div>
      <button className="offer best rise" onClick={() => agent.pickQuote(pick)}>
        <AppTile app={pick.app} />
        <span>
          <span className="tag royal" style={{ marginBottom: 6 }}><Icon name="crown" size={12} /> Best pick</span>
          <b>{pick.label}</b>
          <small>{pick.eta} min away · {KIND_NAME[pick.kind]}</small>
        </span>
        <span className="p"><b>₹{pick.price}</b></span>
      </button>
      <p className="why">Why: {why(pick, stage.quotes)}.{cheapest.id !== pick.id ? ` Cheapest overall is ${cheapest.label} at ₹${cheapest.price}.` : ""}</p>
      {kinds.length > 1 && (
        <div className="pills" style={{ margin: "10px -18px 6px" }}>
          <button className={`pill sm ${kind === "all" ? "on" : ""}`} onClick={() => setKind("all")}>All</button>
          {kinds.map((k) => <button key={k} className={`pill sm ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>{KIND_NAME[k]}</button>)}
        </div>
      )}
      <div className="stagger">
        {others.slice(0, 6).map((q) => (
          <button key={q.id} className="offer" onClick={() => agent.pickQuote(q)}>
            <AppTile app={q.app} />
            <span>
              <b>{q.label}</b>
              <small>{q.eta} min away{q.surge > 1.05 ? ` · surge ×${q.surge}` : ""}{RIDE_APPS[q.app].ondc ? " · ONDC" : ""}</small>
            </span>
            <span className="p"><b>₹{q.price}</b><br /><ModeTileMini kind={q.kind} /></span>
          </button>
        ))}
      </div>
      <button className="btn iri" style={{ marginTop: 14 }} onClick={() => agent.pickQuote(pick)}><Icon name="bolt" size={18} /> Book {pick.label} · ₹{pick.price}</button>
      <p className="hint">Or say <b>“haan, book karo”</b> · <b>“Rapido wala”</b> · <b>“sabse jaldi”</b></p>
    </div>
  );
}

function ModeTileMini({ kind }: { kind: RideKind }) {
  return <span className="muted" style={{ fontSize: 11, fontWeight: 700 }}>{KIND_NAME[kind]}</span>;
}

export function PayMethodSheet({ agent, stage, settings }: { agent: Agent; stage: Extract<Agent["stage"], { k: "paymethod" }>; settings: Settings }) {
  const q = stage.quote;
  const l = settings.linked;
  const upis = (l.upi.length ? l.upi : ["gpay"]) as (keyof typeof UPI_APPS)[];
  const ordered = [l.primaryUpi, ...upis.filter((u) => u !== l.primaryUpi)].filter((u, i, a) => a.indexOf(u) === i);
  const wallet = RIDE_APPS[q.app].wallet;
  const bal = l.wallets[q.app] ?? 0;
  const same = (m: PayMethod) => JSON.stringify(m) === JSON.stringify(stage.suggested);
  const opts: { m: PayMethod; tile: JSX.Element; title: string; sub: string }[] = [
    ...ordered.map((u) => ({ m: { kind: "upi", app: u } as PayMethod, tile: <UpiTile app={u} />, title: `${UPI_APPS[u].name}`, sub: u === l.primaryUpi ? "Pay now · your primary UPI" : "Pay now" })),
    ...(wallet ? [{ m: { kind: "wallet", app: q.app } as PayMethod, tile: <AppTile app={q.app} />, title: wallet, sub: l.rideApps.includes(q.app) ? `Balance ₹${bal}${bal < q.price ? " · not enough" : ""}` : "Link the app to use its wallet" }] : []),
    { m: { kind: "end", app: l.primaryUpi }, tile: <Art3D name="ticket" />, title: "After the ride", sub: `Bolq pays the driver's QR with ${UPI_APPS[l.primaryUpi].name}` },
  ];
  return (
    <div className="sheet" role="dialog" aria-label="Choose how to pay">
      <div className="grabber" />
      <div className="row" style={{ marginBottom: 12 }}>
        <AppTile app={q.app} />
        <div className="grow"><b style={{ fontSize: 17 }}>{q.label}</b><div className="muted" style={{ fontSize: 12.5, fontWeight: 600 }}>{stage.req.from.name} → {stage.req.to.name}</div></div>
        <b className="royal-text" style={{ fontSize: 28, letterSpacing: "-0.04em" }}>₹{q.price}</b>
      </div>
      <div className="eyebrow" style={{ margin: "6px 2px 10px" }}>How do you want to pay?</div>
      <div className="methods stagger">
        {opts.map((o, i) => (
          <button key={i} className={`method ${same(o.m) ? "on" : ""}`} onClick={() => agent.payWith(o.m)}>
            {o.tile}
            <span><b>{o.title}</b><small>{o.sub}</small></span>
            {same(o.m) ? <span className="tag good">Suggested</span> : <Icon name="chevron" size={18} />}
          </button>
        ))}
      </div>
      {stage.note && <p className="hint" style={{ color: "var(--warn-ink)" }}>{stage.note}</p>}
      <p className="hint">Say <b>“Google Pay se”</b> · <b>“{wallet ?? "wallet"} se”</b> · <b>“ride ke baad”</b> · or just <b>“haan”</b></p>
    </div>
  );
}

export { ModeTile };
