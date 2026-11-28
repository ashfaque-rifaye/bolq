// Trip history Bolq reads from the ride apps you link (Uber, Ola, Rapido, Namma Yatri trip
// history) plus Bolq's own bookings. Used to suggest "the usual" when you start talking.
import type { AppId } from "../../shared/rides";
import type { GeoPoint } from "../../shared/trip";
import { bookings } from "./bookings";

export interface PastTrip {
  app: AppId | "metro";
  kind: "cab" | "auto" | "bike" | "metro";
  to: GeoPoint;
  /** weekdays it usually happens on (0 = Sunday) */
  days: number[];
  hour: number;
  fare: number;
  count: number;
  label: string;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const SEED: Record<string, PastTrip[]> = {
  chennai: [
    { app: "rapido", kind: "bike", to: { name: "Tidel Park", sub: "Taramani, Chennai", lat: 12.9894, lon: 80.2486 }, days: WEEKDAYS, hour: 9, fare: 96, count: 31, label: "Office" },
    { app: "nammayatri", kind: "auto", to: { name: "Egmore", sub: "Chennai", lat: 13.0732, lon: 80.2609 }, days: WEEKDAYS, hour: 19, fare: 140, count: 24, label: "Home" },
    { app: "uber", kind: "cab", to: { name: "Phoenix Marketcity", sub: "Velachery, Chennai", lat: 12.9915, lon: 80.2167 }, days: [6, 0], hour: 18, fare: 260, count: 7, label: "Weekends" },
    { app: "metro", kind: "metro", to: { name: "Chennai International Airport", sub: "Meenambakkam, Chennai", lat: 12.9941, lon: 80.1709 }, days: [5, 0], hour: 6, fare: 50, count: 5, label: "Airport" },
  ],
  bengaluru: [
    { app: "nammayatri", kind: "auto", to: { name: "Google Ananta campus", sub: "Mahadevapura, Bengaluru", lat: 12.9828, lon: 77.6917 }, days: WEEKDAYS, hour: 9, fare: 180, count: 28, label: "Office" },
    { app: "rapido", kind: "bike", to: { name: "Indiranagar", sub: "Bengaluru", lat: 12.9719, lon: 77.6412 }, days: WEEKDAYS, hour: 19, fare: 85, count: 19, label: "Home" },
    { app: "uber", kind: "cab", to: { name: "Kempegowda International Airport", sub: "Devanahalli, Bengaluru", lat: 13.1986, lon: 77.7066 }, days: [5, 0], hour: 5, fare: 980, count: 6, label: "Airport" },
    { app: "metro", kind: "metro", to: { name: "MG Road", sub: "Bengaluru", lat: 12.9756, lon: 77.6066 }, days: [6], hour: 17, fare: 40, count: 9, label: "Weekends" },
  ],
  delhi: [
    { app: "metro", kind: "metro", to: { name: "Cyber City", sub: "Gurugram", lat: 28.4950, lon: 77.0895 }, days: WEEKDAYS, hour: 9, fare: 60, count: 33, label: "Office" },
    { app: "ola", kind: "auto", to: { name: "Rajiv Chowk", sub: "Connaught Place, New Delhi", lat: 28.6328, lon: 77.2197 }, days: WEEKDAYS, hour: 19, fare: 120, count: 21, label: "Home" },
    { app: "uber", kind: "cab", to: { name: "Indira Gandhi International Airport T3", sub: "New Delhi", lat: 28.5562, lon: 77.087 }, days: [5, 0], hour: 6, fare: 540, count: 8, label: "Airport" },
    { app: "rapido", kind: "bike", to: { name: "Hauz Khas", sub: "South Delhi", lat: 28.5494, lon: 77.2001 }, days: [6], hour: 18, fare: 70, count: 6, label: "Weekends" },
  ],
};

/** Your trips, from the apps you linked (and what Bolq booked for you). */
export function history(cityId: string, linkedApps: string[]): PastTrip[] {
  const seed = (SEED[cityId] ?? SEED.bengaluru).filter((t) => t.app === "metro" || linkedApps.includes(t.app));
  const own = bookings.list().filter((b) => b.status === "done").slice(0, 10).map<PastTrip>((b) => {
    const d = new Date(b.pickupAt);
    return { app: b.app, kind: b.kind, to: b.to, days: [d.getDay()], hour: d.getHours(), fare: b.fare, count: 1, label: "Booked with Bolq" };
  });
  return [...own, ...seed];
}

export interface Pick { trip: PastTrip; why: string; score: number }

/** The most likely trips right now: same weekday, close to the usual hour, and frequent. */
export function picks(cityId: string, linkedApps: string[], here?: GeoPoint, now = new Date()): Pick[] {
  const day = now.getDay(), hr = now.getHours() + now.getMinutes() / 60;
  return history(cityId, linkedApps)
    .filter((t) => !here || Math.abs(t.to.lat - here.lat) + Math.abs(t.to.lon - here.lon) > 0.01)
    .map((t) => {
      const gap = Math.min(Math.abs(t.hour - hr), 24 - Math.abs(t.hour - hr));
      const score = (t.days.includes(day) ? 3 : 0) + Math.max(0, 3 - gap) + Math.log2(1 + t.count);
      const when = t.days.length >= 5 ? "weekdays" : t.days.every((d) => d === 0 || d === 6) ? "weekends" : "often";
      const app = t.app === "metro" ? "Metro" : APP_NAME[t.app];
      return { trip: t, score, why: `${app} · ${when} ~${fmtHour(t.hour)} · usually ₹${t.fare}` };
    })
    .sort((a, b) => b.score - a.score);
}

export const APP_NAME: Record<AppId, string> = { uber: "Uber", ola: "Ola", rapido: "Rapido", nammayatri: "Namma Yatri" };
export const fmtHour = (h: number) => `${((h + 11) % 12) + 1} ${h < 12 ? "am" : "pm"}`;

/** What Bolq says when you start talking, using your history. */
export function greeting(name: string, p: Pick | undefined, hindi: boolean): { say: string; show: string } {
  const hr = new Date().getHours();
  const part = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
  if (!p) return hindi
    ? { say: `नमस्ते${name ? ` ${name}` : ""}! कहाँ चलना है? बस बोल दीजिए।`, show: `Namaste${name ? ` ${name}` : ""}! Kahan chalna hai? Bas bol dijiye.` }
    : { say: `${part}${name ? ` ${name}` : ""}! Where to? Just say it.`, show: `${part}${name ? ` ${name}` : ""}! Where to? Just say it.` };
  const t = p.trip;
  const how = t.app === "metro" ? "the metro" : `${APP_NAME[t.app]} ${t.kind === "cab" ? "cab" : t.kind}`;
  if (hindi) {
    const kaise = t.app === "metro" ? "मेट्रो" : `${APP_NAME[t.app]} ${t.kind === "cab" ? "कैब" : t.kind === "auto" ? "ऑटो" : "बाइक"}`;
    return { say: `नमस्ते${name ? ` ${name}` : ""}! इस वक़्त आप अक्सर ${kaise} से ${t.to.name} जाते हैं, लगभग ${t.fare} रुपये। वही बुक करूँ, या कहीं और?`, show: `Namaste${name ? ` ${name}` : ""}! Is waqt aap aksar ${how} se ${t.to.name} jaate hain (~₹${t.fare}). Wahi book karun, ya kahin aur?` };
  }
  return { say: `${part}${name ? ` ${name}` : ""}! Around now you usually take ${how} to ${t.to.name}, about ${t.fare} rupees. Same again, or somewhere else?`, show: `${part}${name ? ` ${name}` : ""}! Around now you usually take ${how} to ${t.to.name} (~₹${t.fare}). Same again, or somewhere else?` };
}
