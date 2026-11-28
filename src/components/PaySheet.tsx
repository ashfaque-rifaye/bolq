import { useEffect, useRef, useState } from "react";
import { BIOMETRIC_MAX, VOICE_MAX } from "../../shared/payments";
import type { PayTier } from "../../shared/types";
import { UPI_APPS, type UpiApp } from "../../shared/upi";
import type { Agent } from "../lib/agent";
import { hashPin } from "../lib/store";
import { Icon, UpiTile } from "./Icon";
import { Burst } from "./LiveRide";

const TIERS: { k: PayTier; icon: string; title: string; sub: string }[] = [
  { k: "voice", icon: "mic", title: "Voice only", sub: `Under ₹${VOICE_MAX}, within your weekly limit` },
  { k: "biometric", icon: "finger", title: "Voice + fingerprint", sub: `₹${VOICE_MAX}–₹${BIOMETRIC_MAX}` },
  { k: "pin", icon: "lock", title: "UPI PIN", sub: `Over ₹${BIOMETRIC_MAX}, over limit, or unusual` },
];
const REASON: Record<string, string> = {
  large: "This is a large payment.",
  over_limit: "This is more than what's left in your weekly limit.",
  voice_pay_off: "Voice payments are off. You can turn them on in Settings.",
  unusual: "This is much higher than your usual fares, so we double-check.",
};
const PURPOSE: Record<string, string> = { transit: "Transit tickets · one QR", ride: "Ride fare", settle: "Pay your driver" };

export function PaySheet({ agent, stage, pinHash, upi }: { agent: Agent; stage: Extract<Agent["stage"], { k: "pay" }>; pinHash: string; upi: UpiApp }) {
  const amt = stage.amount;
  const app: UpiApp = stage.method && stage.method.kind !== "wallet" ? stage.method.app : upi;
  return (
    <div className="sheet" role="dialog" aria-label="Payment">
      <div className="grabber" />
      <div className="row" style={{ marginBottom: 4 }}>
        <UpiTile app={app} size="sm" />
        <div className="grow"><b>{UPI_APPS[app].name}</b><div className="muted" style={{ fontSize: 12, fontWeight: 600 }}>{PURPOSE[stage.purpose]}</div></div>
        <span className="tag"><Icon name="shield" size={12} /> Secured</span>
      </div>
      <div className="pay">
        {stage.done ? (
          <>
            <div className="paid-check"><Icon name="check" size={48} stroke={3} /><Burst /></div>
            <h3>Paid ₹{amt} by voice</h3>
            <p>You said “haan” and it's a small fare within your weekly limit, so no PIN was needed.</p>
          </>
        ) : stage.tier === "biometric" ? (
          <Fingerprint amt={amt} onOk={() => agent.approve("biometric")} />
        ) : (
          <Pin amt={amt} reason={stage.reason} pinHash={pinHash} onOk={() => agent.approve("pin")} />
        )}
        <div className="tiers" aria-label="How payments are approved">
          {TIERS.map((t) => (
            <div key={t.k} className={`tier ${t.k === stage.tier ? "on" : ""}`}>
              <span className="ti"><Icon name={t.icon} size={17} /></span>
              <span className="grow"><b>{t.title}</b><small>{t.sub}</small></span>
              {t.k === stage.tier && <Icon name="check" size={18} />}
            </div>
          ))}
        </div>
        {!stage.done && <button className="btn ghost" onClick={agent.cancel}>Cancel</button>}
      </div>
    </div>
  );
}

function Fingerprint({ amt, onOk }: { amt: number; onOk: () => void }) {
  const [p, setP] = useState(0);
  const [ok, setOk] = useState(false);
  const raf = useRef(0);
  const start = useRef(0);
  const hold = () => {
    if (ok) return;
    start.current = performance.now();
    const step = (now: number) => {
      const v = Math.min(1, (now - start.current) / 1100);
      setP(v);
      if (v >= 1) { setOk(true); setTimeout(onOk, 500); return; }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
  };
  const release = () => { if (!ok) { cancelAnimationFrame(raf.current); setP(0); } };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const C = 2 * Math.PI * 70;
  return (
    <>
      <h3>Confirm <span className="royal-text">₹{amt}</span></h3>
      <p>Your voice started the payment. Touch and hold to approve it with your fingerprint.</p>
      <button className={`finger ${ok ? "ok" : ""}`} onPointerDown={hold} onPointerUp={release} onPointerLeave={release}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOk(true); setTimeout(onOk, 300); } }} aria-label="Hold to confirm with fingerprint">
        <svg className="ring" viewBox="0 0 148 148" aria-hidden="true">
          <circle cx="74" cy="74" r="70" fill="none" style={{ stroke: "rgba(var(--w),.12)" }} strokeWidth="4" />
          <circle cx="74" cy="74" r="70" fill="none" stroke="url(#finger-iri)" strokeWidth="5" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - p)} />
          <defs><linearGradient id="finger-iri" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#5be3ff" /><stop offset=".5" stopColor="#9c5bff" /><stop offset="1" stopColor="#ff6fd8" /></linearGradient></defs>
        </svg>
        <Icon name={ok ? "check" : "finger"} size={60} stroke={1.6} />
      </button>
      <div className="muted" style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{ok ? "Approved" : "Hold for a second"}</div>
    </>
  );
}

function Pin({ amt, reason, pinHash, onOk }: { amt: number; reason: string; pinHash: string; onOk: () => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const press = async (k: string) => {
    setErr("");
    if (k === "del") return setPin((v) => v.slice(0, -1));
    const next = (pin + k).slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      if (!pinHash || (await hashPin(next)) === pinHash) setTimeout(onOk, 200);
      else { setErr("That PIN doesn't match. Try again."); setTimeout(() => setPin(""), 300); }
    }
  };
  return (
    <>
      <h3>UPI PIN for <span className="royal-text">₹{amt}</span></h3>
      <p>{REASON[reason] ?? REASON.large} {pinHash ? "" : "Demo: any 4 digits."}</p>
      <div className="pin-dots" aria-label={`${pin.length} of 4 digits entered`}>{[0, 1, 2, 3].map((i) => <i key={i} className={i < pin.length ? "f" : ""} />)}</div>
      <div className="err" role="alert">{err}</div>
      <div className="pinpad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k, i) =>
          k ? <button key={i} onClick={() => press(k)} aria-label={k === "del" ? "Delete" : k}>{k === "del" ? "⌫" : k}</button> : <span key={i} />,
        )}
      </div>
      <div style={{ height: 14 }} />
    </>
  );
}
