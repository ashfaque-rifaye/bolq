// Pulls "from", "to", ride mode, time and group size out of a spoken sentence, for any place in
// India (the names are then looked up on the map). Rules cover common Hinglish / Hindi / English
// shapes; the server asks an AI model only when the rules find nothing.

export type AskMode = "auto" | "cab" | "bike" | "metro" | "any";
export interface TripAsk { from?: string; to?: string; mode?: AskMode; when?: string; whenText?: string; pax?: number; pref?: "cheapest" | "fastest" | "least_walking"; book?: boolean; isReturn?: boolean }

const FILLER = /\b(hey bolq|hi bolq|ok bolq|okay bolq|bolq|hey|mujhe|mujhko|hume|humein|hamein|bhaiya|bhai|yaar|please|pls|plz|zara|jaldi se|abhi|batao|bataiye|bolo|i want to|i need to|i wanna|want to|need to|go|take me|can you|could you|book|karo|kar do|kijiye|chahiye|hai|hain|ek|a|an|the)\b/g;
const MODE_WORDS: [RegExp, AskMode][] = [
  [/\b(auto|rickshaw|ऑटो|ओटो)\b/, "auto"], [/\b(cab|taxi|car|gaadi|गाड़ी|कैब|टैक्सी)\b/, "cab"], [/\b(bike|moto|scooty|बाइक)\b/, "bike"], [/\b(metro|मेट्रो|train|local|ट्रेन)\b/, "metro"],
];

function clean(s: string): string {
  return s
    .replace(/\b(ke liye|ke liyе|ko|tak|tk|wala|waala|ride|book|karo|kar do|chahiye|jaana|jana|jaana hai|jana hai|chalna|chalo|le chalo|pahunchna|pahuchna|jaane|hai|padega|padta|kaise|please)\b/g, " ")
    .replace(/(के लिए|तक|को|जाना|चलना|चलो|है|पहुँचना|ले चलो)/g, " ")
    .replace(/\b(auto|cab|taxi|bike|metro|rickshaw)\b/g, " ")
    .replace(FILLER, " ")
    .replace(/\b(hum\s+(do|teen|char|chaar)(\s+log)?|\d\s*(log|logon|people|persons)|sabse|sasta|saste|jaldi|cheapest|fastest|kam chalna|less walking)\b/g, " ")
    // "wapas bhi aana hai", "round trip", "batao" describe the trip, not the place
    .replace(/\b(wapas|wapis|vapas|vaapas|bhi|aana|return|round trip|both ways|batao|bataiye|log|hain)\b|वापस|आना/g, " ")
    .replace(/[?.!,।]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function when(t: string, now: Date): { iso?: string; text?: string } {
  const m = t.match(/\b(kal|tomorrow|कल|aaj|today|आज|parso)?\s*(subah|morning|सुबह|shaam|sham|evening|शाम|raat|night|रात|dopahar|afternoon|दोपहर)?\s*(\d{1,2})(?::(\d{2}))?\s*(baje|am|pm|बजे|o'?clock)\b/i);
  if (!m) return {};
  const d = new Date(now);
  if (/kal|tomorrow|कल/i.test(m[1] ?? "")) d.setDate(d.getDate() + 1);
  if (/parso/i.test(m[1] ?? "")) d.setDate(d.getDate() + 2);
  let h = Number(m[3]);
  const min = Number(m[4] ?? 0);
  const part = (m[2] ?? "") + (m[5] ?? "");
  if (/pm|shaam|sham|evening|शाम|raat|night|रात/i.test(part) && h < 12) h += 12;
  if (/dopahar|afternoon|दोपहर/i.test(part) && h < 6) h += 12;
  if (!/am|pm|subah|morning|सुबह|shaam|sham|evening|शाम|raat|night|रात|dopahar|afternoon|दोपहर/i.test(part) && h < 7) h += 12; // "5 baje" = evening
  d.setHours(h, min, 0, 0);
  if (d.getTime() < now.getTime()) d.setDate(d.getDate() + 1);
  return { iso: d.toISOString(), text: m[0].trim() };
}

export function extractTrip(text: string, now = new Date()): TripAsk | null {
  const raw = text.toLowerCase().trim();
  if (!raw) return null;
  const out: TripAsk = {};
  for (const [re, mode] of MODE_WORDS) if (re.test(raw)) { out.mode = mode; break; }
  const w = when(raw, now);
  if (w.iso) { out.when = w.iso; out.whenText = w.text; }
  const pax = raw.match(/\b(\d)\s*(log|logon|people|persons|jan|सवारी)\b|\bhum\s+(do|teen|char|chaar)\b/);
  if (pax) out.pax = pax[1] ? Number(pax[1]) : { do: 2, teen: 3, char: 4, chaar: 4 }[pax[3] as "do"];
  if (/sasta|sabse kam|cheap|सस्ता/.test(raw)) out.pref = "cheapest";
  if (/jaldi|fast|quick|जल्दी/.test(raw)) out.pref = "fastest";
  if (/kam chal|less walk|wheelchair|कम चल/.test(raw)) out.pref = "least_walking";
  out.book = /\b(book|bulao|bula do|karo)\b|बुक/.test(raw);
  if (/\b(wapas|wapis|vapas|vaapas|return|round trip|both ways|aana[- ]jaana|aana bhi)\b|वापस|आना-जाना/.test(raw)) out.isReturn = true;
  // Places live in the first sentence that names them ("… Delhi airport jaana padega. Metro se kaise jaana hai?")
  const sentences = (w.text ? raw.replace(w.text, " ") : raw).split(/[.?!।]+/).map((x) => x.trim()).filter(Boolean);
  const body = sentences.find((x) => /\b(from|to|se|say)\b|से|(jaana|jana|chalna|chalo|tak|जाना|तक)/.test(x)) ?? sentences[0] ?? raw;
  let m = body.match(/\bfrom\s+(.+?)\s+to\s+(.+)/) || body.match(/(.+?)\s+(?:se|से|say)\s+(.+)/);
  if (m) {
    out.from = clean(m[1]);
    out.to = clean(m[2].split(/[,،]/)[0]);
  } else if ((m = body.match(/\bto\s+(.+)/))) {
    out.to = clean(m[1]);
  } else if (/(jaana|jana|chalna|chalo|le chalo|pahunchna|tak|जाना|चलना|चलो|तक|ke liye|के लिए)/.test(body)) {
    out.to = clean(body);
  }
  if (out.from && out.from.length < 2) delete out.from;
  if (out.to && out.to.length < 2) delete out.to;
  if (!out.to && !out.from) return null;
  return out;
}
