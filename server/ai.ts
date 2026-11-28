// AI understanding and answers. Rules in shared/nlu.ts handle common sentences offline; these
// run only for sentences the rules don't understand, and only when a model key is configured.
// Claude Haiku first (cheapest), Gemini (Vertex → AI Studio) as backup. All calls are metered.

import type { City } from "../shared/types";
import { anyModel, smartJson } from "./llm";

export const aiAvailable = anyModel;

export interface AiParse {
  fromId: string;
  toId: string;
  pax: number;
  isReturn: boolean;
  pref: "cheapest" | "fastest" | "least_walking" | "none";
  unknownPlace: string;
  hail: "none" | "auto" | "cab" | "bike";
}

const SCHEMA = {
  type: "object",
  properties: {
    fromId: { type: "string" },
    toId: { type: "string" },
    pax: { type: "integer" },
    isReturn: { type: "boolean" },
    pref: { type: "string", enum: ["cheapest", "fastest", "least_walking", "none"] },
    unknownPlace: { type: "string" },
    hail: { type: "string", enum: ["none", "auto", "cab", "bike"] },
  },
  required: ["fromId", "toId", "pax", "isReturn", "pref", "unknownPlace", "hail"],
  additionalProperties: false,
};

const cache = new Map<string, AiParse & { _via: string }>();

export async function aiParse(text: string, city: City) {
  const key = `${city.id}|${text.trim().toLowerCase()}`;
  const hit = cache.get(key);
  if (hit) return { ...hit, _via: "cache" };
  const places = city.landmarks.map((l) => `${l.id}: ${[l.name.en, l.name.hi, l.name.ta].filter(Boolean).join(" / ")}`).join("\n");
  const r = await smartJson<AiParse>({
    purpose: "parse",
    schema: SCHEMA,
    system:
      `You read one spoken travel request from a rider in ${city.name.en}, India. ` +
      "It may be Hindi, Hinglish, English, Tamil or Telugu, mixed, and speech recognition may misspell place names. " +
      "Map start and destination to ids from the list. Use \"\" for anything not said. pax = travellers (0 if not said). " +
      "isReturn = they also want to come back. pref: cheapest (sasta), fastest (jaldi), least_walking (kam chalna, wheelchair), or none. " +
      "hail = auto/cab/bike if they ask to book that ride directly, else none. Put a named place not in the list in unknownPlace.\n\nPlaces:\n" + places,
    user: text.slice(0, 300),
  });
  const ids = new Set(city.landmarks.map((l) => l.id));
  if (!ids.has(r.fromId)) r.fromId = "";
  if (!ids.has(r.toId)) r.toId = "";
  cache.set(key, r);
  return r;
}

export interface AiAnswer { say: string; lang: "hinglish" | "hi" | "en" | "ta" | "te" }

/** Short spoken answer to a free question during a trip ("is the metro safe at night?"). */
export async function aiAsk(question: string, context: string, lang: string) {
  return smartJson<AiAnswer>({
    purpose: "ask",
    schema: { type: "object", properties: { say: { type: "string" }, lang: { type: "string", enum: ["hinglish", "hi", "en", "ta", "te"] } }, required: ["say", "lang"], additionalProperties: false },
    system:
      "You are Bolq, a friendly voice travel companion in India. Answer in at most 2 short spoken sentences, in the rider's language " +
      `(preferred: ${lang}; Hinglish in Roman script; Hindi in Devanagari; Tamil and Telugu in their scripts). ` +
      "Use only the trip context and general travel common sense. Never invent fares, times, platform numbers or where things are inside a station; if the answer needs a local fact you don't have, say you're not sure and suggest asking station staff or the driver.\n\nTrip context:\n" + context.slice(0, 1500),
    user: question.slice(0, 300),
  });
}
