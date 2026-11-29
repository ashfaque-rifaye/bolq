import assert from "node:assert/strict";
import { test } from "node:test";
import { extractTrip } from "../shared/extract";
import { appQuotes, autoFare, metroDiscount, metroFare } from "../shared/trip";
import { dedupe } from "../server/voice";

const NOW = new Date("2026-11-28T10:00:00+05:30");

test("extracts from/to in Hinglish for any place in India", () => {
  const r = extractTrip("Kempegowda airport se Whitefield jaana hai", NOW)!;
  assert.equal(r.from, "kempegowda airport");
  assert.equal(r.to, "whitefield");
});

test("extracts destination only, mode, and a scheduled time", () => {
  const r = extractTrip("kal subah 8 baje Connaught Place se Delhi airport cab book karo", NOW)!;
  assert.equal(r.mode, "cab");
  assert.equal(r.to, "delhi airport");
  assert.equal(new Date(r.when!).getTime(), new Date("2026-11-29T08:00:00+05:30").getTime());
});

test("group size and preference are not part of the place name", () => {
  const r = extractTrip("hum teen log Marina beach jaana hai sasta wala", NOW)!;
  assert.equal(r.pax, 3);
  assert.equal(r.pref, "cheapest");
  assert.equal(r.to, "marina beach");
});

test("English 'from … to …'", () => {
  const r = extractTrip("from Bangalore railway station to Bommasandra", NOW)!;
  assert.equal(r.from, "bangalore railway station");
  assert.equal(r.to, "bommasandra");
});

test("city tariffs: metro slabs and auto meters", () => {
  assert.equal(metroFare("Delhi", 1.5), 11);
  assert.equal(metroFare("Bengaluru", 14), 60);
  assert.equal(autoFare("Bengaluru", 2), 36);
  assert.ok(autoFare("Bengaluru", 10) > autoFare("Delhi", 10));
});

test("ride-app quotes cover all four apps and are deterministic", () => {
  const a = appQuotes("Bengaluru", 12, 40, "seed", ["auto"], NOW);
  const b = appQuotes("Bengaluru", 12, 40, "seed", ["auto"], NOW);
  assert.deepEqual(a, b);
  assert.deepEqual([...new Set(a.map((q) => q.app))].sort(), ["nammayatri", "ola", "rapido", "uber"]);
});

test("Round 1 sentence: three people, return, cheapest, clean places (no key needed)", () => {
  const a = extractTrip("Rajwada se Super Corridor jaana hai, hum teen log hain, wapas bhi aana hai, sabse sasta batao")!;
  assert.equal(a.from, "rajwada");
  assert.equal(a.to, "super corridor");
  assert.equal(a.pax, 3);
  assert.equal(a.isReturn, true);
  assert.equal(a.pref, "cheapest");
});

test("Indore Metro discounts: the larger of group (35%) and return (30%), never both", () => {
  assert.deepEqual(metroDiscount("Indore", 3, true), { pct: 35, label: "group" });
  assert.deepEqual(metroDiscount("Indore", 1, true), { pct: 30, label: "return" });
  assert.deepEqual(metroDiscount("Indore", 2, false), null);
  assert.equal(metroDiscount("Delhi", 4, true), null);
});

test("speech: repeated words from the recogniser are kept once", () => {
  assert.equal(dedupe("Ashfaq Ashfaq"), "Ashfaq");
  assert.equal(dedupe("haan dhoondo haan dhoondo"), "haan dhoondo");
  assert.equal(dedupe("Book a ride from Egmore to Perungudi"), "Book a ride from Egmore to Perungudi");
  assert.equal(dedupe("Egmore se, Egmore se Perungudi"), "Egmore se, Perungudi");
});
