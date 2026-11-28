// Rule-based understanding for Hindi, Hinglish, English, Tamil and Telugu trip requests.
// Works offline and needs no API key. Landmarks are matched fuzzily so that speech
// recognition slips ("supar koridor", "superior corridor") still land on the right place.

import { CITIES } from "./data";
import type { City, Intent, Landmark, LangCode, ParseResult, PlaceMatch, Pref } from "./types";

// ---------- script detection & transliteration ----------

const DEVANAGARI = /[ऀ-ॿ]/;
const TAMIL = /[஀-௿]/;
const TELUGU = /[ఀ-౿]/;

const HINGLISH_MARKERS = /\b(se|jaana|jana|hai|hain|hum|ham|log|logon|wapas|vapas|sasta|sasti|jaldi|karo|kahan|kaha|mujhe|chahiye|nahi|nahin|haan|bhai|chalo|kitna|kaunsa|agla|aana|batao|bata|wala|paidal|chalna)\b/;

export function detectLang(text: string): LangCode {
  if (TAMIL.test(text)) return "ta";
  if (TELUGU.test(text)) return "te";
  if (DEVANAGARI.test(text)) return "hi";
  return HINGLISH_MARKERS.test(text.toLowerCase()) ? "hinglish" : "en";
}

const CONS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
  "ष": "sh", "स": "s", "ह": "h", "ळ": "l", "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f",
};
const VOWELS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o",
};
const MATRAS: Record<string, string> = {
  "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e",
};
const DIGITS: Record<string, string> = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };

/** Simple Devanagari → Roman transliteration, good enough for fuzzy matching. */
export function translit(text: string): string {
  const s = text.normalize("NFC").replace(/([कखगजडढफ])़/g, (_, c) => c + "़");
  let out = "";
  const chars = Array.from(s);
  for (let i = 0; i < chars.length; i++) {
    let c = chars[i];
    if (chars[i + 1] === "़") { c = c + "़"; i++; }
    if (CONS[c] !== undefined) {
      out += CONS[c];
      const next = chars[i + 1];
      if (next === "्") { i++; continue; }
      if (next && MATRAS[next] !== undefined) { out += MATRAS[next]; i++; continue; }
      // Inherent vowel, dropped at the end of a word (schwa deletion).
      const isEnd = !next || /[\s.,!?।]/.test(next) || next === "ं" || next === "ँ";
      if (!isEnd || next === "ं" || next === "ँ") out += "a";
      continue;
    }
    if (VOWELS[c] !== undefined) { out += VOWELS[c]; continue; }
    if (c === "ं" || c === "ँ") { out += "n"; continue; }
    if (c === "ः") { out += "h"; continue; }
    if (c === "।") { out += "."; continue; }
    if (DIGITS[c] !== undefined) { out += DIGITS[c]; continue; }
    out += c;
  }
  return out;
}

export function normalize(text: string): string {
  return translit(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Phonetic skeleton so spelling variants collapse together. */
export function skeleton(s: string): string {
  return normalize(s)
    .replace(/\s+/g, "")
    .replace(/aa/g, "a").replace(/ee/g, "i").replace(/oo/g, "u")
    .replace(/w/g, "v").replace(/z/g, "j").replace(/ph/g, "f").replace(/q/g, "k").replace(/ck/g, "k")
    .replace(/c(?!h)/g, "k")
    .replace(/([bcdfgjklmnprstvy])h/g, "$1")
    .replace(/(.)\1+/g, "$1");
}

export function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export function similarity(a: string, b: string): number {
  const sa = skeleton(a), sb = skeleton(b);
  if (!sa || !sb) return 0;
  if (sa === sb) return 1;
  if (Math.min(sa.length, sb.length) < 4) return 0;
  return 1 - levenshtein(sa, sb) / Math.max(sa.length, sb.length);
}

// ---------- landmark matching ----------

const STOP_WORDS = new Set([
  "se", "hai", "hain", "jaana", "jana", "mujhe", "hum", "ham", "log", "the", "to", "from", "i", "want", "go", "me",
  "ko", "ka", "ki", "ke", "aur", "bhi", "tak", "and", "a", "of", "please", "chahiye", "batao", "sabse", "kya",
]);

interface Alias { lm: Landmark; text: string; native: boolean }

const aliasCache = new Map<string, Alias[]>();
function aliasesFor(city: City): Alias[] {
  let list = aliasCache.get(city.id);
  if (!list) {
    list = [];
    for (const lm of city.landmarks) {
      const all = new Set([...lm.aliases, lm.name.en, ...(lm.name.hi ? [lm.name.hi] : []), ...(lm.name.ta ? [lm.name.ta] : []), ...(lm.name.te ? [lm.name.te] : [])]);
      for (const a of all) list.push({ lm, text: a, native: TAMIL.test(a) || TELUGU.test(a) });
    }
    aliasCache.set(city.id, list);
  }
  return list;
}

export function findPlaces(text: string, city: City): { matches: PlaceMatch[]; guesses: Landmark[] } {
  const norm = normalize(text);
  const tokens = norm.split(" ").filter(Boolean);
  const aliases = aliasesFor(city);
  const raw = text.normalize("NFC");
  type Cand = PlaceMatch & { end: number; alias: string };
  const cands: Cand[] = [];
  const bestByLm = new Map<string, number>();

  // Tamil/Telugu aliases: direct substring match on the original text.
  for (const a of aliases) {
    if (!a.native) continue;
    const idx = raw.indexOf(a.text);
    if (idx >= 0) {
      // Position in token space is approximate; use character index scaled for ordering.
      cands.push({ landmark: a.lm, score: 1, text: a.text, start: idx / 1000, end: idx / 1000 + 0.0001, alias: a.text });
    }
  }

  for (let n = 4; n >= 1; n--) {
    for (let i = 0; i + n <= tokens.length; i++) {
      const span = tokens.slice(i, i + n);
      if (span.every((t) => STOP_WORDS.has(t))) continue;
      const spanText = span.join(" ");
      for (const a of aliases) {
        if (a.native) continue;
        const sim = similarity(spanText, a.text);
        const prevBest = bestByLm.get(a.lm.id) ?? 0;
        if (sim > prevBest) bestByLm.set(a.lm.id, sim);
        const threshold = skeleton(a.text).length >= 6 ? 0.8 : 0.99;
        if (sim >= threshold) cands.push({ landmark: a.lm, score: sim, text: spanText, start: i, end: i + n, alias: a.text });
      }
    }
  }

  // Greedy non-overlapping selection: prefer higher score, then longer spans.
  cands.sort((a, b) => b.score - a.score || (b.end - b.start) - (a.end - a.start));
  const chosen: Cand[] = [];
  for (const c of cands) {
    if (chosen.some((x) => x.landmark.id === c.landmark.id)) continue;
    if (chosen.some((x) => c.start < x.end && x.start < c.end)) continue;
    chosen.push(c);
  }
  chosen.sort((a, b) => a.start - b.start);

  const guesses = [...bestByLm.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([id]) => city.landmarks.find((l) => l.id === id)!)
    .filter(Boolean);

  // `text` is what was actually said (the spoken span); native-script matches keep the alias.
  return { matches: chosen.map(({ landmark, score, text, start }) => ({ landmark, score, text, start })), guesses };
}

// ---------- slots & intents ----------

const NUM_WORDS: Record<string, number> = {
  ek: 1, one: 1, akela: 1, akeli: 1, alone: 1,
  do: 2, two: 2, dono: 2,
  teen: 3, tin: 3, three: 3,
  char: 4, chaar: 4, four: 4,
  paanch: 5, panch: 5, five: 5,
  chhe: 6, chah: 6, six: 6,
  saat: 7, seven: 7, aath: 8, eight: 8,
};
const PEOPLE = "(?:log|logon|logo|logaon|people|persons|person|jan|jane|members|tickets|ticket|adults|bande|sawari|passengers)";

const TA_NUM: [RegExp, number][] = [[/ஒருவர்|ஒரு ஆள்|நான் மட்டும்/, 1], [/(இரண்டு|ரெண்டு)\s*பேர்/, 2], [/(மூன்று|மூணு)\s*பேர்/, 3], [/(நான்கு|நாலு)\s*பேர்/, 4], [/(ஐந்து|அஞ்சு)\s*பேர்/, 5]];
const TE_NUM: [RegExp, number][] = [[/ఒక్కరు|నేను ఒక్కడినే|ఒక్కదాన్నే/, 1], [/ఇద్దరు/, 2], [/ముగ్గురు/, 3], [/నలుగురు/, 4], [/ఐదుగురు/, 5]];

export function parsePax(text: string): number | undefined {
  for (const [re, n] of [...TA_NUM, ...TE_NUM]) if (re.test(text)) return n;
  const t = normalize(text);
  const word = Object.keys(NUM_WORDS).join("|");
  let m = t.match(new RegExp(`\\b(\\d{1,2}|${word})\\s+${PEOPLE}\\b`));
  if (!m) m = t.match(new RegExp(`\\b(?:hum|ham|we are|we re|were)\\s+(\\d{1,2}|${word})\\b`));
  if (!m) m = t.match(new RegExp(`\\bfamily of\\s+(\\d{1,2}|${word})\\b`));
  if (m) {
    const v = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : NUM_WORDS[m[1]];
    if (v && v > 0 && v < 20) return v;
  }
  if (/\b(akela|akeli|alone|just me|sirf main|main akela)\b/.test(t)) return 1;
  return undefined;
}

const RE = {
  ret: /(wapas|vapas|vaapas|waapas|return|round trip|aana jaana|aane jaane|aana jana|both ways|come back|वापस|वापसी|आना.?जाना|திரும்ப|போக வர|తిరిగి|రిటర్న్)/i,
  cheap: /(sasta|sasti|saste|sastaa|cheap|cheapest|kam paise|kam kharch|budget|सस्ता|सस्ती|सस्ते|कम पैसे|மலிவு|குறைந்த|கம்மி|చవక|తక్కువ ధర)/i,
  fast: /(jaldi|jaldee|fast|fastest|quick|quickest|turant|jaldi se|जल्दी|तुरंत|சீக்கிரம்|வேகமா|త్వరగా|ఫాస్ట్)/i,
  walk: /(kam chal|kam chalna|kam paidal|less walk|least walk|no walk|walk less|bina chale|wheelchair|wheel chair|कम चल|कम पैदल|बिना चले|व्हीलचेयर|நடக்க|நடை குறைவு|నడవ|నడక తక్కువ)/i,
  wheelchair: /(wheelchair|wheel chair|व्हीलचेयर|घुटने|knee|சக்கர நாற்காலி|వీల్‌చైర్)/i,
  confirm: /(^|\b)(haan|han|haa|ha|ji haan|yes|yeah|yep|yup|ok|okay|theek hai|thik hai|book karo|book kar do|buk karo|kar do|confirm|chalo|done|sure|हाँ|हां|हा|जी|ठीक है|बुक करो|बुक कर दो|कर दो|चलो|சரி|ஆமா|ஆம்|புக் பண்ணு|అవును|సరే|బుక్ చేయి|బుక్ చెయ్యి)(\b|$)/i,
  deny: /(^|\b)(nahi|nahin|naheen|nahee|nai|na|no|nope|mat|naa|नहीं|नही|ना|मत|வேண்டாம்|இல்லை|వద్దు|కాదు)(\b|$)/i,
  stop: /(ruko|ruk jao|rukiye|cancel|stop|band karo|rehne do|rahne do|रुको|रुकिए|रुक जाओ|कैंसल|बंद करो|रहने दो|நிறுத்து|ரத்து|ஆபு|ఆపు|రద్దు)/i,
  next: /(agla station|agla stop|agla stesan|next station|next stop|kaunsa station|kaun sa station|अगला स्टेशन|अगला स्टॉप|कौन सा स्टेशन|அடுத்த ஸ்டேஷன்|அடுத்த நிறுத்தம்|తదుపరి స్టేషన్|తర్వాత స్టేషన్)/i,
  auto: /(auto kahan|auto kaha|auto kidhar|where.{0,12}auto|auto stand|ऑटो कहाँ|ऑटो कहां|ऑटो किधर|ऑटो स्टैंड|ஆட்டோ எங்க|ஆட்டோ எங்கே|ఆటో ఎక్కడ)/i,
  time: /(kitna time|kitni der|kitna samay|how long|time left|kab pahunch|कितना समय|कितनी देर|कितना टाइम|कब पहुंच|எவ்வளவு நேரம்|ఎంత సేపు|ఎంత టైం)/i,
  ride: /(ride shuru|start ride|yatra shuru|chalo chalte|यात्रा शुरू|राइड शुरू|பயணம் தொடங்கு|ప్రయాణం మొదలు)/i,
};

const FROM_AFTER = /^(se|sey|seh|from|इरुन्दु|nundi)$/;
const TO_AFTER = /^(tak|ko|jaana|jana|jaane|jaate|jaenge|jayenge|chalna|chalo|pahunchna|ke liye)$/;

function rolesFor(text: string, matches: PlaceMatch[]): { from?: PlaceMatch; to?: PlaceMatch } {
  const tokens = normalize(text).split(" ");
  const raw = text.normalize("NFC");
  let from: PlaceMatch | undefined;
  let to: PlaceMatch | undefined;
  for (const m of matches) {
    const isNative = TAMIL.test(m.text) || TELUGU.test(m.text);
    if (isNative) {
      const idx = raw.indexOf(m.text);
      const after = raw.slice(idx + m.text.length, idx + m.text.length + 14);
      if (/இருந்து|லிருந்து|నుండి|నుంచి/.test(after)) { from = from ?? m; continue; }
      if (/க்கு|కి|కు/.test(after)) { to = to ?? m; continue; }
      continue;
    }
    const spanLen = normalize(m.text).split(" ").length;
    const startTok = Math.round(m.start);
    const before = tokens[startTok - 1] ?? "";
    // Look just past the spoken span for "se" / "tak" / "jaana".
    const window = tokens.slice(startTok + spanLen, startTok + spanLen + 2);
    if (before === "from" || window.some((t) => FROM_AFTER.test(t))) { from = from ?? m; continue; }
    if (before === "to" || before === "till" || window.some((t) => TO_AFTER.test(t))) { to = to ?? m; continue; }
  }
  const rest = matches.filter((m) => m !== from && m !== to);
  if (!from && !to) {
    if (rest.length >= 2) return { from: rest[0], to: rest[1] };
    if (rest.length === 1) return { to: rest[0] };
  }
  if (from && !to && rest[0]) to = rest[0];
  if (to && !from && rest[0]) from = rest[0];
  return { from, to };
}

function ambiguityFor(m: PlaceMatch | undefined, city: City): Landmark[] | null {
  if (!m || !m.landmark.near?.length) return null;
  const said = skeleton(m.text);
  const neighbours = m.landmark.near.map((id) => city.landmarks.find((l) => l.id === id)).filter(Boolean) as Landmark[];
  // Ambiguous if what was said is just the shared prefix (e.g. "vijay nagar").
  const generic = neighbours.some((n) => n.aliases.some((a) => skeleton(a).startsWith(said) && skeleton(a) !== said));
  const specific = m.landmark.aliases.some((a) => skeleton(a) === said && /chauraha|bus stop|चौराहा|बस/.test(a));
  return generic && !specific ? [m.landmark, ...neighbours] : null;
}

function unknownPlaceFrom(text: string, have: { from?: PlaceMatch; to?: PlaceMatch }): ParseResult["unknownPlace"] {
  const t = normalize(text);
  const m = t.match(/(?:^|\s)([a-z\s]{3,30}?)\s+(?:se|from)\s+([a-z\s]{3,30}?)\s+(?:jaana|jana|tak|jaane|chalna|ko)\b/);
  if (m) {
    if (!have.from) return { slot: "from", text: m[1].replace(/^(mujhe|hum|ham|main)\s+/, "").trim() };
    if (!have.to) return { slot: "to", text: m[2].trim() };
  }
  const toOnly = t.match(/(?:^|\s)([a-z\s]{3,30}?)\s+(?:jaana|jana|tak)\b/);
  if (toOnly && !have.to) return { slot: "to", text: toOnly[1].replace(/^(mujhe|hum|ham|main)\s+/, "").trim() };
  const en = t.match(/\bto\s+([a-z\s]{3,30})$/);
  if (en && !have.to) return { slot: "to", text: en[1].trim() };
  return undefined;
}

function prefOf(text: string): Pref | undefined {
  if (RE.walk.test(text)) return "least_walking";
  if (RE.fast.test(text)) return "fastest";
  if (RE.cheap.test(text)) return "cheapest";
  return undefined;
}

// ---------- ride hailing, payment and in-ride questions ----------
const HAIL = {
  bike: /\b(bike|moto|two wheeler|scooty)\b|बाइक|பைக்|బైక్/i,
  xl: /\b(xl|suv|innova|ertiga|six seater|6 seater)\b/i,
  cab: /\b(cab|taxi|car|gaadi|gadi|sedan)\b|कैब|टैक्सी|गाड़ी|कार|டாக்ஸி|கார்|క్యాబ్|కారు/i,
  auto: /\b(auto|rickshaw|riksha|autorickshaw)\b|ऑटो|ओटो|रिक्शा|ஆட்டோ|ఆటో/i,
  verb: /\b(book|bulao|bula do|bulaiye|chahiye|mangwao|call|get me|order|kar do|karo)\b|बुक|बुलाओ|बुलाइए|चाहिए|மங்க|வேணும்|வேண்டும்|புக்|కావాలి|బుక్/i,
};
const APP_RE: [NonNullable<ParseResult["pickApp"]>, RegExp][] = [
  ["nammayatri", /namma\s?yatri|nama yatri|नम्मा\s?यात्री|நம்ம\s?யாத்ரி|నమ్మ\s?యాత్రి/i],
  ["rapido", /rapido|rapid o|रैपिडो|ரேபிடோ|ర్యాపిడో/i],
  ["uber", /\buber\b|उबर|ஊபர்|ఉబర్/i],
  ["ola", /\bola\b|ओला|ஓலா|ఓలా/i],
];
const PAY_RE = /(g\s?pay|google\s?pay|phone\s?pe|paytm|amazon\s?pay|bhim|wallet|uber cash|ola money|cash|baad mein|ride ke baad|end mein|जी\s?पे|गूगल\s?पे|फोन\s?पे|पेटीएम|वॉलेट|कैश|बाद में|ஜீ\s?பே|போன்\s?பே|வாலட்|గూగుల్\s?పే|ఫోన్\s?పే|వాలెట్)/i;
const RIDE_Q = {
  driver: /(driver kahan|driver kaha|driver kidhar|kab aayega|kab ayega|kitni der mein aayega|where is (the |my )?driver|ड्राइवर कहाँ|ड्राइवर कहां|कब आएगा|டிரைவர் எங்க|డ్రైవర్ ఎక్కడ)/i,
  otp: /\botp\b|ओटीपी|ஓடிபி|ఓటీపీ/i,
  next: /(aage kya|ab kya karna|ab kya karun|next step|what next|what do i do|आगे क्या|अब क्या|அடுத்து என்ன|తర్వాత ఏమి)/i,
  map: /(map dikha|show (me )?(the )?map|naksha|नक्शा|मैप दिखा|மேப் காட்டு|வரைபடம்|మ్యాప్ చూపించు)/i,
};

export function appIn(text: string): ParseResult["pickApp"] {
  for (const [id, re] of APP_RE) if (re.test(text)) return id;
  return undefined;
}
function hailIn(text: string): ParseResult["hail"] {
  const app = appIn(text);
  const kind = HAIL.bike.test(text) ? "bike" : HAIL.xl.test(text) ? "xl" : HAIL.auto.test(text) ? "auto" : HAIL.cab.test(text) ? "cab" : undefined;
  if (!kind && !app) return undefined;
  return { kind, app };
}

/** Parse one utterance in the context of a city. */
export function parse(text: string, city: City): ParseResult {
  const lang = detectLang(text);
  const lower = text.toLowerCase();
  const lowerT = normalize(text);
  const base: ParseResult = { raw: text, lang, intent: "unknown", guesses: [] };
  const both = (re: RegExp) => re.test(lower) || re.test(lowerT);

  if (both(RE.stop)) return { ...base, intent: "stop" };
  if (both(RIDE_Q.driver)) return { ...base, intent: "driver_status" };
  if (both(RIDE_Q.otp)) return { ...base, intent: "otp" };
  if (both(RIDE_Q.next)) return { ...base, intent: "next_step" };
  if (both(RIDE_Q.map)) return { ...base, intent: "show_map" };
  if (RE.next.test(lower) || RE.next.test(lowerT)) return { ...base, intent: "next_station" };
  if (RE.auto.test(lower) || RE.auto.test(lowerT)) return { ...base, intent: "auto_where" };
  if (RE.time.test(lower) || RE.time.test(lowerT)) return { ...base, intent: "time_left" };
  if (RE.ride.test(lower) || RE.ride.test(lowerT)) return { ...base, intent: "start_ride" };

  let { matches, guesses } = findPlaces(text, city);
  let cityId: string | undefined;
  if (matches.length === 0) {
    // Maybe they're talking about another city we know.
    for (const other of CITIES) {
      if (other.id === city.id) continue;
      const r = findPlaces(text, other);
      if (r.matches.length) { matches = r.matches; guesses = r.guesses; cityId = other.id; city = other; break; }
    }
  }

  const pax = parsePax(text);
  const isReturn = RE.ret.test(lower) || RE.ret.test(lowerT) ? true : undefined;
  const pref = prefOf(lower) ?? prefOf(lowerT);
  const wheelchair = RE.wheelchair.test(lower) || undefined;
  const words = lowerT.split(" ").filter(Boolean).length;

  if (matches.length) {
    const roles = rolesFor(text, matches);
    const result: ParseResult = { ...base, intent: "trip", guesses, pax, isReturn, pref: wheelchair ? "least_walking" : pref, wheelchair, cityId };
    const ambFrom = ambiguityFor(roles.from, city);
    const ambTo = ambiguityFor(roles.to, city);
    if (ambTo) result.ambiguous = { slot: "to", options: ambTo };
    else if (ambFrom) result.ambiguous = { slot: "from", options: ambFrom };
    result.from = roles.from?.landmark;
    result.to = roles.to?.landmark;
    if (!result.from || !result.to) result.unknownPlace = unknownPlaceFrom(text, roles);
    const hail = hailIn(text);
    if (hail && (hail.app || both(HAIL.verb) || !both(/metro|bus|train|मेट्रो|बस|ट्रेन/i))) result.hail = hail;
    if (both(PAY_RE)) result.payText = true;
    return result;
  }

  // No places: short replies are confirmations / denials / preference changes / app or payment picks.
  const isConfirm = RE.confirm.test(lower) || RE.confirm.test(lowerT);
  const isDeny = RE.deny.test(lower) || RE.deny.test(lowerT);
  const pickApp = appIn(lower) ?? appIn(lowerT);
  const hasPay = both(PAY_RE);
  if (isDeny && words <= 8) return { ...base, intent: "deny", pref, pax, isReturn, guesses, pickApp };
  if (hasPay && words <= 10) return { ...base, intent: "pay_method", payText: true, guesses, pickApp };
  if (pickApp && words <= 7) return { ...base, intent: "confirm", pickApp, guesses };
  if (isConfirm && words <= 6) return { ...base, intent: "confirm", guesses };
  const hail = hailIn(text);
  if (hail && both(HAIL.verb)) return { ...base, intent: "trip", hail, pax, guesses };
  if (pref || pax || isReturn) return { ...base, intent: "trip", pref, pax, isReturn, wheelchair, guesses };

  const unknownPlace = unknownPlaceFrom(text, {});
  return { ...base, intent: unknownPlace ? "trip" : "unknown", unknownPlace, guesses };
}

export type { Intent };
