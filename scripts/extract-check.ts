import { extractTrip } from "../shared/extract";
for (const t of ["Kempegowda airport se Whitefield jaana hai", "mujhe Google campus Mahadevapura le chalo", "kal subah 8 baje Connaught Place se Delhi airport cab book karo", "Egmore se Kilambakkam", "from Bangalore railway station to Bommasandra", "hum teen log Marina beach jaana hai sasta wala", "Rajiv Chowk tak auto chahiye"])
  console.log(t, "=>", JSON.stringify(extractTrip(t, new Date("2026-11-28T10:00:00+05:30"))));
