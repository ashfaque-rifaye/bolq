// Every ride Bolq books or schedules: which app, which driver and vehicle, when, and the OTP.
// Scheduled rides are booked 15 minutes before pickup; when the driver is about to reach you
// (say, as your flight lands) Bolq tells you the driver, the plate and the OTP.
import type { AppId } from "../../shared/rides";
import type { GeoPoint } from "../../shared/trip";

export type BookingStatus = "scheduled" | "booked" | "arriving" | "ontrip" | "done" | "cancelled";
export interface Driver { name: string; vehicle: string; plate: string; otp: string; phone: string; rating: number }
export interface Booking {
  id: string;
  app: AppId;
  kind: "cab" | "auto" | "bike";
  title: string;
  from: GeoPoint;
  to: GeoPoint;
  /** when you get picked up (ISO) */
  pickupAt: string;
  /** when Bolq placed the booking (ISO) */
  bookedAt: string;
  fare: number;
  status: BookingStatus;
  driver?: Driver;
  /** spoken reminders already given */
  told?: ("booked" | "arriving")[];
}

const K = "bolq.bookings";
const read = (): Booking[] => { try { return JSON.parse(localStorage.getItem(K) ?? "[]") as Booking[]; } catch { return []; } };
const write = (v: Booking[]) => { try { localStorage.setItem(K, JSON.stringify(v.slice(0, 40))); } catch { /* ignore */ } window.dispatchEvent(new Event("bolq-bookings")); };

const FIRST = ["Ramesh", "Suresh", "Karthik", "Imran", "Vijay", "Arjun", "Murugan", "Sandeep", "Harish", "Prakash"];
const LAST = ["Kumar", "S", "R", "Khan", "Reddy", "Singh", "Babu", "Yadav"];
const VEH = { cab: ["Maruti Dzire", "Hyundai Aura", "Toyota Etios"], auto: ["Bajaj RE Auto", "TVS King Auto"], bike: ["Honda Shine", "Bajaj Pulsar", "TVS Apache"] };
const STATE: Record<string, string> = { chennai: "TN 09", bengaluru: "KA 05", delhi: "DL 1C" };

export function makeDriver(kind: Booking["kind"], cityId = "bengaluru"): Driver {
  const r = (n: number) => Math.floor(Math.random() * n);
  const L = "ABCDEFGHJKLMNPRSTUVWXYZ";
  return {
    name: `${FIRST[r(FIRST.length)]} ${LAST[r(LAST.length)]}`,
    vehicle: VEH[kind][r(VEH[kind].length)],
    plate: `${STATE[cityId] ?? "KA 05"} ${L[r(L.length)]}${L[r(L.length)]} ${1000 + r(8999)}`,
    otp: String(1000 + r(8999)),
    phone: `+91 9${String(100000000 + r(899999999))}`,
    rating: Math.round((4.6 + Math.random() * 0.35) * 10) / 10,
  };
}

export const bookings = {
  list: () => read().sort((a, b) => b.pickupAt.localeCompare(a.pickupAt)),
  upcoming: () => read().filter((b) => ["scheduled", "booked", "arriving"].includes(b.status)).sort((a, b) => a.pickupAt.localeCompare(b.pickupAt)),
  add: (b: Booking) => write([b, ...read().filter((x) => x.id !== b.id)]),
  update: (id: string, p: Partial<Booking>) => write(read().map((b) => (b.id === id ? { ...b, ...p } : b))),
  cancel: (id: string) => write(read().map((b) => (b.id === id ? { ...b, status: "cancelled" as const } : b))),
  /** The ride whose driver/OTP the rider most likely means right now. */
  current: () => read().filter((b) => b.driver && ["booked", "arriving", "ontrip"].includes(b.status)).sort((a, b) => a.pickupAt.localeCompare(b.pickupAt))[0],
};

export const spokenOtp = (otp: string) => otp.split("").join(" ");
