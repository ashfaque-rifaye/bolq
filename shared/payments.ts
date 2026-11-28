// Tiered approval for voice-started payments.
// Voice can START a payment, but it is never the only lock above a small, pre-approved limit.
// This mirrors NPCI's rule that voice-initiated UPI payments still need a second factor,
// and UPI Lite's small PIN-less payments from a balance the user loaded with their PIN.

import type { PayTier, Wallet } from "./types";

export const VOICE_MAX = 100; // under this, voice alone (within the weekly limit)
export const BIOMETRIC_MAX = 500; // up to this, voice + fingerprint/face
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function freshWallet(now = Date.now()): Wallet {
  return { enabled: false, weeklyLimit: 300, spent: 0, weekStart: now, history: [] };
}

export function rollWeek(w: Wallet, now = Date.now()): Wallet {
  return now - w.weekStart >= WEEK_MS ? { ...w, spent: 0, weekStart: now } : w;
}

export function remaining(w: Wallet): number {
  return Math.max(0, w.weeklyLimit - w.spent);
}

export type TierReason = "small" | "medium" | "large" | "over_limit" | "voice_pay_off" | "unusual";

export function decideTier(amount: number, w: Wallet, now = new Date()): { tier: PayTier; reason: TierReason } {
  if (!w.enabled) return { tier: "pin", reason: "voice_pay_off" };
  if (amount > BIOMETRIC_MAX) return { tier: "pin", reason: "large" };
  if (amount > remaining(w)) return { tier: "pin", reason: "over_limit" };
  const recent = w.history.slice(-10);
  const avg = recent.length ? recent.reduce((s, h) => s + h.amount, 0) / recent.length : 0;
  // Unusual = far above this rider's normal fares. (Time of day is deliberately not used:
  // night-shift workers ride at night too.)
  void now;
  if (recent.length >= 3 && amount > avg * 3) return { tier: "pin", reason: "unusual" };
  if (amount < VOICE_MAX) return { tier: "voice", reason: "small" };
  return { tier: "biometric", reason: "medium" };
}

export function recordPayment(w: Wallet, amount: number, method: PayTier, now = Date.now()): Wallet {
  // Only voice and biometric payments draw from the pre-approved weekly travel limit.
  const fromLimit = method !== "pin";
  return {
    ...w,
    spent: fromLimit ? w.spent + amount : w.spent,
    history: [...w.history, { amount, ts: now, method }].slice(-50),
  };
}
