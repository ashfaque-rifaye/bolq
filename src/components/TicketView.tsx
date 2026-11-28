import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { getCity } from "../../shared/data";
import { costSplit } from "../../shared/guide";
import type { LangCode, Ticket } from "../../shared/types";
import { UPI_APPS, type UpiApp } from "../../shared/upi";
import { Art3D, Icon, ModeTile } from "./Icon";
import { Burst } from "./LiveRide";
import { nm } from "./PlanSheet";

const METHOD: Record<string, string> = { voice: "Voice", biometric: "Voice + fingerprint", pin: "UPI PIN" };

export function TicketView({ ticket, lang, onClose, onRide, onReplay }: { ticket: Ticket; lang: LangCode; onClose: () => void; onRide: () => void; onReplay?: () => void }) {
  const [qr, setQr] = useState("");
  const p = ticket.plan;
  useEffect(() => {
    QRCode.toDataURL(`${ticket.qrPayload}|${ticket.signature}`, { margin: 1, width: 720, errorCorrectionLevel: "M", color: { dark: "#0b0b0f", light: "#ffffff" } }).then(setQr);
  }, [ticket]);
  const city = getCity(p.cityId);
  const split = costSplit(p);
  const upi = (ticket.upiApp as UpiApp | undefined) ?? "gpay";
  return (
    <section className="ticket-screen" aria-label="Your ticket">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="topbar">
        <button className="iconbtn" onClick={onClose} aria-label="Close ticket"><Icon name="back" /></button>
        <span className="tag good"><Icon name="shield" size={12} /> {ticket.provisional ? "Saved offline" : "Confirmed & signed"}</span>
      </div>
      <div className="tk-top rise" style={{ position: "relative" }}>
        <span style={{ display: "inline-block" }}><Art3D name="ticket" size="lg" /></span>
        <Burst />
        <h2>{ticket.provisional ? "Ticket saved" : "Ticket ready"}</h2>
        <div className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>One QR for every ride · {city.name.en}</div>
      </div>

      <div className="glass edge rise" style={{ animationDelay: ".1s", padding: 16 }}>
        <div className="tk-qr">{qr ? <img src={qr} alt={`QR ticket ${ticket.orderId}`} /> : <div style={{ aspectRatio: "1" }} />}</div>
        <div className="tk-legs">{p.legs.filter((l) => l.mode !== "walk").map((l, i) => <ModeTile key={i} mode={l.mode} size="sm" />)}</div>
        <div className="perf" />
        <div className="tk-row"><span>From</span><b>{nm(p.from, lang)}</b></div>
        <div className="tk-row"><span>To</span><b>{nm(p.to, lang)}</b></div>
        <div className="tk-row"><span>Travellers</span><b>{p.pax} · {p.isReturn ? "Return" : "One way"}</b></div>
        <div className="tk-row"><span>Paid now</span><b>₹{ticket.paid ?? split.now} · {UPI_APPS[upi].name} · {METHOD[ticket.method]}</b></div>
        {split.later > 0 && <div className="tk-row"><span>On the way</span><b>Autos ~₹{split.later}, paid to drivers</b></div>}
        {p.discount.amount > 0 && <div className="tk-row"><span>You saved</span><b style={{ color: "var(--good-ink)" }}>₹{p.discount.amount} ({p.discount.pct}% off)</b></div>}
        <div className="tk-row" style={{ borderBottom: 0 }}><span>Order</span><b style={{ fontFamily: "ui-monospace, monospace", fontSize: 12.5 }}>{ticket.orderId}</b></div>
      </div>

      <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
        <button className="btn iri" onClick={onRide}><Icon name="navigation" size={18} /> Start journey guide</button>
        {onReplay && <button className="btn ghost" onClick={onReplay}><Icon name="volume" size={18} /> Read it again</button>}
      </div>
      <p className="hint">Valid today. Show it at the metro gate, train platform and to the bus conductor.</p>
    </section>
  );
}
