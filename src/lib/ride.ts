// Ride mode: follows the booked trip stop by stop, announces changes ("Gandhi Nagar aa gaya,
// ab metro lijiye") and answers "agla station kaunsa hai?", "auto kahan milega?", "kitna time?".
// The prototype simulates movement (fast "demo speed", or real-time by the plan's minutes).

import { useCallback, useEffect, useRef, useState } from "react";
import { guide } from "../../shared/guide";
import { say, type Line } from "../../shared/i18n";
import type { Intent, LangCode, Mode, Names, Ticket } from "../../shared/types";
import { speak } from "./speech";

export interface RideStop { name: Names; mode: Mode; at: number; change?: Mode; end?: boolean; leg: number }
export interface RideState { ticket: Ticket; stops: RideStop[]; idx: number; startedAt: number; done: boolean }

export function buildStops(t: Ticket): RideStop[] {
  const { legs, from, to } = t.plan;
  const out: RideStop[] = [{ name: from, mode: legs[0]?.mode ?? "walk", at: 0, change: legs[0]?.mode, leg: 0 }];
  let cum = 0;
  legs.forEach((leg, i) => {
    const pts = leg.stops && leg.stops.length > 1 ? leg.stops.slice(1) : [leg.to];
    const per = leg.minutes / pts.length;
    pts.forEach((name, k) => {
      cum += per;
      const last = k === pts.length - 1;
      out.push({ name, mode: leg.mode, at: Math.round(cum), change: last ? legs[i + 1]?.mode : undefined, leg: last && legs[i + 1] ? i + 1 : i });
    });
  });
  const end = out[out.length - 1];
  end.end = true;
  end.name = to;
  // Drop duplicate consecutive names (e.g. walk 0 km to the bus stop).
  return out.filter((s, i) => i === 0 || s.name.en !== out[i - 1].name.en || s.end);
}

export function useRide(opts: { demoSpeed: boolean; rate: number; lang: () => LangCode }) {
  const [ride, setRide] = useState<RideState | null>(null);
  const [msg, setMsg] = useState<Line | null>(null);
  const o = useRef(opts);
  o.current = opts;
  const rideRef = useRef(ride);
  rideRef.current = ride;

  const announce = useCallback((line: Line) => {
    setMsg(line);
    speak(line.say, line.ttsLang, o.current.rate);
  }, []);

  const start = useCallback((ticket: Ticket) => {
    const stops = buildStops(ticket);
    setRide({ ticket, stops, idx: 0, startedAt: Date.now(), done: false });
    setMsg(null);
  }, []);

  const stop = useCallback(() => { setRide(null); setMsg(null); }, []);

  // Advance along the route.
  useEffect(() => {
    if (!ride || ride.done) return;
    const tick = () => {
      const r = rideRef.current;
      if (!r || r.done) return;
      let idx = r.idx;
      if (o.current.demoSpeed) idx = Math.min(r.stops.length - 1, r.idx + 1);
      else {
        const mins = (Date.now() - r.startedAt) / 60000;
        while (idx < r.stops.length - 1 && r.stops[idx + 1].at <= mins) idx++;
      }
      if (idx === r.idx) return;
      const s = r.stops[idx];
      const L = o.current.lang();
      if (s.end) announce(say.arrived(L, s.name));
      else if (s.change && s.change !== s.mode) announce(say.changeHere(L, s.name, s.change));
      setRide({ ...r, idx, done: Boolean(s.end) });
    };
    const id = setInterval(tick, o.current.demoSpeed ? 4500 : 15000);
    return () => clearInterval(id);
  }, [ride?.ticket.orderId, ride?.done, announce]);

  const answer = useCallback((intent: Intent, L: LangCode): Line | null => {
    const r = rideRef.current;
    if (!r) return null;
    const cur = r.stops[r.idx];
    let line: Line;
    if (intent === "next_station") {
      const next = r.stops[r.idx + 1];
      line = next ? say.nextStation(L, next.name, Math.max(1, next.at - cur.at)) : say.arrived(L, cur.name);
    } else if (intent === "auto_where") {
      const legs = r.ticket.plan.legs;
      const ai = legs.findIndex((l) => l.mode === "auto");
      if (ai < 0) line = say.autoNotNeeded(L);
      else {
        const prev = legs[ai - 1];
        line = say.autoWhere(L, legs[ai].from, prev?.autoGate ?? 1);
      }
    } else if (intent === "time_left") {
      const total = r.stops[r.stops.length - 1].at;
      line = say.timeLeft(L, Math.max(1, total - cur.at));
    } else if (intent === "next_step") {
      const steps = guide(r.ticket.plan, L);
      const st = steps[Math.min(steps.length - 1, cur.leg)];
      line = { show: `${st.title}. ${st.detail}`, say: st.say, ttsLang: L === "en" ? "en-IN" : L === "ta" ? "ta-IN" : L === "te" ? "te-IN" : "hi-IN" };
    } else return null;
    setMsg(line);
    return line;
  }, []);

  const ask = useCallback((intent: Intent) => {
    const line = answer(intent, o.current.lang());
    if (line) speak(line.say, line.ttsLang, o.current.rate);
  }, [answer]);

  return { ride, msg, start, stop, answer, ask };
}

export type Ride = ReturnType<typeof useRide>;
