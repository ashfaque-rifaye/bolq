// Payment approval, Indian-UPI style. Tiered: a voice "haan" for small fares within the weekly
// limit, fingerprint for medium ones, and the UPI app's own PIN screen for the rest. The PIN is
// entered on a screen styled for that app (length and bank per app) and is never stored by Bolq:
// in production this hands off to the app's NPCI common library / UPI intent.
import { useEffect, useRef, useState } from "react";
import type { PayTier } from "../../shared/types";
import { UPI_APPS, type UpiApp } from "../../shared/upi";
import { Icon, UpiTile } from "./Icon";
import { Burst } from "./LiveRide";
import { OrbGlyph } from "./OrbGlyph";

const BANK: Record<UpiApp, string> = { gpay: "HDFC Bank", phonepe: "State Bank of India", paytm: "Paytm Payments Bank", amazonpay: "ICICI Bank", bhim: "Canara Bank" };
const PIN_LEN: Record<UpiApp, number> = { gpay: 4, phonepe: 4, paytm: 6, amazonpay: 4, bhim: 6 };
const THEME: Record<UpiApp, string> = { gpay: "#1a73e8", phonepe: "#5f259f", paytm: "#00b9f1", amazonpay: "#232f3e", bhim: "#f47216" };

export function acct(app: UpiApp) {
  return `${BANK[app]} ••${String(4000 + ((app.charCodeAt(0) * 97 + app.length * 31) % 5999)).slice(-4)}`;
}

export function Approve({ amount, payee, note, app, tier, onDone, onCancel }: {
  amount: number; payee: string; note: string; app: UpiApp; tier: PayTier; onDone: (t: PayTier) => void; onCancel: () => void;
}) {
  const [stage, setStage] = useState<"ask" | "pin" | "done">(tier === "pin" ? "pin" : "ask");
  const [hold, setHold] = useState(0);
  const t = useRef(0);
  const finish = (how: PayTier) => { setStage("done"); setTimeout(() => onDone(how), 1300); };
  useEffect(() => () => clearInterval(t.current), []);
  const startHold = () => { clearInterval(t.current); t.current = window.setInterval(() => setHold((h) => { if (h >= 100) { clearInterval(t.current); finish("biometric"); return 100; } return h + 7; }), 60); };
  const stopHold = () => { clearInterval(t.current); setHold((h) => (h >= 100 ? h : 0)); };

  if (stage === "pin") return <UpiPin amount={amount} payee={payee} note={note} app={app} onOk={() => finish("pin")} onCancel={onCancel} />;
  return (
    <div className="approve">
      {stage === "done" ? (
        <div className="approve-done rise">
          <div className="paid-check"><Icon name="check" size={46} stroke={3} /><Burst /></div>
          <h3>₹{amount} paid</h3>
          <p>{payee} · via {UPI_APPS[app].name}</p>
        </div>
      ) : (
        <>
          <div className="approve-head"><UpiTile app={app} size="sm" /><span className="grow"><small>Paying with {UPI_APPS[app].name}</small><b>{acct(app)}</b></span><button className="iconbtn" onClick={onCancel} aria-label="Cancel"><Icon name="x" size={18} /></button></div>
          <div className="approve-amt">₹{amount}</div>
          <div className="approve-to">to <b>{payee}</b> · {note}</div>
          {tier === "voice" ? (
            <>
              <button className="voice-approve" onClick={() => finish("voice")}><OrbGlyph size={64} live /><span>Say <b>“haan, pay karo”</b><br /><small>or tap to approve</small></span></button>
              <p className="hint">Small fare, within your weekly voice limit.</p>
            </>
          ) : (
            <>
              <button className={`finger ${hold >= 100 ? "ok" : ""}`} onPointerDown={startHold} onPointerUp={stopHold} onPointerLeave={stopHold} aria-label="Hold to confirm with fingerprint">
                <svg className="ring" viewBox="0 0 148 148"><circle cx="74" cy="74" r="70" fill="none" style={{ stroke: "rgba(var(--w),.12)" }} strokeWidth="4" /><circle cx="74" cy="74" r="70" fill="none" stroke="url(#fg)" strokeWidth="4" strokeLinecap="round" strokeDasharray={440} strokeDashoffset={440 - (hold / 100) * 440} /><defs><linearGradient id="fg" x1="0" x2="1"><stop offset="0" stopColor="#5be3ff" /><stop offset="1" stopColor="#ff6fd8" /></linearGradient></defs></svg>
                <Icon name="finger" size={54} stroke={1.6} />
              </button>
              <p className="hint">Hold your fingerprint to approve · <button className="linkish" onClick={() => setStage("pin")}>use UPI PIN</button></p>
            </>
          )}
        </>
      )}
    </div>
  );
}

/** The UPI app's PIN screen (styled per app). */
export function UpiPin({ amount, payee, note, app, onOk, onCancel }: { amount: number; payee: string; note: string; app: UpiApp; onOk: () => void; onCancel: () => void }) {
  const n = PIN_LEN[app];
  const [pin, setPin] = useState("");
  const [shake, setShake] = useState(false);
  const press = (k: string) => {
    if (k === "del") return setPin((p) => p.slice(0, -1));
    if (k === "ok") { if (pin.length === n) onOk(); else { setShake(true); setTimeout(() => setShake(false), 400); } return; }
    setPin((p) => (p.length < n ? p + k : p));
  };
  const mandate = /mandate|autopay|limit/i.test(payee);
  return (
    <div className="upipin" style={{ ["--pc" as string]: THEME[app] }}>
      <div className="upipin-head">
        <button className="upipin-x" onClick={onCancel} aria-label="Cancel"><Icon name="back" size={20} /></button>
        <img className="upipin-applogo" src={`/brands/${app}.webp`} alt="" />
        <span className="upipin-app"><b>{UPI_APPS[app].name}</b><small><Icon name="lock" size={11} /> Secure UPI PIN</small></span>
        <span className="upipin-upi" aria-label="UPI">UPI<i /></span>
      </div>
      <div className="upipin-sum">
        <span className="upipin-av"><img src="/brand/icon-192.png" alt="" /></span>
        <small>{mandate ? "Set up AutoPay for" : "Paying"}</small>
        <b className="upipin-payee">{payee.replace(/\s*\(UPI mandate\)/, "")}</b>
        <div className="upipin-amt">₹{amount.toLocaleString("en-IN", { minimumFractionDigits: amount % 1 ? 2 : 0 })}{mandate && <span> / week max</span>}</div>
        <div className="upipin-note">{note}</div>
        <div className="upipin-acct"><Icon name="wallet" size={14} /> {BANK[app]} · XXXX{acct(app).slice(-4)}</div>
      </div>
      <div className="upipin-entry">
        <div className="upipin-label">Enter {n}-digit UPI PIN</div>
        <div className={`upipin-boxes ${shake ? "shake" : ""}`}>{Array.from({ length: n }, (_, i) => <i key={i} className={i < pin.length ? "f" : i === pin.length ? "cur" : ""} />)}</div>
        <p className="upipin-safe"><Icon name="shield" size={12} /> Typed in {UPI_APPS[app].name}. Bolq never sees or stores your PIN.</p>
      </div>
      <div className="upipin-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "del", "0", "ok"].map((k) => (
          <button key={k} className={k === "ok" ? "ok" : k === "del" ? "del" : ""} onClick={() => press(k)} aria-label={k === "del" ? "Delete" : k === "ok" ? "Submit" : k}>
            {k === "del" ? "⌫" : k === "ok" ? <span className="okc"><Icon name="check" size={24} stroke={3} /></span> : k}
          </button>
        ))}
        <div className="upipin-foot">Secured by UPI · NPCI</div>
      </div>
    </div>
  );
}
