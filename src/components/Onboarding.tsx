// Voice-first setup. Bolq first shows what it will ask for, then talks the rider through it:
// name → location → consent → scan the phone → ride apps → UPI apps → payment settings it finds
// in those apps (pre-selected, editable) → voice-pay safety → profile. Every step can be answered
// by voice ("haan", "aage", "skip", app names), by tapping, or by typing.
import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { BIOMETRIC_MAX, VOICE_MAX } from "../../shared/payments";
import { APP_IDS, RIDE_APPS, type AppId } from "../../shared/rides";
import type { Wallet } from "../../shared/types";
import { UPI_APPS, UPI_IDS, type Linked, type UpiApp } from "../../shared/upi";
import { LAYER, useBack } from "../lib/back";
import { geo } from "../lib/geo";
import { listen, speak, stopSpeaking } from "../lib/speech";
import type { Settings } from "../lib/store";
import { AppTile, Art3D, Icon, UpiTile, type Art } from "./Icon";
import { SlideToStart } from "./Intro";
import { Orb } from "./Orb";
import { OrbGlyph } from "./OrbGlyph";
import { UpiPin } from "./Pay";
import { VoiceDock, type DockState } from "./VoiceDock";

type Step = "preview" | "hello" | "location" | "consent" | "scan" | "rides" | "upi" | "payments" | "voicepay" | "approve" | "done";
const ORDER: Step[] = ["preview", "hello", "location", "consent", "scan", "rides", "upi", "payments", "voicepay", "approve", "done"];
const DEMO_WALLET: Partial<Record<AppId, number>> = { uber: 250, ola: 120, rapido: 80 };
export type PerApp = "wallet" | "upi" | "end";
// What each ride app is set to today (read from the app after linking).
const FOUND_PAY: Record<AppId, { now: string; suggest: PerApp }> = {
  uber: { now: "Uber Cash ₹250, then UPI", suggest: "wallet" },
  ola: { now: "Ola Money ₹120", suggest: "wallet" },
  rapido: { now: "Cash", suggest: "end" },
  nammayatri: { now: "Pay driver directly (UPI or cash)", suggest: "end" },
};

const PROMPT: Partial<Record<Step, string>> = {
  preview: "नमस्ते! मैं बोल्क हूँ। सेटअप में बस चालीस सेकंड लगेंगे। शुरू करें?",
  hello: "आप किसी भी भाषा में बात कर सकते हैं। आपका नाम क्या है?",
  location: "क्या मैं आपकी लोकेशन देख सकती हूँ? इससे मैं बताऊँगी आप कहाँ से निकल रहे हैं।",
  consent: "मैं आपके फ़ोन में राइड और यूपीआई ऐप्स ढूँढूँगी। सिर्फ़ ऐप के नाम, और कुछ नहीं। ठीक है?",
  rides: "ये राइड ऐप्स मिले। इन्हें जोड़ दूँ?",
  upi: "और ये यूपीआई ऐप्स। मेन ऐप कौन सा रखूँ?",
  payments: "आपके ऐप्स में जो पेमेंट सेट है, मैंने वही चुन लिया है। बदलना हो तो बताइए।",
  voicepay: "सौ रुपये से कम की राइड, बस हाँ बोलकर पे हो जाएगी। चालू करूँ?",
  done: "सब सेट है! बोलो, कहाँ चलना है?",
};

export function Onboarding({ settings, wallet, startAt = 0, onDone, onExit, themeBtn }: { settings: Settings; wallet: Wallet; startAt?: number; onDone: (s: Settings, w: Wallet) => void; onExit: () => void; themeBtn?: React.ReactNode }) {
  const first: Step = startAt >= 4 ? "voicepay" : startAt >= 1 ? "rides" : "preview";
  const [step, setStep] = useState<Step>(first);
  const [s, setS] = useState(settings);
  const [linked, setLinked] = useState<Linked>(settings.onboarded ? settings.linked : { ...settings.linked, rideApps: [], upi: [] });
  const [perApp, setPerApp] = useState<Partial<Record<AppId, PerApp>>>(settings.perApp ?? {});
  const [oneApp, setOneApp] = useState(false);
  const [limit, setLimit] = useState(wallet.weeklyLimit || 300);
  const [consent, setConsent] = useState(true);
  const [found, setFound] = useState<string[]>([]);
  const [linking, setLinking] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [place, setPlace] = useState<string>("");
  const [heard, setHeard] = useState("");
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);
  const idx = ORDER.indexOf(step);

  const box = useRef<HTMLElement>(null);
  const go = (n: Step) => { stopRef.current?.(); stopSpeaking(); setHeard(""); setStep(n); box.current?.scrollTo({ top: 0 }); };
  const next = () => go(ORDER[Math.min(ORDER.length - 1, ORDER.indexOf(step) + 1)]);
  const back = () => (idx > ORDER.indexOf(first) ? go(step === "done" && !consent ? "voicepay" : ORDER[idx - 1]) : onExit());
  useBack(back, true, LAYER.onboarding);

  // ---- speak each step, then listen for a short answer (setup is voice-first) ----
  const answerRef = useRef<(t: string) => void>(() => undefined);
  const talk = () => {
    if (listening) { stopRef.current?.(); setListening(false); return; }
    stopSpeaking(); setSpeaking(false);
    stopRef.current?.();
    setHeard(""); setListening(true);
    stopRef.current = listen("hi-IN", {
      onInterim: (t) => setHeard(t),
      onFinal: (alts) => { setListening(false); answerRef.current(alts[0]?.text ?? ""); },
      onError: (code) => { setListening(false); if (code === "not-allowed") setHeard("Allow the microphone to talk, or tap the arrow"); },
      onEnd: () => setListening(false),
    });
  };
  useEffect(() => {
    const p = PROMPT[step];
    if (!p) return;
    let alive = true;
    setSpeaking(true);
    speak(p, "hi-IN", s.rate).then(() => {
      if (!alive) return;
      setSpeaking(false);
      if (step === "done" || step === "scan" || step === "approve") return;
      talk();
    });
    return () => { alive = false; stopRef.current?.(); stopSpeaking(); setSpeaking(false); setListening(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  answerRef.current = (raw: string) => {
    const t = raw.toLowerCase();
    setHeard(raw);
    const yes = /\b(haan|ha|haa|yes|ok|okay|theek|thik|chalo|aage|next|sure|shuru|kar do|jod do|allow|sab)\b|हाँ|हां|ठीक|चलो|जोड़/.test(t);
    const no = /\b(nahi|nahin|no|skip|baad mein|later|mat)\b|नहीं/.test(t);
    if (step === "hello") {
      const m = raw.match(/(?:naam|name is|i am|i'm|this is|मेरा नाम|नाम)\s+([\p{L}\p{M}]+)/iu) ?? raw.trim().replace(/[.!?]$/, "").match(/^([\p{L}\p{M}]{2,20})$/u);
      if (m) { setS((x) => ({ ...x, name: m[1][0].toUpperCase() + m[1].slice(1) })); setTimeout(next, 700); return; }
      if (yes || no) next();
      return;
    }
    if (step === "rides") {
      const apps = APP_IDS.filter((a) => t.includes(RIDE_APPS[a].name.toLowerCase().split(" ")[0]));
      if (apps.length) { setLinked((l) => ({ ...l, rideApps: apps })); setTimeout(next, 600); return; }
    }
    if (step === "upi") {
      const u = UPI_IDS.find((x) => t.includes(UPI_APPS[x].name.toLowerCase().split(" ")[0]) || (x === "gpay" && /gpay|google/.test(t)));
      if (u) { setLinked((l) => ({ ...l, primaryUpi: u, upi: [...new Set([...l.upi, u])] })); setTimeout(next, 600); return; }
    }
    if (step === "location" && (yes || no)) return yes ? locate() : next();
    if (step === "voicepay" && no) { setConsent(false); go("done"); return; }
    if (step === "voicepay" && yes) { setConsent(true); next(); return; }
    if (yes || no) { if (step === "consent" && no) go("rides"); else next(); return; }
    // The rules missed: let the model read it ("haan bhai sab jod do", "मेरा नाम अशफ़ाक़ है", "PhonePe se karna").
    const st = step as Step;
    setThinking(true);
    api.onboard(st, raw).then((a) => {
      setThinking(false);
      if (st === "hello" && a.name) { setS((x) => ({ ...x, name: a.name })); setTimeout(next, 700); return; }
      if (st === "rides" && a.apps.length) { setLinked((l) => ({ ...l, rideApps: a.apps as AppId[] })); setTimeout(next, 600); return; }
      if (st === "upi" && a.upi) { const u = a.upi as UpiApp; setLinked((l) => ({ ...l, primaryUpi: u, upi: [...new Set([...l.upi, u])] })); setTimeout(next, 600); return; }
      if (st === "location" && (a.yes || a.no)) return a.yes ? locate() : next();
      if (st === "voicepay" && a.no) { setConsent(false); go("done"); return; }
      if (a.yes || a.no) { if (st === "consent" && a.no) go("rides"); else next(); return; }
      setHeard(`“${raw}” · didn't get that, tap the orb and say it again`);
    }).catch(() => { setThinking(false); setHeard(`“${raw}” · tap the orb and say it again`); });
  };

  const locate = () => {
    if (!navigator.geolocation) return next();
    setPlace("Finding you…");
    navigator.geolocation.getCurrentPosition(async (pos) => {
      let name = "your location", sub = "";
      try { const p = await geo.reverse(pos.coords.latitude, pos.coords.longitude); if (p) { name = p.name; sub = p.sub?.split(",")[0] ?? ""; } } catch { /* offline */ }
      setPlace(`${name}${sub ? `, ${sub}` : ""}`);
      try { localStorage.setItem("bolq.here", JSON.stringify({ name, sub, lat: pos.coords.latitude, lon: pos.coords.longitude, source: "gps" })); } catch { /* ignore */ }
      speak(`आप ${name} के पास हैं।`, "hi-IN", s.rate);
      setTimeout(next, 2000);
    }, () => { setPlace("Location is off. You can pick a start point any time."); setTimeout(next, 1600); }, { timeout: 9000 });
  };

  // scan: apps appear one by one (a native build reads the installed ride / UPI app intents)
  useEffect(() => {
    if (step !== "scan") return;
    const all = SCAN_APPS;
    setFound([]);
    const timers = all.map((a, i) => setTimeout(() => setFound((f) => [...f, a]), 500 + i * 420));
    const done = setTimeout(() => {
      setLinked((l) => ({ ...l, rideApps: l.rideApps.length ? l.rideApps : ["uber", "ola", "rapido", "nammayatri"], upi: l.upi.length ? l.upi : ["gpay", "phonepe", "paytm"], primaryUpi: l.upi[0] ?? "gpay" }));
      go("rides");
    }, 500 + all.length * 420 + 900);
    return () => { timers.forEach(clearTimeout); clearTimeout(done); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const toggleRide = (a: AppId) => {
    if (linked.rideApps.includes(a)) return setLinked({ ...linked, rideApps: linked.rideApps.filter((x) => x !== a) });
    setLinking((x) => [...x, a]);
    setTimeout(() => { setLinking((x) => x.filter((y) => y !== a)); setLinked((l) => ({ ...l, rideApps: [...new Set([...l.rideApps, a])] })); }, 900);
  };
  const toggleUpi = (u: UpiApp) => {
    const upi = linked.upi.includes(u) ? linked.upi.filter((x) => x !== u) : [...linked.upi, u];
    setLinked({ ...linked, upi, primaryUpi: upi.includes(linked.primaryUpi) ? linked.primaryUpi : upi[0] ?? "gpay" });
  };

  // payments: read what each app is set to, then pre-select
  useEffect(() => {
    if (step !== "payments") return;
    setReading(true);
    const t = setTimeout(() => {
      setReading(false);
      setPerApp((p) => { const o = { ...p }; for (const a of linked.rideApps) o[a] ??= FOUND_PAY[a].suggest; return o; });
    }, 2600);
    return () => clearTimeout(t);
  }, [step, linked.rideApps]);

  const finish = () => {
    const wallets = { ...linked.wallets };
    for (const a of linked.rideApps) if (DEMO_WALLET[a] !== undefined && wallets[a] === undefined) wallets[a] = DEMO_WALLET[a];
    const lk: Linked = { ...linked, wallets, upi: linked.upi.length ? linked.upi : ["gpay"] };
    onDone({ ...s, linked: lk, perApp: oneApp ? Object.fromEntries(lk.rideApps.map((a) => [a, "upi"])) : perApp, onboarded: true, lang: "auto" }, { ...wallet, enabled: consent, weeklyLimit: limit });
  };

  const dock: DockState = listening ? "listening" : thinking ? "thinking" : speaking ? "speaking" : "idle";
  const primary = (label: string, onClick: () => void, sub = "or just say “haan”") => (
    <VoiceDock label={label} hint={heard && !listening && !thinking ? heard : sub} state={dock} heard={heard} onTalk={talk} onNext={onClick} />
  );

  return (
    <section className="onb" aria-label="Set up Bolq" ref={box}>
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="onb-top">
        <button className="iconbtn" onClick={back} aria-label="Back"><Icon name="back" /></button>
        <div className="steps" aria-hidden="true">{ORDER.slice(1, -1).map((x, i) => <i key={x} className={i < idx ? "on" : ""} />)}</div>
        {themeBtn}
      </div>

      {step === "preview" && (
        <div className="stagger onb-body">
          <h1>Before we start,<br /><span className="grad">here's what I'll ask.</span></h1>
          <p className="lead">About 40 seconds, mostly by voice. Nothing is linked without your yes.</p>
          <ol className="tl">
            {([["guide", "Where you are", "So trips start from your spot", "5s"], ["agents", "Your ride apps", "Uber, Ola, Rapido, Namma Yatri", "10s"], ["wallet", "Your UPI apps", "Google Pay, PhonePe, Paytm, BHIM", "10s"], ["ticket", "How you pay today", "Read from your apps, pre-filled", "5s"], ["shield", "Voice-pay safety", "A weekly limit you approve once", "10s"]] as [Art, string, string, string][]).map(([ic, t, d, sec], i) => (
              <li key={t} style={{ animationDelay: `${0.15 + i * 0.12}s` }}><span className="tl-node"><Art3D name={ic} size="sm" /></span><span className="tl-txt"><b>{t}</b><small>{d}</small></span><span className="tl-sec">{sec}</span></li>
            ))}
          </ol>
          <div className="foot">{primary("Let's set up", next, "or say “haan, shuru karo”")}</div>
        </div>
      )}

      {step === "hello" && (
        <div className="stagger onb-body center">
          <div className="onb-orb"><Orb state={listening ? "listening" : "speaking"} size={180} /></div>
          <span className="tag good" style={{ margin: "0 auto" }}><Icon name="check" size={12} /> Talk freely in your own language</span>
          <h1 style={{ textAlign: "center" }}>What should I<br /><span className="grad">call you?</span></h1>
          <p className="lead" style={{ textAlign: "center" }}>Hindi, Tamil, English, Hinglish… I'll pick it up from how you speak. No language settings.</p>
          <input className="field" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value.slice(0, 24) })} placeholder="Say it, or type your name" aria-label="Your name" />
          <div className="foot">{primary(s.name ? `Hi ${s.name}, continue` : "Continue", next, "or say “mera naam … hai”")}</div>
        </div>
      )}

      {step === "location" && (
        <div className="stagger onb-body">
          <div className="loc-art"><span className="pulse" /><span className="pulse two" /><Art3D name="guide" size="lg" /></div>
          <h1>Start from<br /><span className="grad">where you are</span></h1>
          <p className="lead">I'll suggest where you might be going and start trips from your spot. Change it any time.</p>
          {place && <div className="glass" style={{ padding: 12, display: "flex", gap: 10, alignItems: "center" }}><span className="dot a" /><b style={{ fontSize: 14 }}>{place}</b></div>}
          <div className="foot">
            {primary("Allow location", locate, "or say “haan”")}
            <button className="btn ghost" onClick={next}>Not now</button>
          </div>
        </div>
      )}

      {step === "consent" && (
        <div className="stagger onb-body">
          <h1>Find your apps<br /><span className="grad">on this phone?</span></h1>
          <p className="lead">I'll look for ride and UPI apps so I can work inside them for you.</p>
          <div className="consent glass">
            <div><Icon name="check" size={16} /> Which ride and UPI apps are installed</div>
            <div><Icon name="check" size={16} /> Wallet balance and saved payment, only for apps you link</div>
            <div className="no"><Icon name="x" size={16} /> Never your messages, contacts, passwords or UPI PIN</div>
          </div>
          <div className="foot">
            {primary("Allow & scan", next, "or say “haan, dhoondho”")}
            <button className="btn ghost" onClick={() => go("rides")}>I'll pick them myself</button>
          </div>
        </div>
      )}

      {step === "scan" && (
        <div className="onb-body center">
          <Orbit apps={SCAN_APPS} found={found} />
          <h1 style={{ textAlign: "center", marginTop: 6 }}>Looking for<br /><span className="grad">your apps…</span></h1>
          <p className="lead" style={{ textAlign: "center" }}>{found.length ? `Found ${found.length} · ${appName(found[found.length - 1])}` : "Only app names. Nothing else."}</p>
        </div>
      )}

      {step === "rides" && (
        <div className="stagger onb-body">
          <h1>Your <span className="grad">ride apps</span></h1>
          <p className="lead">Found on your phone. Linked apps get a Bolq helper that checks their fares for you, books in the one you pick, and brings the driver and OTP back here.</p>
          <Constellation items={APP_IDS.map((a) => ({ id: a, name: RIDE_APPS[a].name, on: linked.rideApps.includes(a), busy: linking.includes(a), sub: linking.includes(a) ? "Connecting…" : linked.rideApps.includes(a) ? (RIDE_APPS[a].wallet ? `${RIDE_APPS[a].wallet} ₹${DEMO_WALLET[a] ?? 0}` : "Linked") : "Tap to link" }))} onTap={(id) => toggleRide(id as AppId)} />
          <div className="foot">{primary(`Link ${linked.rideApps.length || "these"} apps`, next, "say “sab jod do” or an app name")}</div>
        </div>
      )}

      {step === "upi" && (
        <div className="stagger onb-body">
          <h1>Your <span className="grad">UPI apps</span></h1>
          <p className="lead">Payments always open in your own UPI app, with the exact amount filled in. You approve there; Bolq never sees your PIN.</p>
          <Constellation items={UPI_IDS.map((u) => ({ id: u, name: UPI_APPS[u].name, on: linked.upi.includes(u), main: linked.primaryUpi === u, sub: linked.upi.includes(u) ? (linked.primaryUpi === u ? "Main app" : "Linked") : "Tap to link" }))} onTap={(id) => toggleUpi(id as UpiApp)} />
          {linked.upi.length > 1 && <><div className="eyebrow" style={{ margin: "14px 0 8px" }}>Main UPI app</div><div className="seg">{linked.upi.map((u) => <button key={u} className={`pill sm ${linked.primaryUpi === u ? "on" : ""}`} onClick={() => setLinked({ ...linked, primaryUpi: u })}>{UPI_APPS[u].name}</button>)}</div></>}
          <div className="foot">{primary("Continue", next, "or say “Google Pay main rakho”")}</div>
        </div>
      )}

      {step === "payments" && (
        <div className="stagger onb-body">
          <h1>How you pay <span className="grad">today</span></h1>
          {reading ? (
            <div className="reading"><span className="spinner" /> Reading payment settings from your apps…</div>
          ) : (
            <>
              <p className="lead">I read these from your apps and pre-selected them. Tap to change.</p>
              <div className="glist">
                {linked.rideApps.map((a) => (
                  <div key={a} className="glist-row">
                    <AppTile app={a} size="sm" />
                    <span className="grow"><b>{RIDE_APPS[a].name}</b><small>In the app now: {FOUND_PAY[a].now}</small>
                      <span className="seg" style={{ marginTop: 8 }}>
                        {(RIDE_APPS[a].wallet ? (["wallet", "upi", "end"] as PerApp[]) : (["upi", "end"] as PerApp[])).map((k) => (
                          <button key={k} className={`pill sm ${(oneApp ? "upi" : perApp[a]) === k ? "on" : ""}`} onClick={() => { setOneApp(false); setPerApp({ ...perApp, [a]: k }); }}>
                            {k === "wallet" ? RIDE_APPS[a].wallet : k === "upi" ? UPI_APPS[linked.primaryUpi].name : "After ride · driver QR"}
                          </button>
                        ))}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              <button className="glist glist-toggle" onClick={() => setOneApp(!oneApp)} role="checkbox" aria-checked={oneApp}>
                <span className={`switch ${oneApp ? "on" : ""}`} />
                <span className="grow" style={{ fontSize: 13.5 }}><b>Use {UPI_APPS[linked.primaryUpi].name} for everything</b><small>Every ride and ticket, whichever app books it. No UPI app at all? Pay drivers in cash and Bolq keeps track.</small></span>
              </button>
              <div className="foot">{primary("Looks right", next, "or say “Rapido ke liye Google Pay”")}</div>
            </>
          )}
        </div>
      )}

      {step === "voicepay" && (
        <div className="stagger onb-body">
          <h1>Pay by voice, <span className="royal-text">safely</span></h1>
          <p className="lead">Your voice starts a payment. It's never the only lock on a big one.</p>
          <div className="glist tiers2">
            <div className="glist-row"><span className="ti"><OrbGlyph size={20} /></span><span className="grow"><b>Under ₹{VOICE_MAX}: just say “haan”</b><small>From a weekly limit you approve once, in your UPI app</small></span></div>
            <div className="glist-row"><span className="ti"><Icon name="finger" size={17} /></span><span className="grow"><b>₹{VOICE_MAX}–₹{BIOMETRIC_MAX}: voice + fingerprint</b><small>UPI biometric approval</small></span></div>
            <div className="glist-row"><span className="ti"><Icon name="lock" size={17} /></span><span className="grow"><b>Bigger or unusual: your UPI PIN</b><small>Typed in your UPI app's own PIN screen. Bolq never sees or stores it.</small></span></div>
          </div>
          <div className="eyebrow" style={{ margin: "4px 0 8px" }}>Weekly voice limit</div>
          <div className="seg" style={{ marginBottom: 10 }}>{[200, 300, 500, 800].map((v) => <button key={v} className={`pill ${limit === v ? "on" : ""}`} onClick={() => setLimit(v)}>₹{v}</button>)}</div>
          <div className="foot">
            {primary(`Approve ₹${limit} a week`, () => { setConsent(true); next(); }, `in ${UPI_APPS[linked.primaryUpi].name} · or say “haan”`)}
            <button className="btn ghost" onClick={() => { setConsent(false); go("done"); }}>Ask every time instead</button>
          </div>
        </div>
      )}

      {step === "approve" && (
        <div className="pin-full">
          <UpiPin amount={limit} payee="Bolq voice-pay limit (UPI mandate)" note={`Up to ₹${limit} a week, under ₹${VOICE_MAX} per ride · cancel any time`} app={linked.primaryUpi} onOk={() => go("done")} onCancel={() => go("voicepay")} />
        </div>
      )}

      {step === "done" && (
        <div className="stagger onb-body">
          <h1>{s.name ? `${s.name}, you're` : "You're"} <span className="grad">all set</span></h1>
          <p className="lead">This is how Bolq will act for you. Change anything later.</p>
          <PrefsCard settings={{ ...s, linked, perApp }} limit={limit} voicePay={consent} />
          <div className="foot"><SlideToStart label="Slide to start talking" onDone={finish} /></div>
        </div>
      )}
    </section>
  );
}

export function PrefsCard({ settings, limit, voicePay }: { settings: Settings; limit: number; voicePay: boolean }) {
  const l = settings.linked;
  const rows: [Art, string, JSX.Element][] = [
    ["agents", "Language", <>Any. Bolq picks it up as you speak</>],
    ["route", "Ride apps", <>{l.rideApps.length ? l.rideApps.map((a) => RIDE_APPS[a].name).join(", ") : "Compare all"}</>],
    ["wallet", "Main UPI", <>{UPI_APPS[l.primaryUpi].name}{l.upi.length > 1 ? ` + ${l.upi.length - 1} more` : ""}</>],
    ["ticket", "Payments", <>{l.rideApps.map((a) => `${RIDE_APPS[a].name.split(" ")[0]}: ${settings.perApp?.[a] === "wallet" ? "wallet" : settings.perApp?.[a] === "end" ? "after ride" : "UPI"}`).join(" · ") || "UPI now"}</>],
    ["shield", "Voice pay", <>{voicePay ? `On · ₹${limit}/week, under ₹${VOICE_MAX} by voice` : "Off · confirm every time"}</>],
  ];
  return (
    <div className="glass edge" style={{ padding: 6 }}>
      {rows.map(([icon, k, v]) => (
        <div key={k} className="set-row" style={{ minHeight: 54 }}>
          <Art3D name={icon} size="xs" />
          <span className="grow"><small className="muted" style={{ fontSize: 11.5, fontWeight: 700 }}>{k}</small><b style={{ display: "block", fontSize: 14 }}>{v}</b></span>
        </div>
      ))}
    </div>
  );
}

const SCAN_APPS = ["uber", "rapido", "gpay", "ola", "phonepe", "nammayatri", "paytm", "bhim", "amazonpay"];
const appName = (a: string) => (a in RIDE_APPS ? RIDE_APPS[a as AppId].name : UPI_APPS[a as UpiApp]?.name ?? a);

/** Installed apps orbiting the orb in 3D as the scan finds them. */
function Orbit({ apps, found }: { apps: string[]; found: string[] }) {
  const ring = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const el = ring.current;
      if (el) {
        const kids = el.children;
        const spin = (now - t0) / 5200;
        for (let i = 0; i < kids.length; i++) {
          const th = spin + (i / kids.length) * Math.PI * 2;
          const x = Math.cos(th) * 150, y = Math.sin(th) * 70, depth = (Math.sin(th) + 1) / 2;
          const k = kids[i] as HTMLElement;
          k.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(0.62 + depth * 0.5).toFixed(3)})`;
          k.style.zIndex = String(Math.round(depth * 10) + (depth > 0.5 ? 10 : 0));
          k.style.filter = `blur(${((1 - depth) * 1.2).toFixed(2)}px)`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="orbit">
      <span className="orbit-track" />
      <span className="orbit-core"><Orb state="listening" size={130} /></span>
      <div className="orbit-ring" ref={ring}>
        {apps.map((a) => <span key={a} className={`orbit-app ${found.includes(a) ? "in" : ""}`}><img src={`/brands/${a}.webp`} alt="" /></span>)}
      </div>
    </div>
  );
}

/** Apps around the orb; a beam of light connects each one you link. */
function Constellation({ items, onTap }: { items: { id: string; name: string; on: boolean; busy?: boolean; main?: boolean; sub: string }[]; onTap: (id: string) => void }) {
  const W = 340, H = 310, cx = W / 2, cy = H / 2;
  const pos = items.map((_, i) => {
    const th = -Math.PI / 2 + (i / items.length) * Math.PI * 2 + (items.length === 4 ? Math.PI / 4 : 0);
    return { x: cx + Math.cos(th) * 118, y: cy + Math.sin(th) * 104 };
  });
  return (
    <div className="constel" style={{ aspectRatio: `${W} / ${H}` }}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs><linearGradient id="beam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5be3ff" /><stop offset="0.5" stopColor="#9c5bff" /><stop offset="1" stopColor="#ff6fd8" /></linearGradient></defs>
        {items.map((it, i) => <line key={it.id} x1={cx} y1={cy} x2={pos[i].x} y2={pos[i].y} className={`beam ${it.on ? "on" : ""} ${it.busy ? "busy" : ""}`} />)}
      </svg>
      <span className="constel-core"><OrbGlyph size={70} live /></span>
      {items.map((it, i) => (
        <button key={it.id} className={`constel-app ${it.on ? "on" : ""} ${it.busy ? "busy" : ""}`} style={{ left: `${(pos[i].x / W) * 100}%`, top: `${(pos[i].y / H) * 100}%` }} onClick={() => onTap(it.id)} aria-pressed={it.on}>
          <span className="constel-icon"><img src={`/brands/${it.id}.webp`} alt="" />{it.on && <span className="ck"><Icon name="check" size={11} stroke={3.4} /></span>}{it.main && <span className="crown">Main</span>}</span>
          <b>{it.name}</b><small>{it.sub}</small>
        </button>
      ))}
    </div>
  );
}
