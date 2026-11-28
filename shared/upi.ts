// UPI apps and ride-app wallets the rider links once. Voice picks the method:
// "Google Pay se", "PhonePe se", "Uber cash se", "ride ke baad" (pay the driver's QR at the end).

import type { AppId } from "./rides";

export type UpiApp = "gpay" | "phonepe" | "paytm" | "amazonpay" | "bhim";

export const UPI_APPS: Record<UpiApp, { id: UpiApp; name: string; glyph: string; tint: [string, string]; handle: string }> = {
  gpay: { id: "gpay", name: "Google Pay", glyph: "G", tint: ["#8ab4ff", "#3b6fe0"], handle: "@okaxis" },
  phonepe: { id: "phonepe", name: "PhonePe", glyph: "P", tint: ["#b98cff", "#5f259f"], handle: "@ybl" },
  paytm: { id: "paytm", name: "Paytm", glyph: "₹", tint: ["#7fe3ff", "#00a3e0"], handle: "@paytm" },
  amazonpay: { id: "amazonpay", name: "Amazon Pay", glyph: "a", tint: ["#ffd27f", "#e88a00"], handle: "@apl" },
  bhim: { id: "bhim", name: "BHIM", glyph: "B", tint: ["#9be7b5", "#1a8f4c"], handle: "@upi" },
};
export const UPI_IDS = Object.keys(UPI_APPS) as UpiApp[];

/** How a ride or ticket is paid. "end" = after the ride, Bolq pays the driver's UPI QR automatically. */
export type PayMethod =
  | { kind: "upi"; app: UpiApp }
  | { kind: "wallet"; app: AppId }
  | { kind: "end"; app: UpiApp };

export interface Linked {
  upi: UpiApp[];
  primaryUpi: UpiApp;
  rideApps: AppId[];
  wallets: Partial<Record<AppId, number>>;
  defaultPay: "upi" | "wallet" | "end";
}

export const defaultLinked: Linked = {
  upi: [],
  primaryUpi: "gpay",
  rideApps: [],
  wallets: {},
  defaultPay: "upi",
};

export function methodLabel(m: PayMethod): string {
  if (m.kind === "upi") return `${UPI_APPS[m.app].name} now`;
  if (m.kind === "wallet") return m.app === "uber" ? "Uber Cash" : m.app === "ola" ? "Ola Money" : m.app === "rapido" ? "Rapido Wallet" : "Wallet";
  return `After the ride · ${UPI_APPS[m.app].name} to driver's QR`;
}

/** The real UPI payment-link format (what a driver's QR encodes). */
export function upiLink(vpa: string, name: string, amount: number, note: string): string {
  const q = new URLSearchParams({ pa: vpa, pn: name, am: amount.toFixed(2), cu: "INR", tn: note });
  return `upi://pay?${q.toString()}`;
}

/** Find a payment method in what the rider said. */
export function payFromSpeech(text: string, appOfRide?: AppId): PayMethod | "wallet_generic" | null {
  const t = text.toLowerCase();
  const upi = (): UpiApp | null =>
    /g\s?pay|google\s?pay|जी\s?पे|गूगल\s?पे|ஜீ\s?பே|గూగుల్\s?పే/.test(t) ? "gpay"
    : /phone\s?pe|फोन\s?पे|போன்\s?பே|ఫోన్\s?పే/.test(t) ? "phonepe"
    : /paytm|पेटीएम|பேடிஎம்/.test(t) ? "paytm"
    : /amazon\s?pay|अमेज़न|அமேசான்/.test(t) ? "amazonpay"
    : /bhim|भीम/.test(t) ? "bhim"
    : null;
  const app = upi();
  // Ride-app wallets first ("Uber Cash" must not be read as plain "cash").
  if (/(uber cash|ola money|rapido wallet|wallet|वॉलेट|வாலட்|వాలెట్)/.test(t)) {
    const w: AppId | undefined = /uber/.test(t) ? "uber" : /ola/.test(t) ? "ola" : /rapido/.test(t) ? "rapido" : appOfRide;
    return w ? { kind: "wallet", app: w } : "wallet_generic";
  }
  const later = /(baad mein|ride ke baad|end mein|pahunch kar|cash|कैश|नकद|बाद में|पहुंच कर|after the ride|at the end|later|driver ko|பிறகு|తర్వాత)/.test(t);
  if (later) return { kind: "end", app: app ?? "gpay" };
  if (app) return { kind: "upi", app };
  return null;
}
