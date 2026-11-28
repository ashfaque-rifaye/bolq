import { useEffect, useState } from "react";
import { CITIES } from "../../shared/data";
import { BIOMETRIC_MAX, remaining, VOICE_MAX } from "../../shared/payments";
import { RIDE_APPS } from "../../shared/rides";
import type { LangCode, Wallet } from "../../shared/types";
import { UPI_APPS } from "../../shared/upi";
import { currentEngine, recognitionSupported, ttsSupported } from "../lib/speech";
import { api, type Usage } from "../lib/api";
import type { Settings } from "../lib/store";
import { AppTile, BackButton, Icon, UpiTile } from "./Icon";
import { PrefsCard } from "./Onboarding";

const LANGS: [LangCode | "auto", string][] = [["auto", "Auto"], ["hinglish", "Hinglish"], ["hi", "हिंदी"], ["en", "English"], ["ta", "தமிழ்"], ["te", "తెలుగు"]];

export function SettingsScreen(p: {
  settings: Settings;
  set: (s: Settings) => void;
  wallet: Wallet;
  setWallet: (w: Wallet) => void;
  ai: string;
  voice: string;
  onEditLinks: () => void;
  onSetupPay: () => void;
  onReset: () => void;
  onBack: () => void;
  onIntro: () => void;
}) {
  const { settings: s, set, wallet: w } = p;
  const l = s.linked;
  const Toggle = ({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) => (
    <button className={`switch ${on ? "on" : ""}`} onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label={label} />
  );
  return (
    <div className="screen">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="topbar"><div className="title-row"><BackButton onClick={p.onBack} /><h1 className="display">Your <span className="g">preferences</span></h1></div></div>

      <div className="stagger">
        <h2 className="h2">Appearance <small><button className="pill sm" onClick={p.onIntro}><Icon name="play" size={12} /> Replay intro</button></small></h2>
        <div className="set-group">
          <div className="set-row" style={{ flexWrap: "wrap" }}>
            <span className="grow" style={{ minWidth: 180 }}><b>Theme</b><small>Auto follows your phone's light or dark mode</small></span>
            <div className="theme-seg" role="radiogroup" aria-label="Theme">
              {([["system", "monitor", "Auto"], ["light", "sun", "Light"], ["dark", "moon", "Dark"]] as const).map(([k, ic, lb]) => (
                <button key={k} className={s.theme === k ? "on" : ""} onClick={() => set({ ...s, theme: k })} role="radio" aria-checked={s.theme === k} aria-label={lb}><Icon name={ic} size={14} />{lb}</button>
              ))}
            </div>
          </div>
        </div>

        <h2 className="h2">Profile</h2>
        <PrefsCard settings={s} limit={w.weeklyLimit} voicePay={w.enabled} />

        <h2 className="h2">Linked apps <small><button className="pill sm" onClick={p.onEditLinks}>Edit</button></small></h2>
        <div className="set-group">
          {l.upi.map((u) => (
            <div key={u} className="set-row"><UpiTile app={u} size="sm" /><span className="grow"><b>{UPI_APPS[u].name}</b><small>{u === l.primaryUpi ? "Primary UPI" : "Linked"}</small></span>
              {u !== l.primaryUpi && <button className="pill sm" onClick={() => set({ ...s, linked: { ...l, primaryUpi: u } })}>Make primary</button>}
            </div>
          ))}
          {l.rideApps.map((a) => (
            <div key={a} className="set-row"><AppTile app={a} size="sm" /><span className="grow"><b>{RIDE_APPS[a].name}</b><small>{RIDE_APPS[a].wallet ? `${RIDE_APPS[a].wallet}: ₹${l.wallets[a] ?? 0}` : "Open network (ONDC)"}</small></span>
              {RIDE_APPS[a].wallet && <button className="pill sm" onClick={() => set({ ...s, linked: { ...l, wallets: { ...l.wallets, [a]: (l.wallets[a] ?? 0) + 200 } } })}>+ ₹200</button>}
            </div>
          ))}
          {!l.upi.length && !l.rideApps.length && <div className="set-row muted">Nothing linked yet.</div>}
        </div>

        <h2 className="h2">Voice pay</h2>
        <div className="set-group">
          <div className="set-row">
            <span className="grow"><b>Approve small fares by voice</b><small>Under ₹{VOICE_MAX}: “haan”. ₹{VOICE_MAX}–₹{BIOMETRIC_MAX}: + fingerprint. Above: UPI PIN.</small></span>
            <Toggle on={w.enabled} label="Voice pay" onChange={(v) => (v && !s.pinHash ? p.onSetupPay() : p.setWallet({ ...w, enabled: v }))} />
          </div>
          <div className="set-row"><span className="grow"><b>Weekly limit</b><small>₹{remaining(w)} left of ₹{w.weeklyLimit}</small></span></div>
          <div className="set-row" style={{ paddingTop: 0 }}><div className="seg">{[200, 300, 500, 800].map((v) => <button key={v} className={`pill sm ${w.weeklyLimit === v ? "on" : ""}`} onClick={() => p.setWallet({ ...w, weeklyLimit: v })}>₹{v}</button>)}</div></div>
          <div className="set-row"><span className="grow"><b>Default payment</b></span>
            <div className="seg">{(["upi", "wallet", "end"] as const).map((k) => <button key={k} className={`pill sm ${l.defaultPay === k ? "on" : ""}`} onClick={() => set({ ...s, linked: { ...l, defaultPay: k } })}>{k === "upi" ? "UPI" : k === "wallet" ? "Wallet" : "After"}</button>)}</div>
          </div>
        </div>

        <h2 className="h2">Language & city</h2>
        <div className="seg">{LANGS.map(([k, label]) => <button key={k} className={`pill sm ${s.lang === k ? "on" : ""}`} onClick={() => set({ ...s, lang: k })}>{label}</button>)}</div>
        <div className="seg" style={{ marginTop: 8 }}>{CITIES.map((c) => <button key={c.id} className={`pill sm ${s.cityId === c.id ? "on" : ""}`} onClick={() => set({ ...s, cityId: c.id })}>{c.name.en}</button>)}</div>

        <h2 className="h2">Voice engine</h2>
        <div className="set-group">
          <div className="set-row"><span className="grow"><b>Engine</b><small>Premium uses Sarvam AI (saaras speech recognition, bulbul voices) when SARVAM_API_KEY is set on the server.</small></span></div>
          <div className="set-row" style={{ paddingTop: 0 }}><div className="seg">{(["auto", "sarvam", "browser"] as const).map((k) => <button key={k} className={`pill sm ${s.voiceEngine === k ? "on" : ""}`} onClick={() => set({ ...s, voiceEngine: k })}>{k === "auto" ? "Auto" : k === "sarvam" ? "Premium" : "Browser"}</button>)}</div></div>
          <div className="set-row"><span className="grow"><b>Hands-free</b><small>Keep listening after Bolq speaks</small></span><Toggle on={s.handsFree} label="Hands-free" onChange={(v) => set({ ...s, handsFree: v })} /></div>
          <div className="set-row"><span className="grow"><b>Speaking speed</b></span><div className="seg">{[0.85, 1, 1.15].map((r) => <button key={r} className={`pill sm ${s.rate === r ? "on" : ""}`} onClick={() => set({ ...s, rate: r })}>{r < 1 ? "Slow" : r === 1 ? "Normal" : "Fast"}</button>)}</div></div>
        </div>

        <h2 className="h2">Accessibility</h2>
        <div className="set-group">
          <div className="set-row"><span className="grow"><b>Large text</b></span><Toggle on={s.largeText} label="Large text" onChange={(v) => set({ ...s, largeText: v })} /></div>
          <div className="set-row"><span className="grow"><b>High contrast</b></span><Toggle on={s.highContrast} label="High contrast" onChange={(v) => set({ ...s, highContrast: v })} /></div>
          <div className="set-row"><span className="grow"><b>Demo speed</b><small>Rides and drivers move fast for demos</small></span><Toggle on={s.demoSpeed} label="Demo speed" onChange={(v) => set({ ...s, demoSpeed: v })} /></div>
        </div>

        <h2 className="h2">System</h2>
        <div className="set-group">
          <Status ok={recognitionSupported()} label="Speech recognition" note={currentEngine() === "sarvam" ? "Sarvam saaras:v4 (premium)" : recognitionSupported() ? "Browser built-in" : "Not supported here. Typing works."} />
          <Status ok={p.voice === "sarvam" || ttsSupported()} label="Spoken replies" note={currentEngine() === "sarvam" ? "Sarvam bulbul voice" : "Browser voices"} />
          <Status ok={p.voice === "sarvam"} label="Premium voice key" note={p.voice === "sarvam" ? "SARVAM_API_KEY set" : "Key not set · using browser speech"} />
          <Status ok={p.ai === "enabled"} label="AI understanding" note={p.ai === "enabled" ? "Claude Haiku / Gemini for unusual sentences and free questions" : "Key not set · rule-based understanding is on"} />
          <Status ok label="Payments & ride apps" note="UPI apps and ride apps linked" />
        </div>

        <UsagePanel />

        <button className="btn ghost" style={{ marginTop: 22 }} onClick={p.onReset}><Icon name="refresh" size={18} /> Reset demo data</button>
        <p className="hint">Bolq · bolo, aur chalo</p>
      </div>
    </div>
  );
}

function UsagePanel() {
  const [u, setU] = useState<Usage | null>(null);
  const [err, setErr] = useState(false);
  const load = () => api.usage().then((x) => { setU(x); setErr(false); }).catch(() => setErr(true));
  useEffect(() => { load(); const id = setInterval(load, 15000); return () => clearInterval(id); }, []);
  if (err || !u) return null;
  const pct = Math.min(100, (u.spentUsd / Math.max(0.01, u.budgetUsd)) * 100);
  const rows = Object.entries(u.byModel).sort((a, b) => b[1].usd - a[1].usd);
  const mon = (k: "vertex" | "aistudio" | "anthropic", label: string, on: boolean) => {
    const m = u.monitor[k];
    const ok = on && (m.recentCalls === 0 || m.lastStatus === 200);
    return <Status key={k} ok={ok} label={label} note={!on ? "Not configured" : m.recentCalls ? `Last ${m.lastStatus} · ${m.errors}/${m.recentCalls} recent errors · ~${m.avgMs} ms` : "Configured · no calls yet"} />;
  };
  return (
    <>
      <h2 className="h2">AI models & cost <small>live</small></h2>
      <div className="set-group">
        <div className="set-row" style={{ display: "block" }}>
          <div className="row" style={{ justifyContent: "space-between", fontSize: 13, marginBottom: 6 }}><b>${u.spentUsd.toFixed(4)} spent</b><span className="muted">budget ${u.budgetUsd} · {u.calls} calls</span></div>
          <div className="bar"><i style={{ width: `${pct}%` }} /></div>
        </div>
        {rows.map(([k, m]) => (
          <div key={k} className="set-row"><span className="grow"><b style={{ fontSize: 13.5 }}>{k.split(":")[1]}</b><small>{k.split(":")[0]} · {m.calls} calls · {m.inTok.toLocaleString()} in / {m.outTok.toLocaleString()} out{m.images ? ` · ${m.images} images` : ""}{m.errors ? ` · ${m.errors} errors` : ""}</small></span><b style={{ fontSize: 13.5 }}>${m.usd.toFixed(4)}</b></div>
        ))}
        {mon("vertex", "Google Vertex AI", u.available.vertex)}
        {mon("aistudio", "Google AI Studio", u.available.aistudio)}
        {mon("anthropic", "Anthropic (Haiku / Sonnet only)", u.available.anthropic)}
      </div>
    </>
  );
}

function Status({ ok, label, note }: { ok: boolean; label: string; note: string }) {
  return (
    <div className="set-row">
      <span style={{ width: 30, height: 30, borderRadius: 10, display: "grid", placeItems: "center", background: ok ? "rgba(62,230,160,.16)" : "rgba(255,181,71,.16)", color: ok ? "var(--good-ink)" : "var(--warn-ink)" }}><Icon name={ok ? "check" : "x"} size={16} stroke={2.6} /></span>
      <span className="grow"><b>{label}</b><small>{note}</small></span>
    </div>
  );
}
