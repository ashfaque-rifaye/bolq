import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { getCity } from "../../shared/data";
import { KIND_NAME, RIDE_APPS } from "../../shared/rides";
import { UPI_APPS, methodLabel, upiLink } from "../../shared/upi";
import type { Agent, LiveRide as Ride } from "../lib/agent";
import { AppTile, Icon, UpiTile } from "./Icon";
import { JourneyMap, type Segment } from "./JourneyMap";
import { Orb } from "./Orb";

const PHASES = ["Driver assigned", "Arrived", "On the way", "Paid"];

/** Live ride: driver approaching on the map, OTP, trip progress, then pay the driver's QR. */
export function LiveRideView({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const st = agent.stage;
  const ride: Ride | null = st.k === "live" || st.k === "settle" || st.k === "done" ? st.ride : null;
  const city = getCity(ride?.req.cityId ?? "indore");
  const [qr, setQr] = useState("");
  const link = ride ? upiLink(ride.driver.upi, ride.driver.name, ride.quote.price, `${RIDE_APPS[ride.quote.app].name} ride ${ride.id}`) : "";
  useEffect(() => {
    if (st.k === "settle" && link) QRCode.toDataURL(link, { margin: 1, width: 720, color: { dark: "#0b0b0f", light: "#ffffff" } }).then(setQr);
  }, [st.k, link]);

  const geo = useMemo(() => {
    if (!ride) return null;
    const a = ride.req.from, b = ride.req.to;
    const start = { x: a.x + 0.9, y: a.y + 0.7 };
    const segments: Segment[] = [
      { pts: [start, { x: a.x, y: a.y }], color: "#5be3ff", dashed: true, mode: "car" },
      { pts: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }], color: ride.quote.kind === "auto" ? "#3ee6a0" : "#9c5bff", mode: "car" },
    ];
    return { segments, markers: [{ p: { x: a.x, y: a.y }, kind: "from" as const, label: a.name }, { p: { x: b.x, y: b.y }, kind: "to" as const, label: b.name }] };
  }, [ride?.id]);

  if (!ride || !geo) return null;
  const phaseIdx = st.k === "done" ? 3 : st.k === "settle" ? 2 : ride.phase === "coming" ? 0 : ride.phase === "arrived" ? 1 : 2;
  const vehicle = ride.phase === "coming" ? { seg: 0, t: ride.progress, icon: ride.quote.kind === "bike" ? "bike" : ride.quote.kind === "auto" ? "auto" : "cab" } : { seg: 1, t: st.k === "live" ? ride.progress : 1, icon: ride.quote.kind === "bike" ? "bike" : ride.quote.kind === "auto" ? "auto" : "cab" };
  const headline = st.k === "done" ? "You've arrived" : st.k === "settle" ? "Pay your driver" : ride.phase === "coming" ? `${ride.driver.name.split(" ")[0]} arrives in ${ride.etaLeft} min` : ride.phase === "arrived" ? "Your ride is here" : `${ride.tripLeft} min to ${ride.req.to.name}`;

  return (
    <section className="live" aria-label="Live ride">
      <div className="live-map">
        <JourneyMap city={city} segments={geo.segments} markers={geo.markers} vehicle={vehicle} iso />
        <div style={{ position: "absolute", top: "max(14px, env(safe-area-inset-top))", left: 16, zIndex: 3 }}>
          <button className="iconbtn" onClick={onClose} aria-label="Back"><Icon name="back" /></button>
        </div>
      </div>
      <div className="live-panel">
        <div className="glass edge rise" style={{ padding: 16 }}>
          <div className="row">
            <Orb state={agent.busy === "idle" ? "idle" : agent.busy} size={40} />
            <div className="grow">
              <div className="eyebrow">{RIDE_APPS[ride.quote.app].name} · {KIND_NAME[ride.quote.kind]}</div>
              <b style={{ fontSize: 20, letterSpacing: "-0.02em" }}>{headline}</b>
            </div>
          </div>
          <div className="phases" aria-hidden="true">{PHASES.map((p, i) => <i key={p} className={i < phaseIdx ? "done" : i === phaseIdx ? "cur" : ""} />)}</div>
          <div className="row muted" style={{ justifyContent: "space-between", fontSize: 11, fontWeight: 700 }}>{PHASES.map((p) => <span key={p}>{p}</span>)}</div>
        </div>

        {st.k !== "settle" && st.k !== "done" && (
          <div className="glass rise" style={{ marginTop: 10, animationDelay: ".08s" }}>
            <div className="driver">
              <div className="avatar">{ride.driver.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}</div>
              <div>
                <b style={{ fontSize: 16 }}>{ride.driver.name}</b>
                <div className="muted" style={{ fontSize: 12.5, fontWeight: 600 }}>{ride.driver.vehicle} · <Icon name="star" size={11} /> {ride.driver.rating}</div>
                <div style={{ fontWeight: 800, letterSpacing: "0.06em", marginTop: 4 }}>{ride.driver.plate}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="eyebrow" style={{ fontSize: 10 }}>OTP</div>
                <span className="otp">{ride.driver.otp.split("").map((c, i) => <i key={i}>{c}</i>)}</span>
              </div>
            </div>
            <div className="row" style={{ marginTop: 12, gap: 8 }}>
              <span className="tag">{ride.paid ? <><Icon name="check" size={12} /> Paid · {methodLabel(ride.method)}</> : <><Icon name="clock" size={12} /> {methodLabel(ride.method)}</>}</span>
              <span className="tag">₹{ride.quote.price}</span>
            </div>
          </div>
        )}

        {st.k === "settle" && (
          <div className="glass royal rise" style={{ marginTop: 10, textAlign: "center" }}>
            <div className="eyebrow">{ride.driver.name}'s UPI QR · from the {RIDE_APPS[ride.quote.app].name} driver app</div>
            <div className="upi-qr">{qr && <img src={qr} alt={`UPI QR for ₹${ride.quote.price}`} />}<span className="badge"><UpiTile app={ride.method.kind === "end" ? ride.method.app : "gpay"} size="sm" /></span></div>
            <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.04em" }} className="royal-text">₹{ride.quote.price}</div>
            <div className="muted" style={{ fontSize: 12, fontWeight: 600, margin: "4px 0 12px", wordBreak: "break-all" }}>{ride.driver.upi} · exact fare filled in</div>
            <button className="btn iri" onClick={agent.settleNow}><Icon name="bolt" size={18} /> Pay with {ride.method.kind === "end" ? UPI_APPS[ride.method.app].name : "UPI"}</button>
            <p className="hint">Or just say <b>“haan”</b>.</p>
          </div>
        )}

        {st.k === "done" && (
          <div className="glass edge rise" style={{ marginTop: 10, textAlign: "center", position: "relative" }}>
            <div className="paid-check"><Icon name="check" size={48} stroke={3} /><Burst /></div>
            <h3 style={{ margin: "10px 0 4px", fontSize: 22 }}>₹{ride.quote.price} paid</h3>
            <p className="muted" style={{ margin: "0 0 14px", fontSize: 13.5 }}>{methodLabel(ride.method)} · {ride.driver.name} · {ride.quote.km} km</p>
            <button className="btn" onClick={() => { agent.finishRide(); onClose(); }}>Done</button>
          </div>
        )}

        <div className="row" style={{ marginTop: 12, gap: 8 }}>
          <button className={`pill ${agent.busy === "listening" ? "on" : ""}`} onClick={agent.toggleMic}><Icon name="mic" size={16} /> Ask</button>
          <span className="muted" style={{ fontSize: 12.5 }}>“driver kahan hai?” · “OTP kya hai?”</span>
        </div>
        {agent.reply && <p className="ride-answer" aria-live="polite">{agent.reply.show}</p>}
        <div className="row" style={{ marginTop: 6 }}><AppTile app={ride.quote.app} size="sm" /><span className="muted" style={{ fontSize: 12 }}>Booked through Bolq's {RIDE_APPS[ride.quote.app].name} agent{RIDE_APPS[ride.quote.app].ondc ? " · ONDC open network" : ""}</span></div>
      </div>
    </section>
  );
}

export function Burst() {
  const bits = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    const r = 70 + (i % 3) * 18;
    const colors = ["#5be3ff", "#9c5bff", "#ff6fd8", "#ffd27a", "#3ee6a0"];
    return <i key={i} style={{ background: colors[i % colors.length], ["--dx" as string]: `${Math.cos(a) * r}px`, ["--dy" as string]: `${Math.sin(a) * r}px`, animationDelay: `${(i % 4) * 0.03}s` }} />;
  });
  return <span className="burst" aria-hidden="true">{bits}</span>;
}
