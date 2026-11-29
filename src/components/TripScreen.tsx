// The trip experience on a real map, for any two places in India:
// where → options (every way to go, with time, arrival and cost) → steps → book → ride / ticket → guide.
// Works by touch, typing or voice ("cab wala", "sabse sasta", "haan, book karo", "aage kya karna hai").
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { decideTier, recordPayment } from "../../shared/payments";
import { APP_IDS, RIDE_APPS, type RideKind } from "../../shared/rides";
import { appQuotes, hhmm, MODE_COLOR, MODE_NAME, type AppQuote, type GeoPoint, type TLeg, type TMode, type TOption, type TripPlan } from "../../shared/trip";
import type { PayTier, Wallet } from "../../shared/types";
import { UPI_APPS, upiLink, type Linked, type UpiApp } from "../../shared/upi";
import { geo, recents, scheduled, suggestions, type Here } from "../lib/geo";
import { bookings, makeDriver, spokenOtp } from "../lib/bookings";
import { WhenPicker, whenLabel } from "./WhenPicker";
import { speak } from "../lib/speech";
import { track } from "../lib/track";
import { AppTile, Art3D, BackButton, Icon, UpiTile, type Art } from "./Icon";
import { Burst } from "./LiveRide";
import { OrbGlyph } from "./OrbGlyph";
import { Approve } from "./Pay";
import { RealMap, type MapLeg, type MapPin } from "./RealMap";

type Step = "where" | "options" | "detail" | "compare" | "pay" | "approve" | "live" | "settle" | "ticket" | "guide" | "scheduled";
export interface TripAskIn { from?: GeoPoint | null; to?: GeoPoint | null; mode?: string; when?: string; pax?: number; pref?: string; book?: boolean; isReturn?: boolean; text?: string }
export interface TripTicket { id: string; at: number; from: GeoPoint; to: GeoPoint; option: TOption; paid: number; app: UpiApp; qr: string }

const ART: Record<TMode, Art> = { walk: "walk", auto: "auto", cab: "cab", bike: "bike", metro: "metro", suburban: "train" };
const TT_LANG = (l: string) => (l === "en" ? "en-IN" : l === "ta" ? "ta-IN" : l === "te" ? "te-IN" : "hi-IN");

export function TripScreen(p: {
  here: Here; cityId: string; lang: string; linked: Linked; perApp?: Partial<Record<string, "wallet" | "upi" | "end">>; wallet: Wallet; setWallet: (w: Wallet) => void; rate: number;
  ask: TripAskIn | null; onClose: () => void; onTicket: (t: TripTicket) => void; bindVoice: (fn: ((text: string) => boolean) | null) => void;
  /** Bolq finished speaking its latest line (voice-on mode listens again) */ onSpoken?: () => void;
}) {
  const [step, setStep] = useState<Step>(p.ask?.to ? "options" : "where");
  const [from, setFrom] = useState<GeoPoint>(p.ask?.from ?? p.here);
  const [to, setTo] = useState<GeoPoint | null>(p.ask?.to ?? null);
  const [when, setWhen] = useState<string | undefined>(p.ask?.when);
  const [pax, setPax] = useState(p.ask?.pax ?? 1);
  const [ret, setRet] = useState(Boolean(p.ask?.isReturn));
  const [plan, setPlan] = useState<TripPlan | null>(null);
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [field, setField] = useState<"to" | "from">("to");
  const [results, setResults] = useState<(GeoPoint & { kind?: string })[]>([]);
  const [quotes, setQuotes] = useState<AppQuote[]>([]);
  const [agentsDone, setAgentsDone] = useState(0);
  const [pick, setPick] = useState<AppQuote | null>(null);
  const [payApp, setPayApp] = useState<UpiApp>(p.linked.primaryUpi);
  const [payKind, setPayKind] = useState<"upi" | "wallet" | "end">(p.linked.defaultPay);
  const [purpose, setPurpose] = useState<"ticket" | "ride" | "driver">("ticket");
  const [ticket, setTicket] = useState<TripTicket | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const liveRef = useRef<Live | null>(null);
  const approach = useRef<[number, number][]>([]);
  const [gi, setGi] = useState(0);
  const [picker, setPicker] = useState(false);
  const bookingId = useRef<string>("");
  const L = p.lang;
  const lineNo = useRef(0);
  const say = (hing: string, en: string, hi?: string) => {
    const show = L === "en" ? en : hing;
    const my = ++lineNo.current;
    speak(L === "en" ? en : hi ?? hing, TT_LANG(L), p.rate).then(() => { if (my === lineNo.current) p.onSpoken?.(); });
    return show;
  };
  const [caption, setCaption] = useState("");

  const opt = plan?.options[sel];

  // ---------- plan ----------
  const runPlan = async (a = from, b = to, w = when, n = pax, r = ret) => {
    if (!b) return;
    setBusy(true); setErr(""); setPlan(null); setStep("options");
    try {
      const pl = await geo.plan(a, b, n, w, r);
      setPlan(pl);
      track("trip_planned", pl.city);
      const prefIdx = p.ask?.pref === "cheapest" ? pl.options.findIndex((o) => o.tags.includes("cheapest")) : p.ask?.pref === "fastest" ? pl.options.findIndex((o) => o.tags.includes("fastest")) : p.ask?.mode && p.ask.mode !== "any" ? pl.options.findIndex((o) => o.kind === (p.ask!.mode === "metro" ? "transit" : p.ask!.mode)) : 0;
      setSel(Math.max(0, prefIdx));
      recents.add(b);
      const best = pl.options[Math.max(0, prefIdx)];
      const others = pl.options.filter((o) => o !== best).slice(0, 2).map((o) => `${o.title} ₹${o.fare}, ${o.min} min`).join("; ");
      // read back people, return and any metro discount before anything is booked
      const who = n > 1 ? (L === "en" ? ` for ${n} people` : ` ${n} logon ke liye`) : "";
      const back = r ? (L === "en" ? ", return included" : ", aana-jaana dono") : "";
      const d = pl.options.find((o) => o.discount);
      const dEn = d?.discount ? ` ${d.title} gets ${d.discount.pct}% ${d.discount.label} discount on the metro, saving ₹${d.discount.saved}.` : "";
      const dHi = d?.discount ? ` ${d.title} mein metro par ${d.discount.pct}% ${d.discount.label === "group" ? "group" : "return"} chhoot, ₹${d.discount.saved} bache.` : "";
      setCaption(say(
        `${b.name} tak${who}${back} ${pl.options.length} tarike mile. Sabse achha: ${best.title}, ₹${best.fare}, ${best.min} minute, ${hhmm(best.arriveAt)} tak pahunch jaayenge.${dHi} Aur: ${others}. Book karun?`,
        `${pl.options.length} ways to ${b.name}${who}${back}. Best: ${best.title}, ₹${best.fare}, ${best.min} minutes, arriving ${hhmm(best.arriveAt)}.${dEn} Also: ${others}. Shall I book it?`,
        `${b.name} तक${n > 1 ? ` ${n} लोगों के लिए` : ""}${r ? ", आना-जाना दोनों" : ""} ${pl.options.length} तरीके मिले। सबसे अच्छा: ${best.title}, ${best.fare} रुपये, ${best.min} मिनट।${d?.discount ? ` मेट्रो पर ${d.discount.pct}% छूट, ${d.discount.saved} रुपये बचे।` : ""} बुक करूँ?`,
      ));
    } catch {
      setErr("Couldn't reach the route service. Check the connection and try again.");
    } finally { setBusy(false); }
  };
  useEffect(() => { if (p.ask?.to) runPlan(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  // ---------- search ----------
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const id = setTimeout(() => geo.search(q, from).then(setResults).catch(() => setResults([])), 280);
    return () => clearTimeout(id);
  }, [q, from]);
  const choosePlace = (pl: GeoPoint) => {
    if (field === "from") { setFrom(pl); setField("to"); setQ(""); if (to) runPlan(pl, to); return; }
    setTo(pl); setQ(""); runPlan(from, pl);
  };

  // ---------- booking ----------
  const book = () => {
    if (!opt) return;
    const later = Boolean(when && new Date(when).getTime() > Date.now() + 10 * 60_000);
    // Rides for later are scheduled; metro/train tickets for later can be bought now.
    if (later && opt.kind !== "transit") return scheduleIt();
    const road = opt.legs.find((l) => l.mode === "auto" || l.mode === "cab" || l.mode === "bike");
    if (opt.kind === "transit" || opt.kind === "walk") { setPurpose("ticket"); return opt.fareNow > 0 ? setStep("pay") : startGuide(); }
    if (road) return compare(road);
  };
  const compare = (leg: TLeg) => {
    const kinds: RideKind[] = leg.mode === "auto" ? ["auto"] : leg.mode === "bike" ? ["bike"] : ["cab", "xl"];
    setQuotes(appQuotes(plan?.city ?? "India", leg.km, leg.min, `${leg.from.lat.toFixed(3)}${leg.to.lon.toFixed(3)}`, kinds).filter((x) => pax <= (x.kind === "bike" ? 1 : x.kind === "auto" ? 3 : x.kind === "xl" ? 6 : 4)));
    setAgentsDone(0); setPick(null); setStep("compare");
    say("Uber, Ola, Rapido aur Namma Yatri mein ek saath daam dekh rahi hoon…", "Checking Uber, Ola, Rapido and Namma Yatri at the same time…", "उबर, ओला, रैपिडो और नम्मा यात्री में एक साथ दाम देख रही हूँ…");
  };
  useEffect(() => {
    if (step !== "compare" || agentsDone >= 4) return;
    const t = setTimeout(() => setAgentsDone((n) => n + 1), 650);
    return () => clearTimeout(t);
  }, [step, agentsDone]);
  const ranked = useMemo(() => [...quotes].sort((a, b) => a.price + a.eta * 2 - (b.price + b.eta * 2)), [quotes]);
  useEffect(() => {
    if (step === "compare" && agentsDone >= 4 && ranked[0] && !pick) {
      const linkedFirst = ranked.find((x) => p.linked.rideApps.includes(x.app) && x.price <= ranked[0].price + 5) ?? ranked[0];
      setPick(linkedFirst);
      setCaption(say(`${RIDE_APPS[linkedFirst.app].name} sabse achha: ₹${linkedFirst.price}, ${linkedFirst.eta} minute door. Book karun?`, `${linkedFirst.label} is best: ₹${linkedFirst.price}, ${linkedFirst.eta} min away. Book it?`));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, agentsDone]);

  const toRidePay = (q: AppQuote) => { setPick(q); setPurpose("ride"); setPayKind(p.perApp?.[q.app] ?? p.linked.defaultPay); setStep("pay"); };
  const pay = () => {
    const amount = purpose === "ticket" ? opt!.fareNow : pick!.price;
    if (purpose === "ride" && payKind === "end") return startRide();
    if (purpose === "ride" && payKind === "wallet") {
      const bal = p.linked.wallets[pick!.app] ?? 0;
      if (bal >= amount) { setCaption(`₹${amount} from ${RIDE_APPS[pick!.app].wallet}`); return startRide(); }
    }
    setStep("approve");
  };
  const approved = async (tier: PayTier) => {
    const amount = purpose === "ticket" ? opt!.fareNow : purpose === "driver" ? pick!.price : pick!.price;
    p.setWallet(recordPayment(p.wallet, amount, tier));
    if (purpose === "ticket") return issueTicket(amount);
    if (purpose === "ride") return startRide();
    setLive((x) => (x ? { ...x, phase: "done" } : x));
    setStep("settle");
    setCaption(say(`₹${amount} ${live?.driver.name} ko bhej diye. Safar mubarak!`, `₹${amount} sent to ${live?.driver.name}. Have a great day!`));
  };
  const issueTicket = async (amount: number) => {
    const id = `BQ${Date.now().toString(36).toUpperCase()}`;
    const payload = `bolq|${id}|${opt!.legs.filter((l) => l.payNow).map((l) => l.line?.name ?? l.mode).join("+")}|${amount}|${pax}`;
    const qr = await QRCode.toDataURL(payload, { margin: 1, width: 720, color: { dark: "#0b0b0f", light: "#ffffff" } });
    const t: TripTicket = { id, at: Date.now(), from, to: to!, option: opt!, paid: amount, app: payApp, qr };
    setTicket(t); p.onTicket(t); setStep("ticket");
    track("ticket_paid", opt!.legs.find((l) => l.line)?.line?.network);
    setCaption(say(`Ticket ready. ₹${amount}, ek QR sab ${opt!.legs.filter((l) => l.payNow).length > 1 ? "trains" : "gates"} ke liye.`, `Your ticket is ready: ₹${amount}, one QR for every gate.`));
  };
  const startRide = () => {
    const kind = pick!.kind === "auto" ? "auto" : pick!.kind === "bike" ? "bike" : "cab";
    const d = makeDriver(kind, p.cityId);
    const n = d.name;
    approach.current = approachPath(from, kind);
    const first: Live = { phase: "coming", t: 0, told: [], updates: [], driver: { ...d, upi: `${n.split(" ")[0].toLowerCase()}.${pick!.app}@upi` } };
    liveRef.current = first;
    setLive(first);
    const id = `B${Date.now().toString(36)}`;
    bookingId.current = id;
    bookings.add({ id, app: pick!.app, kind, title: pick!.label, from, to: to!, pickupAt: new Date(Date.now() + pick!.eta * 60_000).toISOString(), bookedAt: new Date().toISOString(), fare: pick!.price, status: "booked", driver: d, told: ["booked"] });
    setStep("live");
    track("ride_booked", `${RIDE_APPS[pick!.app].name} ${kind}`);
    setCaption(update(`Book ho gaya! ${n}, ${d.vehicle}, ${d.plate}. ${pick!.eta} minute mein. OTP ${spokenOtp(d.otp)}. Main live batati rahungi.`, `Booked! ${n} in a ${d.vehicle}, ${d.plate}, is ${pick!.eta} minutes away. Your OTP is ${spokenOtp(d.otp)}. I'll keep you updated.`));
  };
  // A spoken update that also goes on the live timeline.
  const update = (hing: string, en: string) => {
    const show = say(hing, en);
    const at = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
    const cur = liveRef.current;
    if (cur) { const next = { ...cur, updates: [{ at, text: show }, ...cur.updates].slice(0, 6) }; liveRef.current = next; setLive(next); }
    setCaption(show);
    return show;
  };
  const tripPath = () => (opt?.legs.find((l) => l.mode !== "walk")?.path ?? opt?.legs[0]?.path ?? []);
  // Where the vehicle is right now, as a street name (real reverse geocoding of the point on the route).
  // A road reads "along X"; a landmark (an airport, a station) reads "near X". The same road twice reads "still on X".
  const lastStreet = useRef("");
  const streetAt = async (pt: [number, number] | undefined): Promise<{ name: string; road: boolean }> => {
    if (!pt) return { name: "", road: false };
    try { const g = await geo.reverse(pt[0], pt[1]); return { name: g?.name?.split(",")[0] ?? "", road: g?.kind === "here" }; } catch { return { name: "", road: false }; }
  };

  // Live tracking: the driver comes to the pickup, you board, Bolq rides along and tells you where you are.
  useEffect(() => {
    if (step !== "live") return;
    const id = setInterval(() => {
      const x = liveRef.current;
      if (!x || !pick) return;
      const first = x.driver.name.split(" ")[0];
      const once = (k: string) => { if (x.told.includes(k)) return false; x.told = [...x.told, k]; return true; };
      let next: Live = { ...x };
      if (x.phase === "coming") {
        const t = Math.min(1, x.t + 1 / 16);
        next = { ...next, t };
        if (t >= 0.5 && once("half")) {
          const left = Math.max(1, Math.round(pick.eta * (1 - t)));
          void streetAt(pointAt(approach.current, t)).then((st) => update(
            `${first} ${left} minute door hain${st.name ? (st.road ? `, ${st.name} se aa rahe hain` : `, ${st.name} ke paas`) : ""}.`,
            `${first} is ${left} minute${left > 1 ? "s" : ""} away${st.name ? (st.road ? `, coming along ${st.name}` : `, near ${st.name}`) : ""}.`));
        }
        if (t >= 1) {
          bookings.update(bookingId.current, { status: "arriving", told: ["booked", "arriving"] });
          next = { ...next, phase: "arrived", t: 0 };
          update(`${x.driver.name} pahunch gaye. ${x.driver.vehicle}, number ${x.driver.plate}. OTP hai ${spokenOtp(x.driver.otp)}.`, `${x.driver.name} is here. ${x.driver.vehicle}, number ${x.driver.plate}. Your OTP is ${spokenOtp(x.driver.otp)}.`);
        }
      } else if (x.phase === "arrived") {
        const t = x.t + 1 / 8;
        next = { ...next, t };
        if (t >= 0.4 && once("board")) update(
          `Baithne se pehle number plate ${x.driver.plate} check kar lijiye, phir ${first} ko OTP ${spokenOtp(x.driver.otp)} bataiye. Raste bhar main saath hoon.`,
          `Before you get in, check the plate says ${x.driver.plate}, then tell ${first} the OTP ${spokenOtp(x.driver.otp)}. I'll guide you all the way.`);
        if (t >= 1) {
          bookings.update(bookingId.current, { status: "ontrip" });
          next = { ...next, phase: "ontrip", t: 0 };
          update(`Safar shuru. ${to!.name} tak lagbhag ${pick.minutes} minute. Main batati rahungi.`, `Trip started. About ${pick.minutes} minutes to ${to!.name}. I'll tell you where we are.`);
        }
      } else if (x.phase === "ontrip") {
        const t = Math.min(1, x.t + 1 / 34);
        next = { ...next, t };
        for (const mark of [0.33, 0.66]) {
          if (t >= mark && once(`on${mark}`)) {
            const left = Math.max(1, Math.round(pick.minutes * (1 - t)));
            void streetAt(pointAt(tripPath(), t)).then((st) => {
              const again = st.name && st.name === lastStreet.current;
              lastStreet.current = st.name;
              const where = !st.name ? "" : !st.road ? `near ${st.name}` : again ? `still on ${st.name}` : `on ${st.name}`;
              const whereHi = !st.name ? "" : !st.road ? `${st.name} ke paas` : again ? `abhi bhi ${st.name} par` : `${st.name} par`;
              update(`${whereHi ? `Hum ${whereHi} hain. ` : ""}${to!.name} ${left} minute mein.`, `${where ? `We're ${where}. ` : ""}${left} minute${left > 1 ? "s" : ""} to ${to!.name}.`);
            });
          }
        }
        if (t >= 0.9 && once("soon")) update(`${to!.name} aane wala hai. Apna saamaan tayyar rakhiye.`, `${to!.name} is coming up. Keep your things ready.`);
        if (t >= 1) {
          clearInterval(id);
          bookings.update(bookingId.current, { status: "done" });
          track("ride_done");
          next = { ...next, phase: "done", t: 1 };
          if (payKind === "end") { setPurpose("driver"); setTimeout(() => setStep("settle"), 300); update(`Pahunch gaye. ${x.driver.name} ko ₹${pick.price} bhej doon?`, `You've arrived. Pay ${x.driver.name} ₹${pick.price}?`); }
          else { setTimeout(() => setStep("settle"), 300); update(`Pahunch gaye ${to!.name}. Safar mubarak!`, `You've arrived at ${to!.name}. Have a great day!`); }
        }
      }
      liveRef.current = { ...next, updates: liveRef.current?.updates ?? next.updates, told: x.told };
      setLive(liveRef.current);
    }, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const scheduleIt = () => {
    const road = opt!.legs.find((l) => l.mode !== "walk")!;
    scheduled.add({ id: `S${Date.now()}`, from, to: to!, when: when!, mode: opt!.title, label: opt!.title, price: opt!.fare });
    {
      const leg = road ?? opt!.legs[0];
      const kind = leg.mode === "auto" ? "auto" : leg.mode === "bike" ? "bike" : "cab";
      const qs = appQuotes(plan?.city ?? "India", leg.km, leg.min, `${from.lat.toFixed(3)}${to!.lon.toFixed(3)}`, [kind], new Date(when!))
        .filter((x) => p.linked.rideApps.includes(x.app)).sort((a, b) => a.price - b.price);
      const best = qs[0];
      bookings.add({ id: `S${Date.now().toString(36)}`, app: best?.app ?? "uber", kind, title: best?.label ?? opt!.title, from, to: to!, pickupAt: when!, bookedAt: new Date().toISOString(), fare: best?.price ?? opt!.fare, status: "scheduled", told: [] });
    }
    setStep("scheduled");
    setCaption(say(`Ho gaya. ${new Date(when!).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })} ko ${opt!.title} ${to!.name} ke liye book karungi, 15 minute pehle yaad dila dungi.`, `Scheduled: ${opt!.title} to ${to!.name} at ${new Date(when!).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })}. I'll book it and remind you 15 minutes before.`));
    void road;
  };
  const startGuide = () => { setGi(0); setStep("guide"); const s = steps(opt!)[0]; setCaption(say(s.say, s.say)); };

  // ---------- voice inside the trip ----------
  useEffect(() => {
    p.bindVoice((text: string) => {
      const t = text.toLowerCase();
      if (/^(nahi|no|cancel|ruko|band|stop)\b/.test(t) && ["approve", "pay"].includes(step)) { setStep("detail"); return true; }
      if (step === "options" || step === "detail") {
        const find = (k: string) => plan?.options.findIndex((o) => o.kind === k || o.title.toLowerCase().includes(k)) ?? -1;
        const m = /metro|train/.test(t) ? find("transit") : /\bcab|taxi|car\b/.test(t) ? find("cab") : /\bauto\b/.test(t) ? find("auto") : /bike/.test(t) ? find("bike") : /walk|paidal/.test(t) ? find("walk") : /sasta|cheap/.test(t) ? plan!.options.findIndex((o) => o.tags.includes("cheapest")) : /jaldi|fast/.test(t) ? plan!.options.findIndex((o) => o.tags.includes("fastest")) : -1;
        if (m >= 0) { setSel(m); setStep("detail"); const o = plan!.options[m]; setCaption(say(`${o.title}: ₹${o.fare}, ${o.min} minute. Book karun?`, `${o.title}: ₹${o.fare}, ${o.min} minutes. Book it?`)); return true; }
        if (/haan|yes|book|ok|theek|chalo/.test(t)) { book(); return true; }
        if (/steps|kaise|how/.test(t)) { setStep("detail"); return true; }
      }
      if (step === "compare" && pick) {
        const app = APP_IDS.find((a) => t.includes(RIDE_APPS[a].name.toLowerCase().split(" ")[0]));
        if (app) { const qq = ranked.find((x) => x.app === app); if (qq) { toRidePay(qq); return true; } }
        if (/haan|yes|book|ok|theek/.test(t)) { toRidePay(pick); return true; }
      }
      if (step === "pay") {
        if (/ride ke baad|baad mein|after|cash|end/.test(t)) { setPayKind("end"); setTimeout(pay, 50); return true; }
        if (/wallet|cash se|money/.test(t)) { setPayKind("wallet"); return true; }
        const u = (Object.keys(UPI_APPS) as UpiApp[]).find((a) => t.includes(UPI_APPS[a].name.toLowerCase().split(" ")[0]) || (a === "gpay" && /gpay|google/.test(t)));
        if (u) { setPayApp(u); setPayKind("upi"); return true; }
        if (/haan|yes|ok|pay/.test(t)) { pay(); return true; }
      }
      if (step === "guide" && /aage|next|kya karna|agla/.test(t)) { nextGuide(); return true; }
      return false;
    });
    return () => p.bindVoice(null);
  });

  const nextGuide = () => {
    const s = steps(opt!);
    const n = Math.min(s.length - 1, gi + 1);
    setGi(n);
    setCaption(say(s[n].say, s[n].say));
  };

  // ---------- map ----------
  const mapLegs: MapLeg[] = useMemo(() => {
    if (!plan) return [];
    if (step === "options") return plan.options.flatMap((o, i) => o.legs.map((l) => ({ coords: l.path, color: legColor(l), dashed: l.mode === "walk", dim: i !== sel })));
    return (opt?.legs ?? []).map((l, i) => ({ coords: l.path, color: legColor(l), dashed: l.mode === "walk", dim: step === "guide" && i !== guideLeg(opt!, gi) }));
  }, [plan, sel, step, gi, opt]);
  const pins: MapPin[] = [
    { ...from, kind: from.name === p.here.name ? "you" : "from", label: step === "where" ? undefined : from.name },
    ...(to ? [{ ...to, kind: "to" as const, label: to.name }] : []),
    ...((opt?.legs ?? []).filter((l) => l.line).flatMap((l) => [{ lat: l.from.lat, lon: l.from.lon, kind: "change" as const, color: l.line!.color, label: l.from.name }])),
  ];
  const vIcon = pick?.kind === "auto" ? "auto" : pick?.kind === "bike" ? "bike" : "cab";
  const vPath = live?.phase === "coming" ? approach.current : live?.phase === "ontrip" || live?.phase === "done" ? tripPath() : [];
  const vPt = step === "live" && live ? (live.phase === "arrived" ? [from.lat, from.lon] as [number, number] : pointAt(vPath, live.t)) : undefined;
  const vLabel = !live || !pick ? "" : live.phase === "coming" ? `${Math.max(1, Math.round(pick.eta * (1 - live.t)))} min` : live.phase === "arrived" ? "Here" : live.phase === "ontrip" ? `${Math.max(1, Math.round(pick.minutes * (1 - live.t)))} min to drop` : "";
  const vehicle = vPt ? { lat: vPt[0], lon: vPt[1], icon: vIcon, label: vLabel, heading: headingAt(vPath, live!.t) } : null;
  // while the driver comes, draw their way to you as a dashed line
  const liveLegs: MapLeg[] = step === "live" && live?.phase === "coming" ? [{ coords: approach.current.slice(Math.floor(live.t * (approach.current.length - 1))), color: "#7c5cff", dashed: true }] : [];

  const sheetTall = ["compare", "pay", "approve", "ticket", "scheduled"].includes(step);

  return (
    <section className="trip" aria-label="Plan a trip">
      <div className={`trip-map ${sheetTall ? "short" : ""}`}>
        <RealMap center={[from.lat, from.lon]} zoom={14} legs={[...mapLegs, ...liveLegs]} pins={pins} vehicle={vehicle} follow={step === "live" && live?.phase !== "done"} fit={step !== "live"} tilt={step === "live" || step === "guide"} padding={{ top: 90, bottom: 40, left: 40, right: 40 }} />
        <div className="trip-top">
          <BackButton onClick={() => {
            const back: Partial<Record<Step, Step>> = { options: "where", detail: "options", compare: "detail", pay: pick ? "compare" : "detail", approve: "pay", guide: "detail", ticket: "detail", scheduled: "detail" };
            const b = back[step];
            if (!b || (b === "where" && p.ask?.to && false)) return p.onClose();
            setStep(b);
          }} />
          {step !== "where" && to && (
            <button className="trip-fromto glass" onClick={() => setStep("where")}>
              <span className="dot a" /><b>{from.name === p.here.name ? "Your location" : from.name}</b>
              <Icon name="chevron" size={14} />
              <span className="dot b" /><b>{to.name}</b>
            </button>
          )}
        </div>
      </div>

      <div className={`trip-sheet ${sheetTall ? "tall" : ""}`}>
        <div className="grabber" />
        {caption && step !== "where" && <p className="trip-caption"><OrbGlyph size={18} live /> <span className="grow">{caption}</span><button className="replay-btn" onClick={() => speak(caption, TT_LANG(L), p.rate)} aria-label="Say it again"><Icon name="volume" size={16} /></button></p>}

        {step === "where" && (
          <div className="stagger">
            <div className="where-box glass">
              <button className={`where-row ${field === "from" ? "on" : ""}`} onClick={() => { setField("from"); setQ(""); }}>
                <span className="dot a" /><span className="grow"><small>From</small><b>{from.name === p.here.name ? `Your location · ${p.here.name}` : from.name}</b></span>
              </button>
              <div className="where-line" />
              <label className={`where-row ${field === "to" ? "on" : ""}`}>
                <span className="dot b" />
                <span className="grow"><small>{field === "from" ? "Search a start point" : "Where to?"}</small>
                  <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={field === "from" ? "Station, area or landmark" : to?.name ?? "Search any place in India"} aria-label="Search place" />
                </span>
              </label>
            </div>
            <div className="when-row">
              <button className={`pill sm ${!when ? "on" : ""}`} onClick={() => setWhen(undefined)}><Icon name="clock" size={13} /> Leave now</button>
              <button className={`pill sm ${when ? "on" : ""}`} onClick={() => setPicker(true)}><Icon name="clock" size={13} /> {when ? whenLabel(when) : "Schedule"}</button>
              <button className={`pill sm ${ret ? "on" : ""}`} onClick={() => setRet(!ret)} aria-pressed={ret}><Icon name="refresh" size={13} /> Return too</button>
              <span className="pax"><button onClick={() => setPax(Math.max(1, pax - 1))} aria-label="Fewer people">−</button><Icon name="users" size={14} />{pax}<button onClick={() => setPax(Math.min(6, pax + 1))} aria-label="More people">+</button></span>
            </div>
            {(results.length ? results : suggestions(p.here, p.cityId)).map((r, i) => (
              <button key={`${r.name}${i}`} className="place-row" onClick={() => choosePlace(r)}>
                <span className="place-ic">{"why" in r ? <Art3D name={(r as { icon: Art }).icon} size="xs" /> : <Icon name="pin" size={18} />}</span>
                <span className="grow"><b>{r.name}</b><small>{"why" in r ? `${(r as { why: string }).why} · ${r.sub}` : r.sub}</small></span>
                <Icon name="chevron" size={16} />
              </button>
            ))}
            {!results.length && <p className="hint">Or just say it: <b>“Whitefield jaana hai”</b>, <b>“kal subah 8 baje airport cab”</b></p>}
          </div>
        )}

        {step === "options" && (
          <div>
            <div className="row" style={{ justifyContent: "space-between", margin: "2px 2px 10px" }}>
              <b style={{ fontSize: 17 }}>{busy ? "Finding every way…" : `${plan?.options.length ?? 0} ways to go`}</b>
              <span className="muted" style={{ fontSize: 12.5, fontWeight: 700 }}>{when ? `Leave ${new Date(when).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })}` : "Leave now"} · {pax} {pax > 1 ? "people" : "person"}</span>
            </div>
            {busy && <div className="opt-skel"><i /><i /><i /></div>}
            {err && <p className="err">{err}</p>}
            <div className="stagger">
              {plan?.options.map((o, i) => (
                <button key={o.id} className={`opt ${i === sel ? "on" : ""}`} onClick={() => { if (i === sel) setStep("detail"); else setSel(i); }}>
                  <div className="opt-chain">
                    {o.legs.filter((l) => !(l.mode === "walk" && l.min < 3) || o.legs.length === 1).map((l, k) => (
                      <span key={k} className="chain-item">{k > 0 && <Icon name="chevron" size={12} />}<Art3D name={ART[l.mode]} size="xs" />{l.line && <i className="line-chip" style={{ background: l.line.color }}>{l.line.ref || l.line.name.split(" ")[0]}</i>}</span>
                    ))}
                  </div>
                  <div className="opt-main">
                    <span className="grow"><b>{o.title}</b><small>{hhmm(o.departAt)} → {hhmm(o.arriveAt)}{o.walkMin ? ` · ${o.walkMin} min walk` : ""}</small></span>
                    <span className="opt-price"><b>₹{o.fare}</b><small>{o.min} min</small></span>
                  </div>
                  <div className="opt-tags">
                    {o.tags.includes("best") && <span className="tag royal"><Icon name="crown" size={11} /> Best</span>}
                    {o.tags.includes("cheapest") && <span className="tag good">Cheapest</span>}
                    {o.tags.includes("fastest") && <span className="tag">Fastest</span>}
                    {o.tags.includes("least_walk") && <span className="tag">Least walking</span>}
                    {o.discount && <span className="tag good">{o.discount.pct}% {o.discount.label} discount · saved ₹{o.discount.saved}</span>}
                    {o.fareNow > 0 && o.fareLater > 0 && <span className="tag">₹{o.fareNow} now · ₹{o.fareLater} on the way</span>}
                  </div>
                </button>
              ))}
            </div>
            {plan && <p className="hint">Routes: real roads and every metro and suburban line in India · fares from city tariffs</p>}
          </div>
        )}

        {step === "detail" && opt && (
          <div className="stagger">
            <div className="trip-head">
              <div><h3>{opt.title}</h3><div className="muted" style={{ fontSize: 13, fontWeight: 600, marginTop: 4 }}>{hhmm(opt.departAt)} → {hhmm(opt.arriveAt)} · {opt.min} min</div></div>
              <div className="price"><b>₹{opt.fare}</b>{opt.fareLater > 0 && opt.fareNow > 0 && <s>₹{opt.fareNow} now</s>}</div>
            </div>
            <Steps opt={opt} onCompare={(l) => compare(l)} />
            <div className="split">
              <div className="glass"><small>Pay now · one QR</small><b>₹{opt.fareNow}</b><small>{opt.fareNow ? "Metro / train via ONDC" : "Nothing upfront"}</small></div>
              <div className="glass"><small>On the way</small><b>₹{opt.fareLater}</b><small>{opt.fareLater ? "Auto / cab, paid after the ride" : "No rides to pay"}</small></div>
            </div>
            <button className="cta" onClick={book}>
              <span className="cta-orb"><OrbGlyph size={34} live /></span>
              <span className="grow"><b>{when && opt.kind !== "transit" ? "Schedule this trip" : opt.kind === "transit" ? `Get ticket · ₹${opt.fareNow}` : opt.kind === "walk" ? "Start walking guide" : `Compare & book ${opt.title.toLowerCase()}`}</b><small>or say “haan, book karo”</small></span>
              <Icon name="chevron" size={20} />
            </button>
          </div>
        )}

        {step === "compare" && (
          <div className="stagger">
            <div className="orchestrator"><OrbGlyph size={30} live /><span className="grow"><b>Bolq agents</b><small> {agentsDone < 4 ? "checking every app in parallel…" : `${quotes.length} offers from 4 apps`}</small></span></div>
            {APP_IDS.map((a, i) => {
              const best = ranked.filter((x) => x.app === a)[0];
              const done = i < agentsDone;
              return (
                <button key={a} className={`offer ${pick?.app === a ? "best" : ""} ${done ? "" : "loading"}`} disabled={!done || !best} onClick={() => { if (best) { setPick(best); } }}>
                  <AppTile app={a} size="sm" />
                  <span className="grow"><b>{best?.label ?? RIDE_APPS[a].name}</b><small>{done ? (best ? `${best.eta} min away${best.surge > 1 ? ` · surge ×${best.surge}` : ""}${RIDE_APPS[a].ondc ? " · ONDC, zero commission" : ""}` : "not available here") : "opening app, reading fares…"}</small></span>
                  <span className="p">{done && best ? <b>₹{best.price}</b> : <span className="spinner" />}</span>
                  {!done && <span className="scan" />}
                </button>
              );
            })}
            {pick && agentsDone >= 4 && (
              <button className="cta" onClick={() => toRidePay(pick)}>
                <span className="cta-orb"><OrbGlyph size={34} live /></span>
                <span className="grow"><b>Book {pick.label} · ₹{pick.price}</b><small>or say “{RIDE_APPS[pick.app].name.split(" ")[0]} wala” / “haan”</small></span>
                <Icon name="chevron" size={20} />
              </button>
            )}
          </div>
        )}

        {step === "pay" && (
          <div className="stagger">
            <h3 className="sheet-title">How should Bolq pay?</h3>
            <p className="muted" style={{ margin: "0 0 12px", fontSize: 13.5 }}>Pre-selected from what you set up. Say “PhonePe se”, “wallet se” or “ride ke baad”.</p>
            <div className="methods">
              {p.linked.upi.map((u) => (
                <button key={u} className={`method ${payKind === "upi" && payApp === u ? "on" : ""}`} onClick={() => { setPayKind("upi"); setPayApp(u); }}>
                  <UpiTile app={u} size="sm" /><span><b>{UPI_APPS[u].name}</b><small>{purpose === "ticket" ? "Pay now · UPI" : "Pay now · UPI"} · {u === p.linked.primaryUpi ? "your main app" : "linked"}</small></span>{payKind === "upi" && payApp === u && <Icon name="check" />}
                </button>
              ))}
              {purpose === "ride" && pick && RIDE_APPS[pick.app].wallet && (
                <button className={`method ${payKind === "wallet" ? "on" : ""}`} onClick={() => setPayKind("wallet")}>
                  <AppTile app={pick.app} size="sm" /><span><b>{RIDE_APPS[pick.app].wallet}</b><small>Balance ₹{p.linked.wallets[pick.app] ?? 0}{(p.linked.wallets[pick.app] ?? 0) < pick.price ? " · not enough, UPI tops up" : ""}</small></span>{payKind === "wallet" && <Icon name="check" />}
                </button>
              )}
              {purpose === "ride" && (
                <button className={`method ${payKind === "end" ? "on" : ""}`} onClick={() => setPayKind("end")}>
                  <Art3D name="ticket" size="sm" /><span><b>After the ride</b><small>Bolq pays the driver's UPI QR with {UPI_APPS[payApp].name}</small></span>{payKind === "end" && <Icon name="check" />}
                </button>
              )}
            </div>
            <button className="cta" onClick={pay}>
              <span className="cta-orb"><OrbGlyph size={34} live /></span>
              <span className="grow"><b>{payKind === "end" && purpose === "ride" ? "Book now, pay at drop" : `Pay ₹${purpose === "ticket" ? opt!.fareNow : pick!.price}`}</b><small>{UPI_APPS[payApp].name} · tiered voice approval</small></span>
              <Icon name="chevron" size={20} />
            </button>
          </div>
        )}

        {step === "approve" && (
          <Approve
            amount={purpose === "ticket" ? opt!.fareNow : pick!.price}
            payee={purpose === "ticket" ? (opt!.legs.find((l) => l.line)?.line?.network || "Metro ticket (ONDC)") : purpose === "driver" ? live!.driver.name : RIDE_APPS[pick!.app].name}
            note={purpose === "ticket" ? `${from.name} → ${to!.name}` : purpose === "driver" ? live!.driver.upi : pick!.label}
            app={payApp} tier={decideTier(purpose === "ticket" ? opt!.fareNow : pick!.price, p.wallet).tier} onDone={approved} onCancel={() => setStep(purpose === "driver" ? "settle" : "pay")}
          />
        )}

        {step === "live" && live && pick && (
          <div className="stagger">
            <div className="glass edge" style={{ padding: 14 }}>
              <div className="row"><AppTile app={pick.app} size="sm" /><span className="grow"><small className="muted" style={{ fontWeight: 700 }}>{pick.label}</small><b style={{ display: "block", fontSize: 17 }}>{live.phase === "coming" ? `${live.driver.name.split(" ")[0]} arrives in ${Math.max(1, Math.round(pick.eta * (1 - live.t)))} min` : live.phase === "arrived" ? "Your ride is here" : `${Math.max(1, Math.round(pick.minutes * (1 - live.t)))} min to ${to!.name}`}</b></span></div>
              <div className="phases">{["coming", "arrived", "ontrip", "done"].map((ph, i) => <i key={ph} className={["coming", "arrived", "ontrip", "done"].indexOf(live.phase) > i ? "done" : live.phase === ph ? "cur" : ""} />)}</div>
            </div>
            <div className="glass" style={{ marginTop: 10 }}>
              <div className="driver"><span className="avatar">{live.driver.name[0]}</span><span><b>{live.driver.name}</b><br /><small className="muted">{live.driver.vehicle} · ★ {live.driver.rating}</small><br /><b style={{ fontSize: 14 }}>{live.driver.plate}</b></span><span className="otp">{live.driver.otp.split("").map((d, i) => <i key={i}>{d}</i>)}</span></div>
            </div>
            {live.updates.length > 0 && (
              <ol className="live-updates" aria-label="Live updates">
                {live.updates.map((u, i) => <li key={u.at + i} className={i === 0 ? "now" : ""}><time>{u.at}</time><span>{u.text}</span></li>)}
              </ol>
            )}
            <p className="hint">{payKind === "end" ? `Pay at drop: ${UPI_APPS[payApp].name} → driver's QR` : "Paid"} · ask “where's my driver?” or “OTP?”</p>
          </div>
        )}

        {step === "settle" && live && pick && (
          <div className="stagger" style={{ textAlign: "center" }}>
            {live.phase === "done" && purpose === "driver" && !caption.includes("sent") && !caption.includes("bhej diye") ? (
              <>
                <h3 className="sheet-title">Pay {live.driver.name}</h3>
                <DriverQr link={upiLink(live.driver.upi, live.driver.name, pick.price, `Bolq ride ${pick.label}`)} />
                <p className="muted" style={{ fontSize: 13 }}>{live.driver.upi} · ₹{pick.price}</p>
                <button className="cta" onClick={() => setStep("approve")}><span className="cta-orb"><OrbGlyph size={34} live /></span><span className="grow"><b>Pay ₹{pick.price} with {UPI_APPS[payApp].name}</b><small>or say “haan”</small></span><Icon name="chevron" size={20} /></button>
              </>
            ) : (
              <>
                <div className="paid-check"><Icon name="check" size={46} stroke={3} /><Burst /></div>
                <h3 className="sheet-title">You've arrived</h3>
                <p className="muted">{to!.name} · ₹{pick.price} · {pick.label}</p>
                <button className="btn" onClick={p.onClose}>Done</button>
              </>
            )}
          </div>
        )}

        {step === "ticket" && ticket && (
          <div className="stagger" style={{ textAlign: "center" }}>
            <span className="tag good" style={{ margin: "0 auto" }}><Icon name="check" size={12} /> Paid ₹{ticket.paid} · {UPI_APPS[ticket.app].name}</span>
            <h3 className="sheet-title" style={{ marginTop: 10 }}>{from.name} → {to!.name}</h3>
            <div className="tk-qr"><img src={ticket.qr} alt="Ticket QR" /></div>
            <p className="muted" style={{ fontSize: 13 }}>One QR for {opt!.legs.filter((l) => l.payNow).map((l) => l.line?.name).join(" + ")} · issued via ONDC · {ticket.id}</p>
            <button className="cta" onClick={startGuide}><span className="cta-orb"><OrbGlyph size={34} live /></span><span className="grow"><b>Start journey guide</b><small>Bolq tells you every step</small></span><Icon name="chevron" size={20} /></button>
          </div>
        )}

        {step === "scheduled" && (
          <div className="stagger" style={{ textAlign: "center" }}>
            <div className="paid-check" style={{ background: "radial-gradient(circle at 35% 30%, #e6dcff, #9c5bff 60%, #5b2bd6)" }}><Icon name="clock" size={44} stroke={2.6} /></div>
            <h3 className="sheet-title">Scheduled</h3>
            <p className="muted">{opt?.title} · {to?.name}<br />{when && new Date(when).toLocaleString("en-IN", { weekday: "long", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</p>
            <button className="btn" onClick={p.onClose}>Done</button>
          </div>
        )}

        {step === "guide" && opt && (
          <Guide opt={opt} i={gi} onNext={nextGuide} onDone={p.onClose} />
        )}
      </div>
      {picker && <WhenPicker value={when} onClose={() => setPicker(false)} onPick={(w) => { setWhen(w); setPicker(false); if (to) runPlan(from, to, w); }} />}
    </section>
  );
}

function DriverQr({ link }: { link: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => { QRCode.toDataURL(link, { margin: 1, width: 720, color: { dark: "#0b0b0f", light: "#ffffff" } }).then(setSrc); }, [link]);
  return <div className="upi-qr">{src && <img src={src} alt="Driver's UPI QR" />}</div>;
}

const legColor = (l: TLeg) => l.line?.color ?? MODE_COLOR[l.mode];

interface Live {
  phase: "coming" | "arrived" | "ontrip" | "done"; t: number; told: string[];
  updates: { at: string; text: string }[];
  driver: { name: string; vehicle: string; plate: string; otp: string; upi: string; rating: number };
}
/** A point part-way along a path (t = 0…1), interpolated between vertices so the vehicle glides. */
function pointAt(path: [number, number][], t: number): [number, number] | undefined {
  if (!path.length) return undefined;
  if (path.length === 1) return path[0];
  const f = Math.max(0, Math.min(1, t)) * (path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(f)), r = f - i;
  return [path[i][0] + (path[i + 1][0] - path[i][0]) * r, path[i][1] + (path[i + 1][1] - path[i][1]) * r];
}
function headingAt(path: [number, number][], t: number): number | undefined {
  const a = pointAt(path, Math.max(0, t - 0.03)), b = pointAt(path, Math.min(1, t + 0.03));
  if (!a || !b || (a[0] === b[0] && a[1] === b[1])) return undefined;
  return (Math.atan2((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), b[0] - a[0]) * 180) / Math.PI;
}
/** The driver's way to the pickup: a few city blocks away, turning a couple of corners. */
function approachPath(at: GeoPoint, kind: string): [number, number][] {
  const d = kind === "bike" ? 0.006 : 0.009;
  const pts: [number, number][] = [[at.lat + d, at.lon - d * 0.8], [at.lat + d, at.lon - d * 0.25], [at.lat + d * 0.35, at.lon - d * 0.2], [at.lat + d * 0.3, at.lon], [at.lat, at.lon]];
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 8; k++) out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * (k / 8), pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (k / 8)]);
  out.push(pts[pts.length - 1]);
  return out;
}

// ---------- steps ----------
interface StepLine { title: string; detail: string; say: string; leg: number; mode: TMode; color: string }
function steps(o: TOption): StepLine[] {
  const out: StepLine[] = [];
  o.legs.forEach((l, i) => {
    const color = legColor(l);
    if (l.mode === "walk") out.push({ leg: i, mode: l.mode, color, title: `Walk to ${l.to.name}`, detail: `${Math.round(l.km * 1000)} m · about ${l.min} min`, say: `${l.to.name} tak paidal chaliye, lagbhag ${l.min} minute.` });
    else if (l.line) {
      out.push({ leg: i, mode: l.mode, color, title: `Board ${l.line.name} at ${l.from.name}`, detail: `Platform towards ${l.line.towards} · every ${l.waitMin} min`, say: `${l.from.name} se ${l.line.name}, ${l.line.towards} ki taraf wali ${l.mode === "metro" ? "metro" : "train"} pakadiye.` });
      out.push({ leg: i, mode: l.mode, color, title: `Ride ${l.line.stations.length - 1} stops to ${l.to.name}`, detail: `${l.min} min · via ${l.line.stations.slice(1, -1).slice(0, 3).join(", ")}${l.line.stations.length > 5 ? "…" : ""}`, say: `${l.line.stations.length - 1} station baad ${l.to.name} par utariye.` });
    } else out.push({ leg: i, mode: l.mode, color, title: `${MODE_NAME[l.mode]} to ${l.to.name}`, detail: `${l.km.toFixed(1)} km · ${l.min} min · ~₹${l.fare}${l.waitMin ? ` · pickup in ~${l.waitMin} min` : ""}`, say: `${l.to.name} ke liye ${MODE_NAME[l.mode]} lijiye, lagbhag ${l.fare} rupaye.` });
  });
  out.push({ leg: o.legs.length - 1, mode: "walk", color: "#ff4f9a", title: "Arrive", detail: `${hhmm(o.arriveAt)} · ${o.min} min in all`, say: "Aap pahunch gaye. Safar mubarak!" });
  return out;
}
const guideLeg = (o: TOption, i: number) => steps(o)[i]?.leg ?? 0;

function Steps({ opt, onCompare }: { opt: TOption; onCompare: (l: TLeg) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="tsteps">
      {opt.legs.map((l, i) => (
        <div key={i} className="tstep" style={{ ["--lc" as string]: legColor(l) }}>
          <Art3D name={ART[l.mode]} size="sm" />
          <div className="grow">
            <b>{l.line ? `${l.line.name}` : l.mode === "walk" ? `Walk to ${l.to.name}` : `${MODE_NAME[l.mode]} to ${l.to.name}`}</b>
            <small>
              {l.line ? `Board at ${l.from.name} · towards ${l.line.towards} · ${l.line.stations.length - 1} stops · get down at ${l.to.name}` : l.mode === "walk" ? `${Math.round(l.km * 1000)} m · ${l.min} min` : `${l.km.toFixed(1)} km · ${l.min} min · pickup ~${l.waitMin ?? 3} min`}
            </small>
            {l.line && (
              <button className="linkish" onClick={() => setOpen(open === i ? null : i)}>{open === i ? "Hide stations" : `Show ${l.line.stations.length} stations`}</button>
            )}
            {open === i && l.line && <ol className="stations">{l.line.stations.map((s, k) => <li key={k} className={k === 0 || k === l.line!.stations.length - 1 ? "end" : ""}>{s}</li>)}</ol>}
            {(l.mode === "auto" || l.mode === "cab" || l.mode === "bike") && opt.legs.length > 1 && <button className="pill sm" style={{ marginTop: 8 }} onClick={() => onCompare(l)}>Compare apps for this {MODE_NAME[l.mode].toLowerCase()}</button>}
          </div>
          <div className="tstep-r"><b>{l.fare ? `₹${l.fare}` : l.payNow ? "incl." : "free"}</b><small>{l.min} min</small></div>
        </div>
      ))}
      <div className="tstep end"><span className="end-pin" /><div className="grow"><b>Arrive {hhmm(opt.arriveAt)}</b><small>{opt.legs[opt.legs.length - 1].to.name}</small></div></div>
    </div>
  );
}

function Guide({ opt, i, onNext, onDone }: { opt: TOption; i: number; onNext: () => void; onDone: () => void }) {
  const s = steps(opt);
  const cur = s[i];
  const last = i >= s.length - 1;
  return (
    <div className="stagger">
      <div className="guide-now glass edge" style={{ ["--lc" as string]: cur.color }}>
        <Art3D name={ART[cur.mode]} size="md" />
        <div className="grow"><small className="muted" style={{ fontWeight: 700 }}>Step {i + 1} of {s.length}</small><b>{cur.title}</b><span>{cur.detail}</span></div>
      </div>
      <div className="guide-track">{s.map((x, k) => <i key={k} className={k < i ? "done" : k === i ? "cur" : ""} style={{ ["--lc" as string]: x.color }} />)}</div>
      {s[i + 1] && <p className="hint">Next: <b>{s[i + 1].title}</b></p>}
      <button className="cta" onClick={last ? onDone : onNext}><span className="cta-orb"><OrbGlyph size={34} live /></span><span className="grow"><b>{last ? "Finish" : "Next step"}</b><small>or ask “aage kya karna hai?”</small></span><Icon name="chevron" size={20} /></button>
    </div>
  );
}
