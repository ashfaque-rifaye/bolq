import { useCallback, useEffect, useRef, useState } from "react";
import { CITIES } from "../shared/data";
import { say } from "../shared/i18n";
import type { LangCode, Ticket, Wallet } from "../shared/types";
import { Home, Trips } from "./components/Home";
import { Icon } from "./components/Icon";
import { Insights } from "./components/Insights";
import { Intro, Splash } from "./components/Intro";
import { TripScreen, type TripAskIn, type TripTicket } from "./components/TripScreen";
import { geo, useHere } from "./lib/geo";
import { OrbGlyph } from "./components/OrbGlyph";
import { LiveRideView } from "./components/LiveRide";
import { Onboarding } from "./components/Onboarding";
import { RideScreen } from "./components/RideScreen";
import { SettingsScreen } from "./components/SettingsScreen";
import { CoverScreen, Side, type Device } from "./components/Side";
import { TicketView } from "./components/TicketView";
import { VoiceScreen } from "./components/VoiceScreen";
import { useAgent, type LiveRide } from "./lib/agent";
import { api } from "./lib/api";
import { LAYER, useBack } from "./lib/back";
import { useRide } from "./lib/ride";
import { bookings, makeDriver, spokenOtp } from "./lib/bookings";
import { APP_NAME } from "./lib/history";
import { isSpeaking, setCloudTts, setEngine, speak } from "./lib/speech";
import { VoicePill } from "./components/VoicePill";
import { track } from "./lib/track";
import { loadRides, loadSettings, loadTickets, loadWallet, resetAll, saveRides, saveSettings, saveTickets, saveWallet, type Settings } from "./lib/store";

type Tab = "home" | "trips" | "ride" | "insights" | "settings";
const LANG_CYCLE: (LangCode | "auto")[] = ["auto", "hinglish", "hi", "en", "ta", "te"];
const LANG_LABEL: Record<string, string> = { auto: "Auto", hinglish: "Hinglish", hi: "हिंदी", en: "English", ta: "தமிழ்", te: "తెలుగు" };

export default function App() {
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [wallet, setWalletState] = useState<Wallet>(loadWallet);
  const [tickets, setTickets] = useState<Ticket[]>(loadTickets);
  const [rides, setRides] = useState<LiveRide[]>(loadRides);
  const [tab, setTab] = useState<Tab>("home");
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const [viewTicket, setViewTicket] = useState<Ticket | null>(null);
  const [toast, setToast] = useState("");
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [ai, setAi] = useState("key not set");
  const [voice, setVoice] = useState("browser");
  const [tts, setTts] = useState("browser");
  const [stt, setStt] = useState("browser");
  const [onbAt, setOnbAt] = useState<number | null>(null);
  const [splash, setSplash] = useState(true);
  const [device, setDeviceState] = useState<Device>(() => { try { return (localStorage.getItem("bolq.device") as Device) || "iphone"; } catch { return "iphone"; } });
  // On a laptop the phone is drawn at its real size and scaled down as a whole when the window is short,
  // so it is never cropped at 100% browser zoom (and the layout inside stays exactly the phone's).
  const [ps, setPs] = useState(1);
  useEffect(() => {
    const fit = () => {
      if (window.innerWidth < 900) return setPs(1);
      const H = device === "fold" || device === "duo" ? 820 : device === "flip" ? 900 : 874, W = device === "fold" || device === "duo" ? 780 : 420;
      const room = device === "fold" || device === "duo" ? window.innerWidth - 420 : window.innerWidth - 440;
      setPs(Math.max(0.55, Math.min(1, (window.innerHeight - 40) / H, room / W)));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [device]);
  const setDevice = (d: Device) => { setDeviceState(d); try { localStorage.setItem("bolq.device", d); } catch { /* ignore */ } };
  const [clock, setClock] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setClock(new Date()), 20000); return () => clearInterval(id); }, []);
  const [trip, setTrip] = useState<TripAskIn | null>(null);
  const [tripTickets, setTripTickets] = useState<TripTicket[]>(() => { try { return JSON.parse(localStorage.getItem("bolq.tripTickets") ?? "[]"); } catch { return []; } });
  const tripVoiceRef = useRef<((t: string) => boolean) | null>(null);
  const [introOpen, setIntroOpen] = useState(!settings.onboarded && !settings.introSeen);
  // Opening greeting (first launch): plays once, right after the splash. Browsers block sound
  // before the first touch, so if it's blocked it plays on the first tap instead.
  const greeted = useRef(false);
  useEffect(() => {
    if (splash || !introOpen || greeted.current) return;
    greeted.current = true;
    const a = new Audio("/audio/welcome.mp3");
    a.volume = 0.95;
    const onTap = () => { a.play().catch(() => undefined); window.removeEventListener("pointerdown", onTap); };
    a.play().catch(() => window.addEventListener("pointerdown", onTap, { once: true }));
    return () => window.removeEventListener("pointerdown", onTap);
  }, [splash, introOpen]);
  const [sysDark, setSysDark] = useState(() => typeof matchMedia === "undefined" || matchMedia("(prefers-color-scheme: dark)").matches);

  const setSettings = useCallback((s: Settings) => { setSettingsState(s); saveSettings(s); }, []);
  const setWallet = useCallback((w: Wallet) => { setWalletState(w); saveWallet(w); }, []);
  const addTicket = useCallback((t: Ticket) => setTickets((all) => { const next = [t, ...all.filter((x) => x.orderId !== t.orderId)]; saveTickets(next); return next; }), []);
  const addRide = useCallback((r: LiveRide) => setRides((all) => { const next = [r, ...all.filter((x) => x.id !== r.id)]; saveRides(next); return next; }), []);

  const langGetter = useRef<() => LangCode>(() => "hinglish");
  const ride = useRide({ demoSpeed: settings.demoSpeed, rate: settings.rate, lang: () => langGetter.current() });
  const { here, status: locating, locate } = useHere(settings.homeCity ?? "bengaluru", Boolean(settings.onboarded));
  const hereRef = useRef(here);
  hereRef.current = here;
  const geoTrip = async (text: string) => {
    const u = await geo.understand(text, hereRef.current);
    if (!u.ask || (!u.to && !u.from)) return false;
    if (u.check) { const p = u.to ?? u.from!; return `${p.name}${p.sub ? `, ${p.sub.split(",").slice(-1)[0].trim()}` : ""}`; }
    setVoiceOpen(false);
    setTrip({ from: u.from ?? hereRef.current, to: u.to, mode: u.ask.mode, when: u.ask.when, pax: u.ask.pax, pref: u.ask.pref, book: u.ask.book, isReturn: u.ask.isReturn, text });
    return true;
  };
  const agent = useAgent({ settings, setSettings, wallet, setWallet, addTicket, addRide, aiEnabled: ai === "enabled", rideAnswer: ride.answer, tripVoice: (t) => tripVoiceRef.current?.(t) ?? false, tripOpen: () => tripVoiceRef.current !== null, geoTrip });
  langGetter.current = agent.lang;

  const flash = (m: string, ms = 1800) => { setToast(m); setTimeout(() => setToast(""), ms); };

  // Ride watcher: scheduled rides are booked 15 min before pickup; when the driver is about to
  // reach you (e.g. as your flight lands) Bolq tells you who's coming and the OTP.
  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      for (const b of bookings.upcoming()) {
        const t = new Date(b.pickupAt).getTime();
        const at = new Date(b.pickupAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
        if (b.status === "scheduled" && now >= t - 15 * 60_000) {
          const d = makeDriver(b.kind, settings.homeCity);
          bookings.update(b.id, { status: "booked", driver: d, bookedAt: new Date().toISOString(), told: ["booked"] });
          flash(`${APP_NAME[b.app]} booked for ${at} · ${d.name} · ${d.plate} · OTP ${d.otp}`, 6000);
          speak(`Your ${APP_NAME[b.app]} for ${at} is booked. ${d.name}, ${d.vehicle}, ${d.plate}. I'll remind you of the OTP when they arrive.`, "en-IN");
        } else if (b.status === "booked" && b.driver && now >= t - 2 * 60_000) {
          bookings.update(b.id, { status: "arriving", told: ["booked", "arriving"] });
          flash(`${b.driver.name} is arriving · ${b.driver.plate} · OTP ${b.driver.otp}`, 8000);
          speak(`${b.driver.name} is arriving at ${b.from.name} in ${APP_NAME[b.app]} ${b.driver.plate}. Your OTP is ${spokenOtp(b.driver.otp)}.`, "en-IN");
        } else if (b.status === "arriving" && now > t + 60 * 60_000) bookings.update(b.id, { status: "done" });
      }
    };
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.homeCity]);

  // Light / dark: follows the phone unless the rider picks one.
  useEffect(() => {
    if (typeof matchMedia === "undefined") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => setSysDark(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const theme = settings.theme === "system" ? (sysDark ? "dark" : "light") : settings.theme;
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#05050a" : "#f7f5fc");
  }, [theme]);
  const themeBtn = (
    <button className="iconbtn theme-btn" onClick={() => toggleTheme()} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} title={theme === "dark" ? "Light mode" : "Dark mode"}>
      <Icon name={theme === "dark" ? "sun" : "moon"} size={19} />
    </button>
  );
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setSettings({ ...settings, theme: next });
    flash(next === "dark" ? "Dark mode" : "Light mode");
  };

  useEffect(() => {
    api.config().then((c) => { setAi(c.ai); setVoice((c as { voice?: string }).voice ?? "browser"); setTts((c as { tts?: string }).tts ?? "browser"); setStt((c as { stt?: string }).stt ?? "browser"); }).catch(() => {});
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // Server voice (Chirp 3 / Sarvam) unless the rider forces the browser's built-in speech.
  useEffect(() => {
    const server = settings.voiceEngine !== "browser";
    setEngine(server && stt !== "browser" ? "sarvam" : "browser");
    setCloudTts(server && tts !== "browser");
  }, [settings.voiceEngine, stt, tts]);

  useEffect(() => { track("visit"); }, []);

  // Voice on + a trip open: when Bolq is idle, listen again (no speech = no request, so this costs nothing).
  const agentRef = useRef(agent);
  agentRef.current = agent;
  useEffect(() => {
    if (!trip || !settings.handsFree || voiceOpen) return;
    let quiet = 0;
    const id = setInterval(() => {
      const a = agentRef.current;
      if (a.busy !== "idle" || isSpeaking()) { quiet = 0; return; }
      if (++quiet >= 2) { quiet = 0; a.startListening(); }
    }, 700);
    return () => clearInterval(id);
  }, [trip, settings.handsFree, voiceOpen]);

  // Live ride view opens itself when a ride is booked.
  const k = agent.stage.k;
  useEffect(() => {
    if (k === "live" || k === "settle") setLiveOpen(true);
    if (k === "ask") setLiveOpen(false);
    // Any step that needs the rider (offers, payment, approvals) brings the voice layer back.
    if (["agents", "hail", "paymethod", "pay", "plan", "choose"].includes(k)) setVoiceOpen(true);
  }, [k]);

  // Confirm tickets saved while offline.
  useEffect(() => {
    if (!online) return;
    tickets.filter((t) => t.provisional).forEach(async (t) => {
      try {
        const p = t.plan;
        const sel = await api.select({ cityId: p.cityId, fromId: p.fromId, toId: p.toId, pax: p.pax, isReturn: p.isReturn, pref: p.pref });
        const c = await api.confirm(sel.message.order.quote_id, t.method);
        const o = c.message.order;
        setTickets((all) => { const next = all.map((x) => (x.orderId === t.orderId ? { ...x, orderId: o.id, qrPayload: o.ticket.qrPayload, signature: o.ticket.signature, provisional: false } : x)); saveTickets(next); return next; });
        flash("Offline ticket confirmed");
      } catch { /* later */ }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const openVoice = () => { setViewTicket(null); setVoiceOpen(true); };
  const ask = (phrase: string) => { openVoice(); setTimeout(() => agent.tryPhrase(phrase), 420); };
  const cycleCity = () => {
    const i = CITIES.findIndex((c) => c.id === settings.cityId);
    const next = CITIES[(i + 1) % CITIES.length];
    setSettings({ ...settings, cityId: next.id });
    flash(`City: ${next.name.en}`);
  };
  const HOMES = ["bengaluru", "delhi", "chennai"] as const;
  const cycleHome = () => {
    const next = HOMES[(HOMES.indexOf(settings.homeCity ?? "bengaluru") + 1) % HOMES.length];
    try { localStorage.removeItem("bolq.here"); } catch { /* ignore */ }
    setSettings({ ...settings, homeCity: next });
    flash(`Showing ${next[0].toUpperCase()}${next.slice(1)} · any place in India works`);
  };
  const cycleLang = () => {
    const i = LANG_CYCLE.indexOf(settings.lang);
    const next = LANG_CYCLE[(i + 1) % LANG_CYCLE.length];
    setSettings({ ...settings, lang: next });
    flash(`Language: ${LANG_LABEL[next]}`);
  };
  const startRide = (t: Ticket) => { ride.start(t); agent.cancel(); setVoiceOpen(false); setViewTicket(null); setTab("ride"); };

  const voiceTicket = voiceOpen && agent.stage.k === "ticket" ? agent.stage.ticket : null;
  const shownTicket = voiceTicket ?? viewTicket;
  const showLive = liveOpen && (k === "live" || k === "settle" || k === "done");
  const closeTicket = () => { if (voiceTicket) { agent.cancel(); setVoiceOpen(false); setTab("home"); } setViewTicket(null); };
  const closeLive = () => { setLiveOpen(false); if (agent.stage.k === "done") agent.cancel(); };
  const voiceBack = () => {
    if (agent.mapOpen) return agent.setMapOpen(false);
    if (["live", "settle", "done"].includes(agent.stage.k)) return setVoiceOpen(false);
    if (agent.stage.k !== "ask") return agent.cancel();
    setVoiceOpen(false);
  };
  const toHome = () => setTab("home");
  useBack(toHome, tab !== "home", LAYER.tab);
  useBack(voiceBack, voiceOpen, LAYER.voice);
  useBack(closeLive, showLive, LAYER.live);
  useBack(closeTicket, Boolean(shownTicket), LAYER.ticket);

  return (
    <div className={`stage dev-${device}`}>
      <Side device={device} setDevice={setDevice} />
      {device === "flip" && <CoverScreen onOpen={openVoice} status={trip ? "Trip open on the main screen" : "Tap the orb and speak"} />}
      <main className={`phone ${device} ${settings.highContrast ? "hc" : ""}`} style={{ ["--fs" as string]: settings.largeText ? 1.15 : 1, zoom: ps }}>
        <div className="island" aria-hidden="true" />
        <div className="crease" aria-hidden="true" />
        <div className="sbar" aria-hidden="true"><span>{clock.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</span><span className="r"><Icon name="chart" size={14} stroke={2.6} /><span className="batt" /></span></div>
        {device === "duo" && (introOpen || voiceOpen || !settings.onboarded || onbAt !== null) && (
          <div className="duo-right" aria-hidden="true"><div className="aurora"><i /><i /><i /></div><OrbGlyph size={120} live /><h3>Second screen</h3><p>On dual-screen phones Bolq keeps the conversation on one side and the map, plan or ticket on the other.</p></div>
        )}
        {!online && <div className="offline" role="status"><Icon name="wifiOff" size={16} /> Offline. Planning works; bookings confirm when you're back.</div>}

        {tab === "home" && (
          <Home
            settings={settings} wallet={wallet} tickets={tickets} rides={rides} agent={agent} riding={Boolean(ride.ride && !ride.ride.done)}
            onVoice={openVoice} onTicket={setViewTicket} onRide={() => setTab("ride")} onLive={() => setLiveOpen(true)}
            onSettings={() => setTab("settings")} onPrefs={() => setTab("settings")} onCity={cycleHome} theme={theme} onTheme={toggleTheme}
            here={here} locating={locating} onLocate={locate} onTrip={(a) => setTrip(a)}
          />
        )}
        {tab === "trips" && <Trips tickets={tickets} tripTickets={tripTickets} rides={rides} onOpen={setViewTicket} onOpenTrip={() => undefined} onVoice={openVoice} onBack={toHome} />}
        {tab === "ride" && <RideScreen ride={ride} agent={agent} lang={agent.lang()} onBook={openVoice} onBack={toHome} />}
        {tab === "insights" && <Insights settings={settings} onCity={cycleCity} onBack={toHome} />}
        {tab === "settings" && (
          <SettingsScreen
            settings={settings} set={setSettings} wallet={wallet} setWallet={setWallet} ai={ai} voice={voice}
            onEditLinks={() => setOnbAt(1)} onSetupPay={() => setOnbAt(4)} onBack={toHome}
            onIntro={() => setIntroOpen(true)}
            onReset={() => { resetAll(); location.reload(); }}
          />
        )}

        <nav className="tabbar" aria-label="Main">
          <button className={tab === "home" ? "on" : ""} onClick={() => setTab("home")} aria-label="Home"><Icon name="home" /></button>
          <button className={tab === "trips" ? "on" : ""} onClick={() => setTab("trips")} aria-label="Trips"><Icon name="ticket" /></button>
          <button className="mic-tab" onClick={openVoice} aria-label="Speak"><OrbGlyph size={34} /></button>
          <button className={tab === "ride" ? "on" : ""} onClick={() => setTab("ride")} aria-label="Journey guide"><Icon name="navigation" /></button>
          <button className={tab === "insights" ? "on" : ""} onClick={() => setTab("insights")} aria-label="City demand"><Icon name="chart" /></button>
        </nav>

        {trip && (
          <TripScreen
            here={here} cityId={settings.homeCity ?? "bengaluru"} lang={agent.lang()} linked={settings.linked} wallet={wallet} setWallet={setWallet} rate={settings.rate}
            ask={trip} perApp={settings.perApp} onClose={() => setTrip(null)} bindVoice={(fn) => { tripVoiceRef.current = fn; }}
            onSpoken={() => { if (settings.handsFree) agent.startListening(); }}
            onTicket={(t) => setTripTickets((all) => { const next = [t, ...all].slice(0, 30); try { localStorage.setItem("bolq.tripTickets", JSON.stringify(next.map((x) => ({ ...x, option: { ...x.option, legs: x.option.legs.map((l) => ({ ...l, path: l.path.length > 40 ? l.path.filter((_, i) => i % 4 === 0) : l.path })) } })))); } catch { /* quota */ } return next; })}
          />
        )}

        {settings.onboarded && onbAt === null && !introOpen && !splash && !voiceOpen && (
          <VoicePill
            on={settings.handsFree} busy={agent.busy} interim={agent.interim}
            onTalk={() => agent.startListening()}
            onToggle={() => { const on = !settings.handsFree; setSettings({ ...settings, handsFree: on }); if (!on) agent.stopAll(); else agent.startListening(); flash(on ? "Voice on: Bolq listens after it speaks" : "Voice off: tap to talk"); }}
          />
        )}

        {voiceOpen && <VoiceScreen agent={agent} settings={settings} onClose={() => setVoiceOpen(false)} onBack={voiceBack} onCity={cycleHome} onLang={cycleLang} />}

        {showLive && <LiveRideView agent={agent} onClose={closeLive} />}

        {shownTicket && (
          <TicketView
            ticket={shownTicket} lang={agent.lang()}
            onClose={closeTicket}
            onRide={() => startRide(shownTicket)}
            onReplay={() => { const l = say.booked(agent.lang(), shownTicket.plan); speak(l.say, l.ttsLang, settings.rate); }}
          />
        )}

        {(!settings.onboarded || onbAt !== null) && !introOpen && !splash && (
          <Onboarding
            settings={settings} wallet={wallet} startAt={onbAt ?? 0} themeBtn={themeBtn}
            onExit={() => (onbAt !== null ? setOnbAt(null) : setIntroOpen(true))}
            onDone={(s, w) => {
              const first = !settings.onboarded;
              if (first) track("setup_done", s.lang === "hinglish" ? "hindi" : "english");
              setSettings({ ...s, theme: settings.theme, introSeen: true });
              setWallet(w);
              setOnbAt(null);
              if (first) setVoiceOpen(true);
              flash(w.enabled ? `Voice pay on · ₹${w.weeklyLimit}/week` : "Preferences saved");
            }}
          />
        )}

        {introOpen && !splash && <Intro themeBtn={themeBtn} onDone={() => { track("intro_done"); setIntroOpen(false); setSettings({ ...settings, introSeen: true }); }} />}

        {splash && <Splash onDone={() => setSplash(false)} />}

        {toast && <div className="toast" role="status">{toast}</div>}
      </main>
    </div>
  );
}
