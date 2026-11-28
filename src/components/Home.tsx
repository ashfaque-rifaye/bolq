import { bookings } from "../lib/bookings";
import { picks } from "../lib/history";
import { useEffect, useState } from "react";
import { remaining } from "../../shared/payments";
import { hhmm } from "../../shared/trip";
import type { Ticket, Wallet } from "../../shared/types";
import { UPI_APPS } from "../../shared/upi";
import type { Agent, LiveRide } from "../lib/agent";
import { scheduled, suggestions, type Here } from "../lib/geo";
import type { Settings } from "../lib/store";
import { AppTile, Art3D, BackButton, Icon, UpiTile, type Art } from "./Icon";
import { Orb } from "./Orb";
import { OrbGlyph } from "./OrbGlyph";
import { RealMap } from "./RealMap";
import type { TripAskIn, TripTicket } from "./TripScreen";

const GREET = ["Namaste", "Hello", "வணக்கம்", "नमस्ते", "నమస్కారం", "ನಮಸ್ಕಾರ", "Namaskar"];

export function Home(props: {
  settings: Settings;
  wallet: Wallet;
  tickets: Ticket[];
  rides: LiveRide[];
  agent: Agent;
  riding: boolean;
  here: Here;
  locating: string;
  onLocate: () => void;
  onTrip: (ask: TripAskIn) => void;
  onVoice: () => void;
  onTicket: (t: Ticket) => void;
  onRide: () => void;
  onLive: () => void;
  onSettings: () => void;
  onPrefs: () => void;
  onCity: () => void;
  theme: "light" | "dark";
  onTheme: () => void;
}) {
  const { settings, wallet, agent, here } = props;
  const [g, setG] = useState(0);
  useEffect(() => { const id = setInterval(() => setG((x) => (x + 1) % GREET.length), 2600); return () => clearInterval(id); }, []);
  const st = agent.stage;
  const liveRide = st.k === "live" || st.k === "settle" ? st.ride : null;
  const left = remaining(wallet);
  const l = settings.linked;
  const ideas = suggestions(here, settings.homeCity ?? "bengaluru");
  const sched = scheduled.list();
  const [, bump] = useState(0);
  useEffect(() => { const on = () => bump((x) => x + 1); window.addEventListener("bolq-bookings", on); const id = setInterval(on, 20_000); return () => { window.removeEventListener("bolq-bookings", on); clearInterval(id); }; }, []);
  const forYou = picks(settings.homeCity ?? "bengaluru", settings.linked.rideApps, here).slice(0, 3);
  const myRides = bookings.list().filter((b) => b.status !== "cancelled" && (b.status !== "done" || Date.now() - new Date(b.pickupAt).getTime() < 6 * 3600_000)).slice(0, 4);
  void sched;
  const hr = new Date().getHours();
  const part = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="home2">
      <div className="home-map">
        <RealMap center={[here.lat, here.lon]} zoom={14.5} pins={[{ lat: here.lat, lon: here.lon, kind: "you" }]} fit={false} />
        <div className="home-top">
          <button className="iconbtn" onClick={props.onSettings} aria-label="Settings"><Icon name="settings" size={20} /></button>
          <button className="loc-chip glass" onClick={here.source === "gps" ? props.onLocate : props.onCity}>
            <span className="dot a" />
            <span className="grow"><small>{props.locating === "locating" ? "Finding you…" : here.source === "gps" ? "You are at" : "Showing"}</small><b>{here.name}{here.sub ? `, ${here.sub.split(",")[0]}` : ""}</b></span>
            <Icon name="down" size={14} />
          </button>
          <button className="iconbtn" onClick={props.onTheme} aria-label={props.theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}><Icon name={props.theme === "dark" ? "sun" : "moon"} size={20} /></button>
        </div>
      </div>

      <div className="home-sheet">
        <div className="grabber" />
        <div className="stagger">
          <p className="eyebrow" key={g}><span className="rise" style={{ display: "inline-block" }}>{GREET[g]}</span> · {part}{settings.name ? `, ${settings.name}` : ""}</p>
          <button className="whereto" onClick={() => props.onTrip({})}>
            <span className="whereto-orb" onClick={(e) => { e.stopPropagation(); props.onVoice(); }} role="button" aria-label="Speak your trip"><OrbGlyph size={40} live /></span>
            <span className="grow"><b>Where to?</b><small>Say it in any language, or type</small></span>
            <span className="now-pill"><Icon name="clock" size={13} /> Now</span>
          </button>

          <div className="ideas" aria-label="Suggestions">
            {ideas.map((p, i) => (
              <button key={`${p.name}-${i}`} className="idea" onClick={() => props.onTrip({ to: p })}>
                <Art3D name={p.icon as Art} size="xs" />
                <span><b>{p.name.length > 22 ? p.name.slice(0, 21) + "…" : p.name}</b><small>{p.why}</small></span>
              </button>
            ))}
          </div>

          {liveRide && (
            <button className="glass royal" style={{ width: "100%", textAlign: "left", marginTop: 12 }} onClick={props.onLive}>
              <div className="row"><AppTile app={liveRide.quote.app} size="sm" /><div className="grow"><div className="eyebrow">Live ride</div><b style={{ fontSize: 15 }}>{st.k === "settle" ? "Tap to pay your driver" : `${liveRide.driver.name} · ${liveRide.etaLeft} min away`}</b></div><Icon name="chevron" /></div>
            </button>
          )}

          {myRides.length > 0 && (
            <>
              <h2 className="h2">Your rides <small>driver, OTP, all in one place</small></h2>
              {myRides.map((b) => {
                const t = new Date(b.pickupAt);
                const st = { scheduled: "Scheduled · driver assigned 15 min before", booked: "Booked", arriving: "Arriving now", ontrip: "On the way", done: "Completed", cancelled: "Cancelled" }[b.status];
                return (
                  <div key={b.id} className={`ride-card ${b.status}`}>
                    <img className="ride-app" src={`/brands/${b.app}.webp`} alt="" />
                    <span className="grow">
                      <small className="ride-when">{t.toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })} · {st}</small>
                      <b>{b.to.name}</b>
                      <small>{b.driver ? `${b.driver.name} · ${b.driver.vehicle} · ${b.driver.plate}` : `${b.title} · ~₹${b.fare}`}</small>
                    </span>
                    {b.driver && b.status !== "done" ? <span className="otp sm" aria-label={`OTP ${b.driver.otp}`}>{b.driver.otp.split("").map((c, i) => <i key={i}>{c}</i>)}</span> : <b className="ride-fare">₹{b.fare}</b>}
                  </div>
                );
              })}
            </>
          )}

          {forYou.length > 0 && (
            <>
              <h2 className="h2">For you <small>from your ride apps' history</small></h2>
              <div className="foryou">
                {forYou.map((p) => (
                  <button key={p.trip.to.name + p.trip.app} className="foryou-i" onClick={() => props.onTrip({ to: p.trip.to, mode: p.trip.kind === "metro" ? "metro" : p.trip.kind })}>
                    {p.trip.app === "metro" ? <Art3D name="metro" size="xs" /> : <img src={`/brands/${p.trip.app}.webp`} alt="" />}
                    <span className="grow"><b>{p.trip.to.name}</b><small>{p.why}</small></span>
                    <span className="foryou-tag">{p.trip.label}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          {false && sched.length > 0 && (
            <>
              <h2 className="h2">Scheduled <small>Bolq books them for you</small></h2>
              {sched.slice(0, 3).map((s) => (
                <div key={s.id} className="route-card">
                  <Art3D name="route" size="sm" />
                  <span className="grow"><b>{s.to.name}</b><small>{new Date(s.when).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })} · {s.label} · ~₹{s.price}</small></span>
                  <Icon name="clock" size={18} />
                </div>
              ))}
            </>
          )}

          <h2 className="h2">Go by <small>then say or pick where</small></h2>
          <div className="modes">
            {([["metro", "Metro", "metro"], ["train", "Local train", "metro"], ["auto", "Auto", "auto"], ["cab", "Cab", "cab"], ["bike", "Bike", "bike"], ["walk", "Walk", "any"]] as [Art, string, string][]).map(([icon, label, mode]) => (
              <button key={label} className="mode-cell" onClick={() => props.onTrip({ mode })} aria-label={`Go by ${label}`}>
                <Art3D name={icon} />
                {label}
              </button>
            ))}
          </div>

          <h2 className="h2">Your agents <small>working for you</small></h2>
          <div className="agents-grid">
            <button className="agent-card" onClick={() => props.onTrip({ mode: "cab" })}>
              <div className="row" style={{ gap: 0 }}>{(["uber", "ola", "rapido", "nammayatri"] as const).map((a) => <span key={a} style={{ marginRight: -8 }}><AppTile app={a} size="xs" /></span>)}</div>
              <b>Ride compare</b><small>Uber, Ola, Rapido and Namma Yatri, side by side</small>
            </button>
            <button className="agent-card" onClick={() => props.onTrip({ mode: "metro" })}>
              <Art3D name="route" size="sm" />
              <b>Journey planner</b><small>Metro, local train, auto: door to door</small>
            </button>
            <button className="agent-card" onClick={props.onPrefs}>
              <Art3D name="wallet" size="sm" />
              <b>Pay agent</b><small>{l.upi.length ? `${UPI_APPS[l.primaryUpi].name} · ₹${left} voice limit left` : "Link your UPI apps"}</small>
            </button>
            <button className="agent-card" onClick={props.onRide}>
              <Art3D name="guide" size="sm" />
              <b>Guide</b><small>{props.riding ? "Ride in progress" : "Step by step, by voice"}</small>
            </button>
          </div>

          <h2 className="h2">Linked & ready <small><button className="pill sm" onClick={props.onPrefs}>Manage</button></small></h2>
          <button className="glass" style={{ width: "100%", textAlign: "left" }} onClick={props.onPrefs}>
            <div className="row">
              <div className="row" style={{ gap: 0 }}>{l.rideApps.slice(0, 4).map((a) => <span key={a} style={{ marginRight: -6 }}><AppTile app={a} size="sm" /></span>)}{l.upi.slice(0, 4).map((u) => <span key={u} style={{ marginRight: -6 }}><UpiTile app={u} size="sm" /></span>)}</div>
              <span className="grow" />
              {wallet.enabled ? <span className="tag good"><Icon name="shield" size={12} /> Voice pay on</span> : <span className="tag warn">Voice pay off</span>}
            </div>
            <div style={{ marginTop: 12 }}>
              <div className="row" style={{ justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}><b>₹{left} left this week</b><span className="muted">of ₹{wallet.weeklyLimit}</span></div>
              <div className="bar"><i style={{ width: `${(left / Math.max(1, wallet.weeklyLimit)) * 100}%` }} /></div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}

export function Trips({ tickets, tripTickets, rides, onOpen, onOpenTrip, onVoice, onBack }: { tickets: Ticket[]; tripTickets: TripTicket[]; rides: LiveRide[]; onOpen: (t: Ticket) => void; onOpenTrip: (t: TripTicket) => void; onVoice: () => void; onBack: () => void }) {
  const sched = scheduled.list();
  const empty = !tickets.length && !rides.length && !tripTickets.length && !sched.length;
  return (
    <div className="screen">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="topbar"><div className="title-row"><BackButton onClick={onBack} /><h1 className="display">Your <span className="g">trips</span></h1></div></div>
      <p className="muted" style={{ margin: "6px 0 16px", fontSize: 13.5 }}>Tickets are saved on this phone and open without internet.</p>
      {empty && (
        <div className="glass" style={{ textAlign: "center", padding: 26, display: "grid", justifyItems: "center" }}>
          <Orb state="idle" size={110} />
          <p style={{ fontWeight: 800, margin: "10px 0 4px" }}>No trips yet</p>
          <p className="muted" style={{ margin: "0 0 14px", fontSize: 13.5 }}>Say where you're going and Bolq handles the rest.</p>
          <button className="cta" onClick={onVoice}><span className="cta-orb"><OrbGlyph size={34} live /></span><span className="grow"><b>Speak a trip</b><small>any language</small></span><Icon name="chevron" size={20} /></button>
        </div>
      )}
      <div className="stagger">
        {sched.map((s) => (
          <div key={s.id} className="route-card"><Art3D name="route" size="sm" /><span className="grow"><b>{s.to.name}</b><small>Scheduled · {new Date(s.when).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })} · {s.label}</small></span><Icon name="clock" size={18} /></div>
        ))}
        {tripTickets.map((t) => (
          <button key={t.id} className="route-card" onClick={() => onOpenTrip(t)}>
            <Art3D name="ticket" size="sm" />
            <span className="grow"><b>{t.from.name} → {t.to.name}</b><small>{new Date(t.at).toLocaleDateString("en-IN")} · {t.option.title} · ₹{t.paid} · arr. {hhmm(t.option.arriveAt)}</small></span>
            <Icon name="chevron" />
          </button>
        ))}
        {tickets.map((t) => (
          <button key={t.orderId} className="route-card" onClick={() => onOpen(t)}>
            <Art3D name="ticket" size="sm" />
            <span className="grow"><b>{t.plan.from.en} → {t.plan.to.en}</b><small>{new Date(t.issuedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · ₹{t.paid ?? t.plan.total}</small></span>
            <Icon name="chevron" />
          </button>
        ))}
        {rides.map((r) => (
          <div key={r.id} className="route-card">
            <AppTile app={r.quote.app} size="sm" />
            <span className="grow"><b>{r.req.from.name} → {r.req.to.name}</b><small>{r.quote.label} · ₹{r.quote.price} · {r.driver.name} · paid</small></span>
            <Icon name="check" size={18} />
          </div>
        ))}
      </div>
    </div>
  );
}
