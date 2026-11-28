import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";
import { Logo } from "./Logo";
import { OrbGlyph } from "./OrbGlyph";

export type Device = "iphone" | "fold" | "flip" | "duo";
export const DEVICES: [Device, string, string][] = [
  ["iphone", "iPhone 16 Pro", "6.3″ · Dynamic Island"],
  ["fold", "Galaxy Z Fold", "Unfolded · map + plan side by side"],
  ["flip", "Galaxy Z Flip", "Cover screen + open"],
  ["duo", "Dual screen", "Two screens, one hinge"],
];

// Desktop-only panel next to the phone: what Bolq is, a device switcher for the demo, and a QR.
export function Side({ device, setDevice }: { device: Device; setDevice: (d: Device) => void }) {
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL(location.href, { margin: 1, width: 240 }).then(setQr).catch(() => {});
  }, []);
  return (
    <aside className="side">
      <Logo size={40} />
      <h1>One voice for <em>every ride.</em></h1>
      <p>Say where you're going, in any language. Bolq's agents compare metro, local trains, Uber, Ola, Rapido and Namma Yatri, then book and pay with your own UPI app.</p>
      <div className="devices" role="radiogroup" aria-label="Device">
        {DEVICES.map(([id, name, sub]) => (
          <button key={id} className={`dev ${device === id ? "on" : ""}`} onClick={() => setDevice(id)} role="radio" aria-checked={device === id}>
            <span className={`dev-ic ${id}`} /><span><b>{name}</b><small>{sub}</small></span>
          </button>
        ))}
      </div>
      <ul>
        <li><OrbGlyph size={18} /><span><b>Voice-first:</b> the whole trip is one sentence, in any language.</span></li>
        <li><Icon name="shield" size={18} /><span><b>Tiered voice pay:</b> “haan” for small fares, fingerprint or the UPI app's PIN above.</span></li>
        <li><Icon name="route" size={18} /><span><b>All of India:</b> real maps, every metro and local-train line, auto and cab on real roads.</span></li>
      </ul>
      {qr && (
        <div className="qr">
          <img src={qr} alt="QR code to open Bolq on your phone" />
          <span>Scan to open on your phone. Works best in Chrome on Android.</span>
        </div>
      )}
    </aside>
  );
}

/** Galaxy Z Flip cover screen: Bolq as a tiny widget on the outside display. */
export function CoverScreen({ onOpen, status }: { onOpen: () => void; status: string }) {
  const [t, setT] = useState(new Date());
  useEffect(() => { const id = setInterval(() => setT(new Date()), 15000); return () => clearInterval(id); }, []);
  return (
    <div className="flip-closed" aria-label="Cover screen">
      <div className="cover">
        <span className="cam a" /><span className="cam b" />
        <div className="cover-time">{t.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</div>
        <button className="cover-orb" onClick={onOpen} aria-label="Talk to Bolq"><OrbGlyph size={64} live /></button>
        <div className="cover-text"><b>Bolo, kahan chalna hai?</b><small>{status}</small></div>
      </div>
      <span className="flip-label">Folded · cover screen</span>
    </div>
  );
}
