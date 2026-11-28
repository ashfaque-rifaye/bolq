// Splash (every launch) and the opening story: words in every Indian language keep popping up
// around the orb, then a short animated journey shows how one sentence becomes a booked,
// paid, guided trip. Ends on a slide-to-start control instead of a plain button.
import { useEffect, useRef, useState } from "react";
import { LAYER, useBack } from "../lib/back";
import { AppTile, Art3D, Icon, UpiTile } from "./Icon";
import { LogoGlyph, LogoMark, Wordmark } from "./Logo";
import { Orb } from "./Orb";
import { OrbGlyph } from "./OrbGlyph";

export function Splash({ onDone }: { onDone: () => void }) {
  const [out, setOut] = useState(false);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const a = setTimeout(() => setOut(true), 2300);
    const b = setTimeout(() => done.current(), 2800);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  return (
    <div className={`splash ${out ? "out" : ""}`} onClick={() => { setOut(true); setTimeout(() => done.current(), 350); }} role="presentation">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="splash-glow" />
      <LogoGlyph size={176} animated />
      <div className="splash-word"><Wordmark size={56} /></div>
      <div className="splash-tag">bolo, aur chalo</div>
    </div>
  );
}

// English and Indic phrases alternate so the screen keeps switching scripts.
const WORDS: [string, string][] = [
  ["Take me home", "en"], ["एयरपोर्ट चलो", "hi"], ["Book an auto", "en"], ["மெட்ரோ எங்கே?", "ta"], ["Cab to Whitefield", "en"],
  ["स्टेशनला जायचे आहे", "mr"], ["Sabse sasta kaunsa?", "hinglish"], ["మెట్రో ఎక్కడ?", "te"], ["Next train?", "en"], ["ಮೆಜೆಸ್ಟಿಕ್‌ಗೆ ಹೋಗಬೇಕು", "kn"],
  ["Office jaana hai", "hinglish"], ["স্টেশনে যাব", "bn"], ["Pay the driver", "en"], ["ഓട്ടോ വിളിക്കൂ", "ml"], ["ઘરે જવું છે", "gu"],
  ["Kal subah 8 baje cab", "hinglish"], ["ਸਟੇਸ਼ਨ ਜਾਣਾ ਹੈ", "pa"], ["How long will it take?", "en"], ["ऑटो बुलाओ", "hi"], ["ஆட்டோ புக் பண்ணு", "ta"],
  ["Airport by metro", "en"], ["Haan, pay karo", "hinglish"], ["ହସ୍ପିଟାଲ ଯିବି", "or"], ["Where do I get down?", "en"],
];

// Six fixed slots around the orb; each slot shows one phrase at a time, so nothing ever overlaps.
const SLOTS: React.CSSProperties[] = [
  { left: "50%", top: "1%", transform: "translateX(-50%)" },
  { left: "3%", top: "13%" },
  { right: "3%", top: "22%" },
  { left: "3%", top: "70%" },
  { right: "3%", top: "79%" },
  { left: "50%", top: "90%", transform: "translateX(-50%)" },
];
function Words() {
  const [tick, setTick] = useState(0);
  const [shown, setShown] = useState<(string | null)[]>(SLOTS.map(() => null));
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 440);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    setShown((cur) => cur.map((w, i) => (i === tick % SLOTS.length ? `${tick}|${WORDS[tick % WORDS.length][0]}` : w)));
  }, [tick]);
  return (
    <div className="words" aria-hidden="true">
      {shown.map((w, i) => (
        <span key={i} className="word-slot" style={SLOTS[i]}>
          {w && <span key={w} className="word">{w.split("|")[1]}</span>}
        </span>
      ))}
    </div>
  );
}

const SCENES = ["say", "understand", "agents", "map", "pay", "guide"] as const;
type Scene = (typeof SCENES)[number];
const SCENE_MS: Record<Scene, number> = { say: 4200, understand: 3400, agents: 3800, map: 4400, pay: 3600, guide: 4000 };
const CAPTION: Record<Scene, [string, string]> = {
  say: ["Just say it", "Any language. Mixed is fine."],
  understand: ["Bolq understands", "Where from, where to, when, how."],
  agents: ["Agents check every app", "Uber, Ola, Rapido, Namma Yatri, in parallel."],
  map: ["Every way to go", "Metro, train, auto, cab: time and cost upfront."],
  pay: ["Pay by voice, safely", "“Haan” for small fares. PIN for big ones."],
  guide: ["Guided to the door", "Which train, which stop, where to walk."],
};

export function Intro({ onDone, themeBtn }: { onDone: () => void; themeBtn?: React.ReactNode }) {
  const [phase, setPhase] = useState<"words" | "story" | "ready">("words");
  const [si, setSi] = useState(0);
  const [paused, setPaused] = useState(false);
  useBack(() => (phase === "story" && si > 0 ? setSi(si - 1) : setPhase("words")), phase !== "words", LAYER.intro);
  useEffect(() => {
    if (phase !== "words") return;
    const t = setTimeout(() => setPhase("story"), 7500);
    return () => clearTimeout(t);
  }, [phase]);
  useEffect(() => {
    if (phase !== "story" || paused) return;
    const t = setTimeout(() => (si < SCENES.length - 1 ? setSi(si + 1) : setPhase("ready")), SCENE_MS[SCENES[si]]);
    return () => clearTimeout(t);
  }, [phase, si, paused]);
  const scene = SCENES[si];
  return (
    <section className="intro2" aria-label="Welcome to Bolq">
      <div className="aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="topbar intro-bar">
        <LogoMark size={36} />
        {phase === "story" && <div className="story-bars">{SCENES.map((s, k) => <i key={s} className={k < si ? "done" : k === si ? (paused ? "cur paused" : "cur") : ""} style={{ ["--d" as string]: `${SCENE_MS[s]}ms` }} />)}</div>}
        <span className="row" style={{ gap: 8 }}>{themeBtn}<button className="pill sm" onClick={onDone}>Skip</button></span>
      </div>

      {phase === "words" && (
        <div className="intro-hero">
          <div className="intro-stage">
            <Words />
            <div className="intro-orb"><Orb state="listening" size={170} /></div>
          </div>
          <div className="intro-copy rise">
            <h1>Talk freely.<br /><span className="grad">In your own language.</span></h1>
            <p>One voice for every way to travel in India.</p>
          </div>
        </div>
      )}

      {phase === "story" && (
        <div className="story" onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)} onPointerLeave={() => setPaused(false)}>
          <div className="story-stage" key={scene}>
            {scene === "say" && <SceneSay />}
            {scene === "understand" && <SceneUnderstand />}
            {scene === "agents" && <SceneAgents />}
            {scene === "map" && <SceneMap />}
            {scene === "pay" && <ScenePay />}
            {scene === "guide" && <SceneGuide />}
          </div>
          <div className="story-copy" key={`c-${scene}`}>
            <div className="eyebrow">{si + 1} / {SCENES.length}</div>
            <h2>{CAPTION[scene][0]}</h2>
            <p>{CAPTION[scene][1]}</p>
          </div>
          <div className="story-nav">
            <button onClick={() => setSi(Math.max(0, si - 1))} aria-label="Previous"><Icon name="back" /></button>
            <span className="muted">Hold to pause</span>
            <button onClick={() => (si < SCENES.length - 1 ? setSi(si + 1) : setPhase("ready"))} aria-label="Next"><Icon name="chevron" /></button>
          </div>
        </div>
      )}

      {phase === "ready" && (
        <div className="intro-ready rise">
          <div className="intro-orb small"><Orb state="idle" size={170} /></div>
          <h1>That's the whole trip,<br /><span className="grad">from one sentence.</span></h1>
          <p>Next: a 40-second setup, mostly by voice. You'll see exactly what Bolq asks for before anything is connected.</p>
          <div className="replay"><button className="pill sm" onClick={() => { setSi(0); setPhase("story"); }}><Icon name="refresh" size={13} /> Watch again</button></div>
        </div>
      )}

      <div className="intro-foot2">
        {phase === "ready" ? <SlideToStart label="Slide to say hello" onDone={onDone} /> : (
          <button className="ghost-next" onClick={() => (phase === "words" ? setPhase("story") : si < SCENES.length - 1 ? setSi(si + 1) : setPhase("ready"))}>
            <OrbGlyph size={22} /> {phase === "words" ? "See how it works" : "Next"} <Icon name="chevron" size={16} />
          </button>
        )}
      </div>
    </section>
  );
}

/** Slide-to-start: drag the orb to the end (or tap it). */
export function SlideToStart({ label, onDone }: { label: string; onDone: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [x, setX] = useState(0);
  const [drag, setDrag] = useState(false);
  const [done, setDone] = useState(false);
  const max = () => (track.current ? track.current.clientWidth - 64 : 260);
  const finish = () => { setDone(true); setX(max()); setTimeout(onDone, 380); };
  return (
    <div className={`slide2start ${done ? "done" : ""}`} ref={track}>
      <span className="s2s-label" style={{ opacity: 1 - x / max() }}>{label} <Icon name="chevron" size={14} /><Icon name="chevron" size={14} /></span>
      <button
        className="s2s-thumb" style={{ transform: `translateX(${x}px)`, transition: drag ? "none" : "transform .4s var(--spring)" }}
        onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); setDrag(true); }}
        onPointerMove={(e) => { if (!drag || !track.current) return; const r = track.current.getBoundingClientRect(); setX(Math.max(0, Math.min(max(), e.clientX - r.left - 32))); }}
        onPointerUp={() => { setDrag(false); if (x > max() * 0.7) finish(); else if (x < 6) finish(); else setX(0); }}
        aria-label={label}
      ><OrbGlyph size={44} live /></button>
    </div>
  );
}

function Typed({ text, ms = 45 }: { text: string; ms?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN((v) => (v >= text.length ? v : v + 1)), ms); return () => clearInterval(t); }, [text, ms]);
  return <>{text.slice(0, n)}<span className="caret" /></>;
}

function SceneSay() {
  return (
    <div className="sc sc-say">
      <Orb state="listening" size={170} />
      <div className="said"><Typed text="“Bengaluru airport se Google campus jaana hai, sabse sasta.”" /></div>
      <div className="wave">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 8) * 0.08}s` }} />)}</div>
    </div>
  );
}

function SceneUnderstand() {
  // The sentence itself, with what Bolq understood marked on the words (no form fields).
  const parts: [string, string?, string?][] = [["“Bengaluru "], ["airport", "From", "#5be3ff"], [" se "], ["Google campus", "To", "#ff6fd8"], [" jaana hai, "], ["sabse sasta", "Cheapest", "#ffd27a"], [".”"]];
  return (
    <div className="sc sc-und2">
      <p className="und-line">
        {parts.map(([t, tag, c], i) => tag ? (
          <span key={i} className="und-hit" style={{ ["--c" as string]: c, animationDelay: `${0.3 + i * 0.22}s` }}><span className="und-tag">{tag}</span>{t}</span>
        ) : <span key={i}>{t}</span>)}
      </p>
      <div className="und-meta">
        <span style={{ animationDelay: "1.5s" }}><OrbGlyph size={16} /> Hinglish, detected</span>
        <span style={{ animationDelay: "1.75s" }}><Icon name="clock" size={13} /> Leaving now</span>
        <span style={{ animationDelay: "2s" }}><Icon name="users" size={13} /> Just you</span>
      </div>
    </div>
  );
}

/** A looping clip made for this scene (light and dark versions); the drawn scene shows if it can't play. */
function SceneVideo({ name }: { name: string }) {
  const [ok, setOk] = useState(true);
  const dark = typeof document !== "undefined" && document.documentElement.dataset.theme !== "light";
  if (!ok) return null;
  return <video className="sc-video" src={`/media/${name}-${dark ? "dark" : "light"}.mp4`} autoPlay muted loop playsInline onError={() => setOk(false)} aria-hidden="true" />;
}

function SceneAgents() {
  const offers = [["uber", "Uber Go", "₹1,140"], ["ola", "Ola Mini", "₹1,062"], ["rapido", "Rapido Cab", "₹986"], ["nammayatri", "Namma Yatri", "₹948"]] as const;
  return (
    <div className="sc sc-agents2">
      <SceneVideo name="agents" />
      <div className="ag2-list">
        {offers.map(([a, label, price], i) => (
          <div key={a} className={`ag2 ${a === "nammayatri" ? "best" : ""}`} style={{ animationDelay: `${0.3 + i * 0.25}s` }}>
            <AppTile app={a} size="sm" />
            <span className="grow"><b>{label}</b><small>checking…</small></span>
            <b className="ag2-price" style={{ animationDelay: `${1 + i * 0.25}s` }}>{price}</b>
            {a === "nammayatri" && <span className="tag royal crown"><Icon name="crown" size={11} /> Best</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function SceneMap() {
  return (
    <div className="sc sc-map2">
      <SceneVideo name="map" />
      <div className="map2-pins"><span className="map2-pin a">Kempegowda Airport</span><span className="map2-pin b">Google campus</span></div>
      <div className="routes">
        <div className="r on" style={{ animationDelay: ".4s" }}><Art3D name="train" size="xs" /><Icon name="chevron" size={11} /><Art3D name="metro" size="xs" /><Icon name="chevron" size={11} /><Art3D name="walk" size="xs" /><span className="grow"><b>Airport train + Metro</b><small>1 h 35 min</small></span><b>₹197</b></div>
        <div className="r" style={{ animationDelay: ".7s" }}><Art3D name="cab" size="xs" /><span className="grow"><b>Cab</b><small>1 h 10 min</small></span><b>₹948</b></div>
      </div>
    </div>
  );
}

function ScenePay() {
  return (
    <div className="sc sc-pay">
      <div className="bubble you">Haan, pay karo</div>
      <div className="upi-receipt">
        <div className="ur-top"><UpiTile app="gpay" size="sm" /><span><b>₹197 paid</b><small>to Namma Metro + SWR · via Google Pay</small></span></div>
        <div className="ur-check"><Icon name="check" size={34} stroke={3} /></div>
        <div className="ur-rows"><span>UPI Ref</span><b>4387 2219 0561</b><span>Approved by</span><b>Voice + fingerprint</b></div>
      </div>
    </div>
  );
}

function SceneGuide() {
  const steps: [string, string, string][] = [["train", "Airport train to KR Puram", "42 min · ticket in your QR"], ["metro", "Purple Line to Mahadevapura", "towards Whitefield · 3 stops"], ["walk", "Walk 6 min to Google campus", "Exit gate 2"]];
  return (
    <div className="sc sc-guide">
      {steps.map(([ic, t, d], i) => (
        <div key={t} className="gstep" style={{ animationDelay: `${0.2 + i * 0.45}s` }}><Art3D name={ic as "auto"} size="sm" /><span><b>{t}</b><small>{d}</small></span></div>
      ))}
      <div className="arrived" style={{ animationDelay: "1.8s" }}><Icon name="check" size={16} /> Arrived · 11:42</div>
    </div>
  );
}
