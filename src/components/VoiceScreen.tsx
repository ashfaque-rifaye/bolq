import { useEffect, useMemo, useRef, useState } from "react";
import { getCity } from "../../shared/data";
import type { Agent } from "../lib/agent";
import type { Settings } from "../lib/store";
import { AgentsSheet, HailSheet, PayMethodSheet } from "./HailSheets";
import { Art3D, BackButton, Icon } from "./Icon";
import { picks } from "../lib/history";
import type { GeoPoint } from "../../shared/trip";
import { JourneyMap, planSegments } from "./JourneyMap";
import { Orb } from "./Orb";
import { PaySheet } from "./PaySheet";
import { PlanSheet } from "./PlanSheet";

// Spoken examples for the rider's area (any place in India works; these are just ideas).
const NEAR: string[] = [
  "Kempegowda airport se Whitefield jaana hai",
  "Kal subah 8 baje Rajiv Chowk se Delhi airport cab book karo",
  "Egmore se Marina beach, sabse sasta",
  "எக்மோர்ல இருந்து விமான நிலையம் போகணும்",
  "MG Road to Google Ananta campus by metro",
];
export const EXAMPLES: Record<string, string[]> = {
  indore: [
    "Rajwada se Super Corridor jaana hai, hum teen log hain, wapas bhi aana hai, sabse sasta batao",
    "Rajwada se airport ke liye auto book karo",
    "Palasia se airport cab chahiye",
    "राजवाड़ा से टीसीएस जाना है",
  ],
  delhi: ["Connaught Place se Hauz Khas jaana hai", "Karol Bagh se AIIMS cab book karo", "करोल बाग से एम्स, सबसे जल्दी"],
  chennai: ["Egmore se Kilambakkam jaana hai", "Anna Nagar se Chennai Airport cab book karo", "அண்ணா நகர் இருந்து கிளாம்பாக்கம் போகணும்"],
};

const STATUS: Record<string, string> = { idle: "Tap the orb or mic to speak", listening: "Listening", thinking: "Thinking", speaking: "Speaking" };

export function VoiceScreen({ agent, settings, onClose, onBack, onCity, onLang }: { agent: Agent; settings: Settings; onClose: () => void; onBack: () => void; onCity: () => void; onLang: () => void }) {
  const [text, setText] = useState("");
  const [size, setSize] = useState(250);
  const started = useRef(false);
  const city = getCity(settings.cityId);
  const { busy, stage, reply, heard, interim, keyboard } = agent;
  const usual = useMemo(() => {
    let here: GeoPoint | undefined;
    try { here = JSON.parse(localStorage.getItem("bolq.here") ?? "null") ?? undefined; } catch { /* none */ }
    return picks(settings.homeCity ?? "bengaluru", settings.linked.rideApps, here).slice(0, 3);
  }, [settings.homeCity, settings.linked.rideApps]);
  void NEAR;

  useEffect(() => {
    const el = document.querySelector(".phone") as HTMLElement | null;
    const h = el?.clientHeight ?? window.innerHeight, w = el?.clientWidth ?? window.innerWidth;
    setSize(Math.round(Math.min(280, w * 0.7, h * 0.34)));
    if (!started.current) { started.current = true; agent.begin(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sheetOpen = ["plan", "pay", "agents", "hail", "paymethod"].includes(stage.k);
  const langLabel = settings.lang === "auto" ? "Auto" : { hinglish: "Hinglish", hi: "हिंदी", en: "English", ta: "தமிழ்", te: "తెలుగు" }[settings.lang];
  const live = interim.trim();
  const words = live ? live.split(/\s+/) : [];
  const solid = Math.max(0, words.length - 3);
  const mapGeo = useMemo(() => (stage.k === "plan" ? planSegments(stage.plan) : null), [stage.k === "plan" ? stage.plan.id : null]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    agent.submitText(text.trim());
    setText("");
  };
  const closeVoice = () => {
    if (["live", "settle", "done"].includes(stage.k)) return onClose();
    agent.cancel();
    onClose();
  };

  return (
    <section className="voice" aria-label="Voice assistant">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="topbar">
        <div className="row" style={{ gap: 8 }}>
          <BackButton onClick={onBack} />
          <button className="pill" onClick={onCity} aria-label="Change city"><Icon name="pin" size={16} /> {{ bengaluru: "Bengaluru", delhi: "Delhi", chennai: "Chennai" }[settings.homeCity ?? "bengaluru"]} <Icon name="down" size={14} /></button>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button className="pill" onClick={onLang} aria-label="Change language"><Icon name="globe" size={16} /> {langLabel}</button>
        </div>
      </div>

      <div className="voice-main">
        <div className={`orb-wrap ${busy}`} style={{ width: sheetOpen ? size * 0.5 : size, height: sheetOpen ? size * 0.5 : size, transition: "all .6s var(--ease)" }}>
          <span className="orb-ring" />
          <Orb state={busy === "idle" ? "idle" : busy} size={sheetOpen ? Math.round(size * 0.5) : size} onPress={agent.toggleMic} label={busy === "listening" ? "Stop listening" : "Tap to speak"} />
        </div>

        {!sheetOpen && (
          <>
            {!reply && !live && <div className="greet rise">Namaste{settings.name ? `, ${settings.name}` : ""} 👋</div>}
            <div className="say" aria-live="polite">
              {busy === "listening" && live ? (
                <><span className="you">{words.slice(0, solid).join(" ")} </span><span className="pending">{words.slice(solid).join(" ")}</span></>
              ) : busy === "listening" && !live ? (
                <span className="pending">Bolo, kahan jaana hai…</span>
              ) : reply ? (
                <span className="bot rise" key={reply.show}>{reply.show}{heard && <span className="bot-sub">“{heard}”</span>}</span>
              ) : (
                <span className="you">Kahan jaana hai? <span className="pending">Metro, bus, auto ya cab…</span></span>
              )}
            </div>
            <div className={`status ${busy}`}><span className="dot" />{STATUS[busy]}</div>

            {stage.k === "choose" && (
              <div className="choices stagger" role="group" aria-label="Choose a place">
                {stage.options.map((o, i) => (
                  <button key={o.id} className="choice" onClick={() => agent.choose(o)}>
                    <span className="num">{i + 1}</span>
                    <span className="grow">{o.name.en}{o.name.hi && <small>{o.name.hi}</small>}</span>
                    <Icon name="chevron" size={18} />
                  </button>
                ))}
              </div>
            )}

            {stage.k === "ask" && !heard && busy !== "listening" && (
              <div className="examples rise">
                <div className="eyebrow" style={{ marginBottom: 8 }}>Your usual trips · from your ride apps</div>
                <div className="foryou">
                  {usual.map((p) => (
                    <button key={p.trip.to.name + p.trip.app} className="foryou-i" onClick={() => agent.tryPhrase(`${p.trip.to.name} ${p.trip.kind === "metro" ? "metro se" : p.trip.kind === "cab" ? "cab se" : p.trip.kind === "auto" ? "auto se" : "bike se"} jaana hai`)}>
                      {p.trip.app === "metro" ? <Art3D name="metro" size="xs" /> : <img src={`/brands/${p.trip.app}.webp`} alt="" />}
                      <span className="grow"><b>{p.trip.to.name}</b><small>{p.why}</small></span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {keyboard && (
              <form className="typebox rise" onSubmit={submit}>
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Rajwada se airport auto book karo" aria-label="Type your request" />
                <button className="iconbtn" style={{ background: "var(--inv)", color: "var(--inv-ink)" }} type="submit" aria-label="Send"><Icon name="chevron" /></button>
              </form>
            )}
          </>
        )}
      </div>

      <div className="dock">
        <button className="side-btn" onClick={() => agent.setKeyboard(!keyboard)} aria-label={keyboard ? "Hide keyboard" : "Type instead"}><Icon name="keyboard" size={20} /></button>
        <button className={`mic ${busy === "listening" ? "listening" : ""}`} onClick={agent.toggleMic} aria-label={busy === "listening" ? "Stop listening" : "Speak"}><Icon name="mic" size={30} stroke={2.2} /></button>
        <button className="side-btn" onClick={closeVoice} aria-label="Close voice"><Icon name="x" size={20} /></button>
      </div>

      {sheetOpen && <div className="sheet-scrim" />}
      {stage.k === "plan" && <PlanSheet agent={agent} stage={stage} />}
      {stage.k === "agents" && <AgentsSheet req={stage.req} settings={settings} />}
      {stage.k === "hail" && <HailSheet agent={agent} stage={stage} />}
      {stage.k === "paymethod" && <PayMethodSheet agent={agent} stage={stage} settings={settings} />}
      {stage.k === "pay" && <PaySheet agent={agent} stage={stage} pinHash={settings.pinHash} upi={settings.linked.primaryUpi} />}

      {agent.mapOpen && mapGeo && stage.k === "plan" && (
        <div className="map-full">
          <div className="topbar" style={{ padding: "max(14px, env(safe-area-inset-top)) 18px 0" }}>
            <button className="iconbtn" onClick={() => agent.setMapOpen(false)} aria-label="Close map"><Icon name="back" /></button>
            <b>{stage.plan.from.en} → {stage.plan.to.en}</b>
            <span style={{ width: 46 }} />
          </div>
          <div style={{ flex: 1 }}><JourneyMap city={city} segments={mapGeo.segments} markers={mapGeo.markers} iso /></div>
        </div>
      )}
    </section>
  );
}
