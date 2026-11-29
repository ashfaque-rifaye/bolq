// The Bolq voice agent: one hands-free conversation that orchestrates transit planning,
// ride-app comparison (Uber / Ola / Rapido / Namma Yatri agents), payment choice (UPI app,
// ride-app wallet, or pay the driver's QR after the ride), live ride tracking and journey guidance.

import { track } from "./track";
import { bookings, spokenOtp } from "./bookings";
import { APP_NAME, greeting, picks } from "./history";
import type { GeoPoint } from "../../shared/trip";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCity } from "../../shared/data";
import { costSplit, guide } from "../../shared/guide";
import { hail, journey, say, ttsLangFor, type Line } from "../../shared/i18n";
import { findPlaces, parse } from "../../shared/nlu";
import { decideTier, recordPayment } from "../../shared/payments";
import { plan as makePlanSet } from "../../shared/planner";
import { RIDE_APPS, assignDriver, cheapest, quickest, quotes, rank, type AppId, type Driver, type Place, type Quote, type RideKind, type RidePref } from "../../shared/rides";
import type { Intent, Landmark, LangCode, ParseResult, PayTier, Plan, PlanSet, Pref, Ticket, Wallet } from "../../shared/types";
import { UPI_APPS, methodLabel, payFromSpeech, type PayMethod } from "../../shared/upi";
import { api } from "./api";
import { bump, startMeter, stopMeter } from "./audio";
import { listen, recognitionSupported, speak, stopSpeaking } from "./speech";
import type { Settings } from "./store";

export type Busy = "idle" | "listening" | "thinking" | "speaking";

export interface HailReq { cityId: string; from: Place; to: Place; pax: number; kind?: RideKind; app?: AppId; pref: RidePref }
export interface LiveRide {
  id: string;
  req: HailReq;
  quote: Quote;
  driver: Driver;
  method: PayMethod;
  phase: "coming" | "arrived" | "ontrip" | "completed";
  etaLeft: number;
  tripLeft: number;
  progress: number;
  arrivedAt?: number;
  paid: boolean;
  startedAt: number;
}

export type Stage =
  | { k: "ask" }
  | { k: "choose"; slot: "from" | "to"; options: Landmark[]; reason: "ambiguous" | "fallback" }
  | { k: "plan"; set: PlanSet; plan: Plan }
  | { k: "agents"; req: HailReq }
  | { k: "hail"; req: HailReq; quotes: Quote[]; ranked: Quote[]; pick: Quote }
  | { k: "paymethod"; req: HailReq; quote: Quote; suggested: PayMethod; note?: string }
  | { k: "pay"; purpose: "transit" | "ride" | "settle"; amount: number; tier: PayTier; reason: string; plan?: Plan; quoteId?: string; ride?: LiveRide; req?: HailReq; quote?: Quote; method?: PayMethod; done?: boolean }
  | { k: "ticket"; ticket: Ticket }
  | { k: "live"; ride: LiveRide }
  | { k: "settle"; ride: LiveRide }
  | { k: "done"; ride: LiveRide };

interface Pending { from?: Landmark; to?: Landmark; pax?: number; isReturn?: boolean; pref?: Pref; wheelchair?: boolean; hail?: ParseResult["hail"] }

export interface AgentDeps {
  settings: Settings;
  setSettings: (s: Settings) => void;
  wallet: Wallet;
  setWallet: (w: Wallet) => void;
  addTicket: (t: Ticket) => void;
  addRide: (r: LiveRide) => void;
  aiEnabled: boolean;
  /** While the trip screen is open it handles what the rider says first. */
  tripVoice?: (text: string) => boolean;
  /** a trip screen is open (it handles its own prompts; stay quiet on silence) */
  tripOpen?: () => boolean;
  /** Understand a trip anywhere in India and open it on the real map. */
  /** true: trip opened; string: "did you mean …" (the match looks wrong); false: not a place request */
  geoTrip?: (text: string) => Promise<boolean | string>;
  rideAnswer: (intent: Intent, lang: LangCode) => Line | null;
}

const TRANSIT_RIDE_INTENTS: Intent[] = ["next_station", "auto_where", "time_left", "start_ride"];

function score(r: ParseResult): number {
  if (r.intent === "trip") return (r.from && r.to ? 5 : r.from || r.to ? 3 : 2) - (r.ambiguous ? 0.5 : 0);
  if (r.intent === "unknown") return 0;
  return 3;
}

const sysLine = (lang: LangCode, hinglish: string, en: string): Line =>
  lang === "en" || lang === "ta" || lang === "te" ? { show: en, say: en, ttsLang: "en-IN" } : { show: hinglish, say: hinglish, ttsLang: "hi-IN" };

const asPlace = (l: Landmark): Place => ({ id: l.id, name: l.name.en, x: l.x, y: l.y });

export function useAgent(deps: AgentDeps) {
  const d = useRef(deps);
  d.current = deps;

  const [busy, setBusy] = useState<Busy>("idle");
  const [stage, setStageState] = useState<Stage>({ k: "ask" });
  const [reply, setReply] = useState<Line | null>(null);
  const [heard, setHeard] = useState("");
  const [interim, setInterim] = useState("");
  const [keyboard, setKeyboard] = useState(!recognitionSupported());
  const [mapOpen, setMapOpen] = useState(false);

  const stageRef = useRef<Stage>(stage);
  const pending = useRef<Pending>({});
  const awaiting = useRef<"from" | "to" | null>(null);
  const fails = useRef(0);
  const silences = useRef(0);
  const lang = useRef<LangCode>(deps.settings.lang === "auto" ? "en" : deps.settings.lang); // English until the rider speaks another language
  const stopListenRef = useRef<() => void>(() => {});
  const speechToken = useRef(0);
  const session = useRef(0);

  const setStage = (s: Stage) => { stageRef.current = s; setStageState(s); };
  const city = () => getCity(d.current.settings.cityId);
  const linked = () => d.current.settings.linked;
  const upiName = () => UPI_APPS[linked().primaryUpi].name;

  const recLang = () => {
    const l = d.current.settings.lang;
    if (l === "ta") return "ta-IN";
    if (l === "te") return "te-IN";
    if (l === "en") return "en-IN";
    if (l === "hi" || l === "hinglish") return "hi-IN";
    return city().speechLang;
  };

  const stopListening = () => { stopListenRef.current(); stopListenRef.current = () => {}; stopMeter(); setInterim(""); };

  // ---------- speaking ----------
  const speakThen = useCallback(async (line: Line, after: "listen" | "idle" = "idle") => {
    const my = ++speechToken.current;
    stopListening();
    setReply(line);
    setBusy("speaking");
    await speak(line.say, line.ttsLang, d.current.settings.rate);
    if (my !== speechToken.current) return;
    if (after === "listen" && d.current.settings.handsFree && recognitionSupported()) startListening();
    else setBusy("idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- listening ----------
  const startListening = useCallback(() => {
    speechToken.current++;
    stopSpeaking();
    stopListening();
    if (!recognitionSupported()) {
      setKeyboard(true);
      setBusy("idle");
      setReply(sysLine(lang.current, "Is browser mein voice nahi chalti. Chrome kholiye, ya neeche likhiye.", "Voice isn't supported in this browser. Use Chrome, or type below."));
      return;
    }
    setBusy("listening");
    startMeter();
    stopListenRef.current = listen(recLang(), {
      onSpeechStart: () => bump(0.5),
      onInterim: (t) => { setInterim(t); bump(0.35); },
      onFinal: (alts) => { stopMeter(); setInterim(""); handle(alts.map((a) => a.text).filter(Boolean)); },
      onError: (code) => {
        stopMeter();
        setInterim("");
        if (code === "silence") {
          silences.current++;
          const k = stageRef.current.k;
          if (silences.current === 1 && (k === "ask" || k === "choose") && !d.current.tripOpen?.()) speakThen(say.silence(lang.current), "listen");
          else setBusy("idle");
        } else if (code === "not-allowed" || code === "service-not-allowed") {
          setKeyboard(true); setBusy("idle");
          setReply(sysLine(lang.current, "Mic ki permission chahiye. Tab tak neeche likh sakte hain.", "Microphone permission is needed. You can type below meanwhile."));
        } else if (code === "network") {
          setKeyboard(true); setBusy("idle");
          setReply(sysLine(lang.current, "Voice ke liye internet chahiye. Neeche likh dijiye.", "Voice needs internet here. Please type below."));
        } else setBusy("idle");
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- understanding ----------
  async function handle(alts: string[]) {
    if (!alts.length) return;
    const my = session.current;
    silences.current = 0;
    setHeard(alts[0]);
    setBusy("thinking");
    if (d.current.tripVoice?.(alts[0])) { setBusy("idle"); return; }
    if (stageRef.current.k === "ask" && d.current.geoTrip) {
      // answer in the language the rider just used
      const fixedLang = d.current.settings.lang;
      lang.current = fixedLang === "auto" ? parse(alts[0], city()).lang : fixedLang;
      try {
        const r = await d.current.geoTrip(alts[0]);
        if (typeof r === "string") { speakThen(sysLine(lang.current, `Maine "${alts[0]}" suna. ${r} sahi hai? Jagah ka naam dobara boliye.`, `I heard "${alts[0]}". Did you mean ${r}? Say the place again.`), "listen"); return; }
        if (r) { setBusy("idle"); return; }
      } catch { /* fall back to built-in places */ }
    }
    let best: ParseResult | null = null;
    let bestScore = -1;
    for (const a of alts) {
      const r = parse(a, city());
      const s = score(r);
      if (s > bestScore) { best = r; bestScore = s; }
    }
    let r = best!;
    if (d.current.aiEnabled && (r.intent === "unknown" || (r.intent === "trip" && !r.from && !r.to && !pending.current.to && !r.hail))) {
      try {
        const ai = await api.aiParse(alts[0], city().id);
        const c = city();
        const lm = (id: string) => c.landmarks.find((l) => l.id === id);
        if (ai.fromId || ai.toId) r = { ...r, intent: "trip", from: lm(ai.fromId), to: lm(ai.toId), pax: ai.pax || r.pax, isReturn: ai.isReturn || r.isReturn, pref: ai.pref !== "none" ? ai.pref : r.pref, unknownPlace: undefined, hail: ai.hail && ai.hail !== "none" ? { ...(r.hail ?? {}), kind: ai.hail } : r.hail };
        else if (ai.unknownPlace) r = { ...r, intent: "trip", unknownPlace: { slot: pending.current.to ? "from" : "to", text: ai.unknownPlace } };
      } catch { /* rules only */ }
    }
    if (my !== session.current) return;
    const fixed = d.current.settings.lang;
    lang.current = fixed === "auto" ? r.lang : fixed;
    // A free question the rules can't place ("is the metro safe at night?"): a short AI answer.
    if (r.intent === "unknown" && d.current.aiEnabled && alts[0].trim().split(/\s+/).length >= 3) {
      try {
        const a = await api.ask(alts[0], askContext(), lang.current);
        if (my !== session.current) return;
        if (a.say) return speakThen({ show: a.say, say: a.say, ttsLang: ttsLangFor(lang.current) }, "listen");
      } catch { /* fall through to the normal "sorry" */ }
    }
    await dispatch(r);
  }

  function askContext(): string {
    const c = city();
    const st = stageRef.current;
    const lines = [`City: ${c.name.en}.`];
    if (st.k === "plan") lines.push(`Planned trip ${st.plan.from.en} to ${st.plan.to.en}: ${st.plan.legs.map((l) => `${l.mode} ${l.from.en}→${l.to.en} ${l.minutes}min ₹${l.fareTotal}`).join("; ")}. Total ₹${st.plan.total}, ${st.plan.minutes} min.`);
    if (st.k === "live" || st.k === "settle") lines.push(`Live ride: ${st.ride.quote.label} with ${st.ride.driver.name}, ${st.ride.driver.vehicle} ${st.ride.driver.plate}, ₹${st.ride.quote.price}, phase ${st.ride.phase}, ${st.ride.etaLeft} min to pickup, ${st.ride.tripLeft} min trip left.`);
    lines.push(`Known places: ${c.landmarks.map((l) => l.name.en).join(", ")}.`);
    return lines.join(" ");
  }

  async function dispatch(r: ParseResult) {
    const L = lang.current;
    const st = stageRef.current;
    if (r.intent === "stop") { cancel(false); return speakThen(say.cancelled(L)); }

    // Live ride questions
    if (r.intent === "driver_status" || r.intent === "otp") {
      if (st.k === "live") {
        const rd = st.ride;
        if (r.intent === "otp") return speakThen(hail.otp(L, rd.driver.otp), "idle");
        return speakThen(rd.phase === "ontrip" ? say.timeLeft(L, Math.max(1, rd.tripLeft)) : hail.driverStatus(L, rd.driver.name, rd.etaLeft), "idle");
      }
      const bk = bookings.current();
      if (bk?.driver) {
        const t = new Date(bk.pickupAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
        const en = `Your ${APP_NAME[bk.app]} ${bk.kind}: ${bk.driver.name}, ${bk.driver.vehicle}, ${bk.driver.plate}, pickup ${t} at ${bk.from.name}. OTP ${spokenOtp(bk.driver.otp)}.`;
        const hi = `Aapki ${APP_NAME[bk.app]} ${bk.kind}: ${bk.driver.name}, ${bk.driver.plate}, ${t} baje ${bk.from.name} se. OTP ${spokenOtp(bk.driver.otp)}.`;
        return speakThen(sysLine(L, hi, en), "idle");
      }
      const up = bookings.upcoming()[0];
      if (up) return speakThen(sysLine(L, `${APP_NAME[up.app]} ${new Date(up.pickupAt).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })} ke liye scheduled hai. Driver aur OTP pickup se 15 minute pehle bataungi.`, `Your ${APP_NAME[up.app]} is scheduled for ${new Date(up.pickupAt).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })}. I'll tell you the driver and OTP 15 minutes before pickup.`), "idle");
      return speakThen(say.noRide(L));
    }
    if (r.intent === "show_map") { setMapOpen(true); return speakThen(journey.map(L)); }
    if (r.intent === "next_step") {
      const fromRide = d.current.rideAnswer("next_step" as Intent, L);
      if (fromRide) return speakThen(fromRide);
      if (st.k === "plan") { const g = guide(st.plan, L); return speakThen(journey.step(L, g.map((s, i) => `${i + 1}. ${s.title}.`).join(" "))); }
      return speakThen(say.noRide(L));
    }
    if (TRANSIT_RIDE_INTENTS.includes(r.intent)) return speakThen(d.current.rideAnswer(r.intent, L) ?? say.noRide(L));

    switch (st.k) {
      case "plan":
        if (r.intent === "confirm") return bookTransit(st.plan);
        if (r.intent === "deny") return r.pref || r.pax || r.isReturn ? replan(r) : speakThen(say.whatToChange(L), "listen");
        if (r.intent === "trip" && !r.from && !r.to && !r.hail) return replan(r);
        if (r.intent === "trip") { pending.current = {}; return gather(r); }
        return failed(r);
      case "agents":
        return;
      case "hail": {
        if (r.pickApp) {
          const q = rank(st.quotes.filter((x) => x.app === r.pickApp), st.req.pref)[0];
          if (q) return toPayMethod(st.req, q);
        }
        if (r.pref === "fastest") return offer(st.req, st.quotes, quickest(st.quotes));
        if (r.pref === "cheapest") return offer(st.req, st.quotes, cheapest(st.quotes));
        if (r.intent === "confirm") return toPayMethod(st.req, st.pick);
        if (r.intent === "pay_method") return choosePay(st.req, st.pick, r.raw);
        if (r.intent === "trip" && (r.from || r.to)) { pending.current = {}; return gather(r); }
        if (r.intent === "deny") return speakThen(sysLine(L, "Kaunsa chahiye? Sabse sasta, sabse jaldi, ya kisi app ka naam boliye.", "Which one? Say cheapest, fastest, or an app name."), "listen");
        return failed(r);
      }
      case "paymethod":
        if (r.intent === "pay_method" || r.payText) return choosePay(st.req, st.quote, r.raw);
        if (r.intent === "confirm") return commitRide(st.req, st.quote, st.suggested);
        if (r.intent === "deny") return speakThen(hail.askPay(L, st.quote.label, st.quote.price, upiName(), RIDE_APPS[st.quote.app].wallet), "listen");
        return failed(r);
      case "pay":
        if (r.intent === "deny") { cancel(false); return speakThen(say.cancelled(L)); }
        return;
      case "settle":
        if (r.intent === "confirm") return settleDriver(st.ride);
        if (r.intent === "pay_method") {
          const m = payFromSpeech(r.raw);
          const app = m && m !== "wallet_generic" && m.kind !== "wallet" ? m.app : linked().primaryUpi;
          return settleDriver({ ...st.ride, method: { kind: "end", app } });
        }
        return;
      case "live":
        return speakThen(hail.driverStatus(L, st.ride.driver.name, st.ride.etaLeft));
      case "choose": {
        const pick = pickOption(r, st.options);
        if (pick) return choose(pick);
        if (r.intent === "trip" && (r.from || r.to)) { setStage({ k: "ask" }); return gather(r); }
        return failed(r);
      }
      default:
        if (r.intent === "trip") return gather(r);
        if (r.intent === "confirm" && pending.current.from && pending.current.to) return planNow();
        return failed(r);
    }
  }

  function pickOption(r: ParseResult, options: Landmark[]): Landmark | undefined {
    const t = r.raw.toLowerCase();
    if (/\b(pehla|pahla|first|1st|ek|one)\b|पहला|पहले वाला/.test(t)) return options[0];
    if (/\b(doosra|dusra|second|2nd|do|two)\b|दूसरा/.test(t)) return options[1];
    if (/\b(teesra|tisra|third|3rd|teen|three)\b|तीसरा/.test(t)) return options[2];
    if (/chauraha|चौराहा|square/.test(t)) return options.find((o) => /chauraha|square/i.test(o.name.en));
    if (/bus stop|बस स्टॉप|bus/.test(t)) return options.find((o) => /bus/i.test(o.name.en));
    const m = findPlaces(r.raw, { ...city(), landmarks: options }).matches[0];
    return m?.landmark ?? options.find((o) => o.id === r.to?.id || o.id === r.from?.id);
  }

  function gather(r: ParseResult) {
    const L = lang.current;
    if (r.cityId && r.cityId !== d.current.settings.cityId) { d.current.setSettings({ ...d.current.settings, cityId: r.cityId }); pending.current = {}; }
    const p = pending.current;
    let from = r.from, to = r.to;
    if (awaiting.current === "from" && !from && to && p.to) { from = to; to = undefined; }
    if (awaiting.current === "to" && !to && from && p.from) { to = from; from = undefined; }
    if (from) p.from = from;
    if (to) p.to = to;
    if (r.pax) p.pax = r.pax;
    if (r.isReturn) p.isReturn = true;
    if (r.pref) p.pref = r.pref;
    if (r.wheelchair) p.wheelchair = true;
    if (r.hail) p.hail = r.hail;
    if (r.ambiguous) {
      const opts = r.ambiguous.options;
      if (r.ambiguous.slot === "to") p.to = undefined; else p.from = undefined;
      setStage({ k: "choose", slot: r.ambiguous.slot, options: opts, reason: "ambiguous" });
      return speakThen(say.ambiguous(L, opts.map((o) => o.name)), "listen");
    }
    if (r.unknownPlace && ((r.unknownPlace.slot === "to" && !p.to) || (r.unknownPlace.slot === "from" && !p.from))) {
      awaiting.current = r.unknownPlace.slot;
      return speakThen(say.unknown(L, r.unknownPlace.text), "listen");
    }
    return proceed();
  }

  function proceed() {
    const L = lang.current;
    const p = pending.current;
    if (p.from && p.to && p.from.id === p.to.id) p.from = undefined;
    if (!p.to) {
      if (p.from) { awaiting.current = "to"; return speakThen(say.askTo(L, p.from.name), "listen"); }
      return failed({ raw: "", lang: L, intent: "unknown", guesses: [] });
    }
    if (!p.from) { awaiting.current = "from"; return speakThen(say.askFrom(L, p.to.name), "listen"); }
    if (p.hail) {
      const req: HailReq = { cityId: city().id, from: asPlace(p.from), to: asPlace(p.to), pax: p.pax ?? 1, kind: p.hail.kind, app: p.hail.app, pref: p.pref === "fastest" ? "fastest" : "cheapest" };
      pending.current = {};
      awaiting.current = null;
      return startHail(req);
    }
    return planNow();
  }

  function planNow() {
    const p = pending.current;
    const c = city();
    const pref = p.pref ?? d.current.settings.defaultPref ?? "cheapest";
    const set = makePlanSet(c, p.from!, p.to!, p.pax ?? 1, Boolean(p.isReturn), pref);
    awaiting.current = null;
    fails.current = 0;
    setStage({ k: "plan", set, plan: set.chosen });
    api.logDemand({ cityId: c.id, fromId: p.from!.id, toId: p.to!.id, pax: p.pax ?? 1, isReturn: Boolean(p.isReturn), pref, lang: lang.current });
    const split = costSplit(set.chosen);
    const L = lang.current;
    const main = say.plan(L, set.chosen);
    if (split.later > 0 && split.now > 0) {
      const extra = journey.split(L, split.now, split.later);
      return speakThen({ show: `${main.show} ${extra.show}`, say: `${main.say} ${extra.say}`, ttsLang: main.ttsLang }, "listen");
    }
    return speakThen(main, "listen");
  }

  function replan(r: Pick<ParseResult, "pref" | "pax" | "isReturn">) {
    const p = pending.current;
    if (r.pax) p.pax = r.pax;
    if (r.isReturn) p.isReturn = true;
    if (r.pref) p.pref = r.pref;
    return planNow();
  }

  function failed(r: ParseResult) {
    const L = lang.current;
    fails.current++;
    if (fails.current >= 2) {
      const c = city();
      const guesses = r.guesses.length ? r.guesses : c.landmarks.slice(0, 3);
      const slot = pending.current.to ? "from" : "to";
      setStage({ k: "choose", slot, options: guesses.slice(0, 3), reason: "fallback" });
      setKeyboard(true);
      fails.current = 0;
      return speakThen(say.sorryChoices(L));
    }
    if (r.unknownPlace) return speakThen(say.unknown(L, r.unknownPlace.text), "listen");
    return speakThen(say.sorry(L), "listen");
  }

  // ---------- ride hailing ----------
  function startHail(req: HailReq) {
    const my = session.current;
    stopListening();
    setStage({ k: "agents", req });
    speakThen(hail.searching(lang.current));
    setTimeout(() => {
      if (my !== session.current) return;
      const pref = d.current.settings.rideKind;
      const kinds = req.kind ? [req.kind] : pref !== "any" && req.pax <= 3 ? [pref as RideKind] : undefined;
      const qs = quotes(city(), req.from, req.to, req.pax, kinds);
      const linkedApps = linked().rideApps;
      const pool = req.app ? qs.filter((q) => q.app === req.app) : qs;
      const ranked = rank(pool.length ? pool : qs, req.pref);
      // Prefer an app the rider has linked when the price is within ₹5.
      const top = ranked[0];
      const linkedTop = ranked.find((q) => linkedApps.includes(q.app) && q.price - top.price <= 5);
      offer(req, qs, linkedTop ?? top);
    }, 3200);
  }

  function offer(req: HailReq, qs: Quote[], pick: Quote) {
    const ranked = rank(qs, req.pref);
    setStage({ k: "hail", req, quotes: qs, ranked, pick });
    const second = ranked.find((q) => q.app !== pick.app && q.kind === pick.kind) ?? ranked.find((q) => q.id !== pick.id);
    return speakThen(hail.offer(lang.current, pick, second), "listen");
  }

  function suggestedMethod(q: Quote): PayMethod {
    const l = linked();
    if (l.defaultPay === "wallet" && RIDE_APPS[q.app].wallet && (l.wallets[q.app] ?? 0) >= q.price) return { kind: "wallet", app: q.app };
    if (l.defaultPay === "end") return { kind: "end", app: l.primaryUpi };
    return { kind: "upi", app: l.primaryUpi };
  }

  function toPayMethod(req: HailReq, q: Quote) {
    const suggested = suggestedMethod(q);
    setStage({ k: "paymethod", req, quote: q, suggested });
    const w = RIDE_APPS[q.app].wallet && linked().rideApps.includes(q.app) ? RIDE_APPS[q.app].wallet : null;
    return speakThen(hail.askPay(lang.current, q.label, q.price, upiName(), w), "listen");
  }

  function choosePay(req: HailReq, q: Quote, text: string) {
    const m = payFromSpeech(text, q.app);
    if (!m) return speakThen(hail.askPay(lang.current, q.label, q.price, upiName(), RIDE_APPS[q.app].wallet), "listen");
    if (m === "wallet_generic") return commitRide(req, q, { kind: "wallet", app: q.app });
    return commitRide(req, q, m);
  }

  async function commitRide(req: HailReq, q: Quote, m: PayMethod) {
    const L = lang.current;
    if (m.kind === "wallet") {
      const name = RIDE_APPS[m.app].wallet;
      const bal = linked().wallets[m.app] ?? 0;
      if (!name || bal < q.price) {
        setStage({ k: "paymethod", req, quote: q, suggested: { kind: "upi", app: linked().primaryUpi }, note: name ? `${name}: ₹${bal}` : undefined });
        return speakThen(name ? hail.walletLow(L, name, bal, upiName()) : hail.askPay(L, q.label, q.price, upiName(), null), "listen");
      }
      const l = linked();
      d.current.setSettings({ ...d.current.settings, linked: { ...l, wallets: { ...l.wallets, [m.app]: bal - q.price } } });
      await speakThen(hail.paidWallet(L, name, q.price));
      return bookRide(req, q, m, true);
    }
    if (m.kind === "end") {
      await speakThen(hail.payLater(L, UPI_APPS[m.app].name));
      return bookRide(req, q, m, false);
    }
    // UPI now: tiered approval
    const { tier, reason } = decideTier(q.price, d.current.wallet);
    if (tier === "voice") {
      setStage({ k: "pay", purpose: "ride", amount: q.price, tier, reason, req, quote: q, method: m, done: true });
      await speakThen(say.payVoice(L, q.price));
      d.current.setWallet(recordPayment(d.current.wallet, q.price, "voice"));
      return bookRide(req, q, m, true);
    }
    setStage({ k: "pay", purpose: "ride", amount: q.price, tier, reason, req, quote: q, method: m });
    return speakThen(tier === "biometric" ? say.payBiometric(L, q.price) : say.payPin(L, q.price, reason));
  }

  function bookRide(req: HailReq, q: Quote, m: PayMethod, paid: boolean) {
    const driver = assignDriver(q, req.cityId);
    const ride: LiveRide = { id: `R${Date.now().toString(36).toUpperCase()}`, req, quote: q, driver, method: m, phase: "coming", etaLeft: q.eta, tripLeft: q.minutes, progress: 0, paid, startedAt: Date.now() };
    api.bookRide({ appId: q.app, kind: q.kind, price: q.price, cityId: req.cityId, from: req.from, to: req.to }).catch(() => {});
    setStage({ k: "live", ride });
    track("ride_booked", `${q.app} ${q.kind} (voice)`);
    return speakThen(hail.booked(lang.current, driver, q.eta));
  }

  function completeRide(r: LiveRide) {
    const L = lang.current;
    const ride = { ...r, phase: "completed" as const, progress: 1, tripLeft: 0 };
    if (!ride.paid && ride.method.kind === "end") {
      setStage({ k: "settle", ride });
      return speakThen(hail.settle(L, ride.driver.name, ride.quote.price, UPI_APPS[ride.method.app].name), "listen");
    }
    setStage({ k: "done", ride });
    d.current.addRide(ride);
    return speakThen(say.arrived(L, { en: ride.req.to.name }));
  }

  async function settleDriver(r: LiveRide) {
    const L = lang.current;
    const amt = r.quote.price;
    const { tier, reason } = decideTier(amt, d.current.wallet);
    if (tier === "voice") {
      d.current.setWallet(recordPayment(d.current.wallet, amt, "voice"));
      const done = { ...r, paid: true };
      setStage({ k: "done", ride: done });
      d.current.addRide(done);
      return speakThen(hail.paidDriver(L, r.driver.name, amt));
    }
    setStage({ k: "pay", purpose: "settle", amount: amt, tier, reason, ride: r });
    return speakThen(tier === "biometric" ? say.payBiometric(L, amt) : say.payPin(L, amt, reason));
  }

  // Live ride progression (demo-speed simulation of the driver arriving and the trip).
  const liveId = stage.k === "live" ? stage.ride.id : null;
  useEffect(() => {
    if (!liveId) return;
    const id = setInterval(() => {
      const st = stageRef.current;
      if (st.k !== "live") return;
      const r = { ...st.ride };
      const L = lang.current;
      if (r.phase === "coming") {
        r.etaLeft = Math.max(0, r.etaLeft - 1);
        r.progress = 1 - r.etaLeft / Math.max(1, r.quote.eta);
        if (r.etaLeft === 0) { r.phase = "arrived"; r.arrivedAt = Date.now(); speakThen(hail.arrived(L, r.driver.name, r.driver.otp)); }
      } else if (r.phase === "arrived") {
        if (Date.now() - (r.arrivedAt ?? 0) > 6000) { r.phase = "ontrip"; r.progress = 0; r.tripLeft = r.quote.minutes; speakThen(hail.started(L, r.quote.minutes)); }
      } else if (r.phase === "ontrip") {
        r.tripLeft = Math.max(0, r.tripLeft - Math.max(1, Math.round(r.quote.minutes / 9)));
        r.progress = 1 - r.tripLeft / Math.max(1, r.quote.minutes);
        if (r.tripLeft === 0) { clearInterval(id); completeRide(r); return; }
      }
      setStage({ k: "live", ride: r });
    }, 1700);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveId]);

  // ---------- transit booking ----------
  async function bookTransit(p: Plan) {
    const L = lang.current;
    const my = session.current;
    const split = costSplit(p);
    // Auto-only plan: hand over to the ride-app agents.
    if (split.now === 0) {
      const c = city();
      const from = c.landmarks.find((l) => l.id === p.fromId)!, to = c.landmarks.find((l) => l.id === p.toId)!;
      return startHail({ cityId: c.id, from: asPlace(from), to: asPlace(to), pax: p.pax, kind: "auto", pref: p.pref === "fastest" ? "fastest" : "cheapest" });
    }
    stopListening();
    setBusy("thinking");
    const { tier, reason } = decideTier(split.now, d.current.wallet);
    let quoteId: string | undefined;
    let plan = p;
    try {
      const sel = await api.select({ cityId: p.cityId, fromId: p.fromId, toId: p.toId, pax: p.pax, isReturn: p.isReturn, pref: p.pref });
      quoteId = sel.message.order.quote_id;
      plan = { ...sel.message.order.plan, pref: p.pref };
    } catch { /* offline */ }
    if (my !== session.current) return;
    const amount = costSplit(plan).now;
    if (tier === "voice") {
      setStage({ k: "pay", purpose: "transit", amount, plan, tier, reason, quoteId, done: true });
      await speakThen(say.payVoice(L, amount));
      if (my !== session.current) return;
      return finalize("voice");
    }
    setStage({ k: "pay", purpose: "transit", amount, plan, tier, reason, quoteId });
    return speakThen(tier === "biometric" ? say.payBiometric(L, amount) : say.payPin(L, amount, reason));
  }

  async function finalize(method: PayTier) {
    const st = stageRef.current;
    if (st.k !== "pay") return;
    if (st.purpose === "ride" && st.req && st.quote && st.method) {
      d.current.setWallet(recordPayment(d.current.wallet, st.amount, method));
      return bookRide(st.req, st.quote, st.method, true);
    }
    if (st.purpose === "settle" && st.ride) {
      d.current.setWallet(recordPayment(d.current.wallet, st.amount, method));
      const done = { ...st.ride, paid: true };
      setStage({ k: "done", ride: done });
      d.current.addRide(done);
      return speakThen(hail.paidDriver(lang.current, st.ride.driver.name, st.amount));
    }
    const my = session.current;
    setBusy("thinking");
    const p = st.plan!;
    let ticket: Ticket;
    try {
      if (!st.quoteId) throw new Error("offline");
      const c = await api.confirm(st.quoteId, method);
      const o = c.message.order;
      ticket = { orderId: o.id, plan: { ...o.plan, pref: p.pref }, method, issuedAt: Date.now(), qrPayload: o.ticket.qrPayload, signature: o.ticket.signature, provisional: false, paid: st.amount, upiApp: linked().primaryUpi };
    } catch {
      const id = `OFF-${Date.now().toString(36).toUpperCase()}`;
      ticket = { orderId: id, plan: p, method, issuedAt: Date.now(), qrPayload: `BOLQ1|${id}|${p.cityId}|${p.fromId}>${p.toId}|pax=${p.pax}|${p.isReturn ? "ret" : "one"}|inr=${st.amount}|PENDING`, signature: "pending-sync", provisional: true, paid: st.amount, upiApp: linked().primaryUpi };
    }
    if (my !== session.current) return;
    d.current.setWallet(recordPayment(d.current.wallet, st.amount, method));
    d.current.addTicket(ticket);
    pending.current = {};
    setStage({ k: "ticket", ticket });
    return speakThen(ticket.provisional ? say.offlineBooked(lang.current) : say.booked(lang.current, ticket.plan));
  }

  // ---------- public actions ----------
  function cancel(resetReply = true) {
    session.current++;
    speechToken.current++;
    stopListening();
    stopSpeaking();
    pending.current = {};
    awaiting.current = null;
    fails.current = 0;
    setMapOpen(false);
    setStage({ k: "ask" });
    setBusy("idle");
    if (resetReply) { setReply(null); setHeard(""); }
  }

  function choose(lm: Landmark) {
    const st = stageRef.current;
    if (st.k !== "choose") return;
    pending.current[st.slot] = lm;
    fails.current = 0;
    setStage({ k: "ask" });
    return proceed();
  }

  function begin() {
    silences.current = 0;
    const k = stageRef.current.k;
    if (!reply && k === "ask") {
      const st = d.current.settings;
      let here: GeoPoint | undefined;
      try { here = JSON.parse(localStorage.getItem("bolq.here") ?? "null") ?? undefined; } catch { /* none */ }
      const top = picks(st.homeCity ?? "bengaluru", st.linked.rideApps, here)[0];
      const hindi = lang.current !== "en";
      const g = greeting(st.name ?? "", top, hindi);
      const base = say.greet(lang.current);
      return speakThen({ ...base, show: g.show, say: g.say }, "listen");
    }
    if (k === "live" || k === "settle" || k === "done" || k === "agents") return;
    return startListening();
  }

  function toggleMic() {
    if (busy === "listening") { stopListening(); setBusy("idle"); return; }
    silences.current = 0;
    startListening();
  }

  useEffect(() => () => { stopListening(); stopSpeaking(); }, []);

  return {
    busy, stage, reply, heard, interim, keyboard, setKeyboard, mapOpen, setMapOpen,
    lang: () => lang.current,
    begin,
    toggleMic,
    startListening,
    stopAll: () => { speechToken.current++; stopListening(); stopSpeaking(); setBusy("idle"); },
    submitText: (text: string) => { stopListening(); speechToken.current++; stopSpeaking(); handle([text]); },
    choose,
    pickPref: (pref: Pref) => replan({ pref }),
    confirm: () => { const st = stageRef.current; if (st.k === "plan") bookTransit(st.plan); },
    approve: (m: PayTier) => finalize(m),
    cancel: () => cancel(true),
    speak: speakThen,
    tryPhrase: (text: string) => { setHeard(text); handle([text]); },
    // ride-hailing actions (tap equivalents of voice)
    /** Book one auto leg of a journey through the ride-app agents. */
    hailLeg: (from: Place, to: Place, pax: number) => startHail({ cityId: city().id, from, to, pax, kind: "auto", pref: "cheapest" }),
    pickQuote: (q: Quote) => { const st = stageRef.current; if (st.k === "hail") toPayMethod(st.req, q); },
    payWith: (m: PayMethod) => { const st = stageRef.current; if (st.k === "paymethod") commitRide(st.req, st.quote, m); },
    settleNow: () => { const st = stageRef.current; if (st.k === "settle") settleDriver(st.ride); },
    finishRide: () => { const st = stageRef.current; if (st.k === "done") cancel(true); },
    methodLabel,
  };
}

export type Agent = ReturnType<typeof useAgent>;
