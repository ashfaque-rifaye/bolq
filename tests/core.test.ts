import { test } from "node:test";
import assert from "node:assert/strict";
import { getCity } from "../shared/data";
import { parse, translit } from "../shared/nlu";
import { plan } from "../shared/planner";
import { decideTier, freshWallet } from "../shared/payments";

const indore = getCity("indore");

test("Hinglish trip with group, return and cheapest", () => {
  const r = parse("Rajwada se Super Corridor jaana hai, hum teen log hain, wapas bhi aana hai, sabse sasta batao", indore);
  assert.equal(r.intent, "trip");
  assert.equal(r.from?.id, "rajwada");
  assert.equal(r.to?.id, "supercorridor");
  assert.equal(r.pax, 3);
  assert.equal(r.isReturn, true);
  assert.equal(r.pref, "cheapest");
  assert.equal(r.lang, "hinglish");
});

test("Devanagari trip (Chrome hi-IN output)", () => {
  const r = parse("राजवाड़ा से सुपर कॉरिडोर जाना है, हम तीन लोग हैं, वापस भी आना है, सबसे सस्ता बताओ", indore);
  assert.equal(r.lang, "hi");
  assert.equal(r.from?.id, "rajwada");
  assert.equal(r.to?.id, "supercorridor");
  assert.equal(r.pax, 3);
  assert.equal(r.isReturn, true);
  assert.equal(r.pref, "cheapest");
});

test("Misheard landmark still matches", () => {
  const r = parse("rajwada se superior corridor jana hai", indore);
  assert.equal(r.to?.id, "supercorridor");
});

test("English from/to", () => {
  const r = parse("from Palasia to the airport, fastest please", indore);
  assert.equal(r.from?.id, "palasia");
  assert.equal(r.to?.id, "airport");
  assert.equal(r.pref, "fastest");
  assert.equal(r.lang, "en");
});

test("Ambiguous Vijay Nagar asks a question", () => {
  const r = parse("Rajwada se Vijay Nagar jaana hai", indore);
  assert.equal(r.ambiguous?.slot, "to");
});

test("Only destination", () => {
  const r = parse("airport jaana hai", indore);
  assert.equal(r.to?.id, "airport");
  assert.equal(r.from, undefined);
});

test("Confirm / deny / stop / ride intents", () => {
  assert.equal(parse("haan, book karo", indore).intent, "confirm");
  assert.equal(parse("हाँ बुक करो", indore).intent, "confirm");
  const d = parse("nahi, sabse jaldi wala", indore);
  assert.equal(d.intent, "deny");
  assert.equal(d.pref, "fastest");
  assert.equal(parse("ruko", indore).intent, "stop");
  assert.equal(parse("agla station kaunsa hai?", indore).intent, "next_station");
  assert.equal(parse("auto kahan milega", indore).intent, "auto_where");
});

test("Other city detected (Delhi)", () => {
  const r = parse("Connaught Place se Hauz Khas jaana hai", indore);
  assert.equal(r.cityId, "delhi");
  assert.equal(r.from?.id, "cp");
  assert.equal(r.to?.id, "hauzkhas");
});

test("Tamil trip in Chennai", () => {
  const r = parse("அண்ணா நகர் இருந்து அசோக் நகர் போகணும், மூணு பேர்", getCity("chennai"));
  assert.equal(r.lang, "ta");
  assert.equal(r.from?.id, "annanagar");
  assert.equal(r.to?.id, "ashoknagar");
  assert.equal(r.pax, 3);
});

test("Planner: cheapest uses bus + metro, discount applied, not stacked", () => {
  const from = indore.landmarks.find((l) => l.id === "rajwada")!;
  const to = indore.landmarks.find((l) => l.id === "supercorridor")!;
  const set = plan(indore, from, to, 3, true, "cheapest");
  const c = set.chosen;
  assert.ok(c.usesMetro, "cheapest should use the metro");
  assert.equal(c.discount.pct, 35);
  assert.equal(c.discount.kind, "group");
  assert.ok(set.byPref.fastest.minutes <= c.minutes);
  assert.ok(c.total < set.byPref.fastest.total);
  console.log("cheapest", c.total, c.minutes, c.legs.map((l) => l.mode).join(">"), "| fastest", set.byPref.fastest.total, set.byPref.fastest.minutes, set.byPref.fastest.legs.map((l) => l.mode).join(">"));
});

test("Payment tiers", () => {
  const w = { ...freshWallet(), enabled: true, weeklyLimit: 300 };
  const noon = new Date("2026-11-28T12:00:00");
  assert.equal(decideTier(50, w, noon).tier, "voice");
  assert.equal(decideTier(180, w, noon).tier, "biometric");
  assert.equal(decideTier(600, w, noon).tier, "pin");
  assert.equal(decideTier(50, { ...w, spent: 280 }, noon).tier, "pin");
  assert.equal(decideTier(50, { ...w, enabled: false }, noon).tier, "pin");
});

test("translit", () => {
  assert.equal(translit("हाँ"), "haan");
  assert.equal(translit("तीन लोग"), "teen log");
});

import { quotes, rank } from "../shared/rides";
import { payFromSpeech } from "../shared/upi";
import { costSplit } from "../shared/guide";

test("Chennai multi-leg: Egmore to Kilambakkam uses train and bus", () => {
  const ch = getCity("chennai");
  const r = parse("Egmore se Kilambakkam jaana hai", ch);
  assert.equal(r.from?.id, "egmore");
  assert.equal(r.to?.id, "kilambakkam");
  const set = plan(ch, r.from!, r.to!, 1, false, "cheapest");
  const modes = set.chosen.legs.map((l) => l.mode);
  assert.ok(modes.includes("train") && modes.includes("bus"), modes.join(">"));
  const lw = set.byPref.least_walking;
  const split = costSplit(lw);
  assert.equal(split.now + split.later, lw.total);
});

test("Ride hailing: intent, app agents, ranking", () => {
  const r = parse("Rajwada se airport ke liye auto book karo", indore);
  assert.equal(r.hail?.kind, "auto");
  const qs = quotes(indore, r.from!, r.to!, 1, ["auto"], new Date("2026-11-28T14:00:00"));
  assert.equal(new Set(qs.map((q) => q.app)).size, 4);
  const best = rank(qs, "cheapest")[0];
  assert.ok(best.price <= Math.max(...qs.map((q) => q.price)));
  assert.equal(parse("Rapido wala book karo", indore).pickApp, "rapido");
});

test("Payment method from speech", () => {
  assert.deepEqual(payFromSpeech("Google Pay se"), { kind: "upi", app: "gpay" });
  assert.deepEqual(payFromSpeech("Uber cash se"), { kind: "wallet", app: "uber" });
  assert.deepEqual(payFromSpeech("ride ke baad PhonePe se"), { kind: "end", app: "phonepe" });
  assert.equal(parse("driver kahan hai", indore).intent, "driver_status");
});
