// Turn-by-turn guidance for a multi-leg journey, and the upfront cost split
// ("pay now" tickets vs "pay on the way" autos), in the rider's language.

import { nameIn } from "./data";
import type { Leg, LangCode, Plan } from "./types";

export interface GuideStep { mode: Leg["mode"]; title: string; detail: string; say: string; minutes: number; fare: number }

const n = (x: Leg["from"], L: LangCode) => nameIn(x, L === "hinglish" ? "en" : L);

function stepFor(l: Leg, L: LangCode, dirs: number): GuideStep {
  const from = n(l.from, L), to = n(l.to, L);
  const stops = l.stops ? l.stops.length - 1 : 0;
  const end = l.stops ? n(l.stops[l.stops.length - 1], L) : to;
  const fare = l.fareTotal * dirs;
  const T: Record<string, Record<LangCode, [string, string]>> = {
    walk: {
      hinglish: [`${to} tak paidal`, `${l.km} km, lagbhag ${l.minutes} minute. Signboard follow kijiye.`],
      hi: [`${to} तक पैदल`, `${l.km} किमी, लगभग ${l.minutes} मिनट।`],
      en: [`Walk to ${to}`, `${l.km} km, about ${l.minutes} min. Follow the signs.`],
      ta: [`${to} வரை நடை`, `${l.km} கி.மீ, சுமார் ${l.minutes} நிமிடம்.`],
      te: [`${to} వరకు నడవండి`, `${l.km} కి.మీ, సుమారు ${l.minutes} నిమిషాలు.`],
    },
    auto: {
      hinglish: [`${from} se ${to} auto`, `Bolq sabse sasta app dhundh kar book karega. Kiraya lagbhag ₹${l.unitFare}, ride ke baad UPI se apne aap.`],
      hi: [`${from} से ${to} ऑटो`, `बोल्क सबसे सस्ता ऐप ढूंढकर बुक करेगा। किराया लगभग ₹${l.unitFare}।`],
      en: [`Auto from ${from} to ${to}`, `Bolq books the cheapest app for you. About ₹${l.unitFare}, paid by UPI at the end.`],
      ta: [`${from} இருந்து ${to} ஆட்டோ`, `சுமார் ₹${l.unitFare}. Bolq மலிவான ஆப்பில் புக் செய்யும்.`],
      te: [`${from} నుండి ${to} ఆటో`, `సుమారు ₹${l.unitFare}. Bolq చవకైన యాప్‌లో బుక్ చేస్తుంది.`],
    },
    metro: {
      hinglish: [`${from} se ${l.line} metro`, `${end} ki taraf, ${stops} stop. ${to} par utariye. Gate par apna Bolq QR dikhaiye.`],
      hi: [`${from} से ${l.line} मेट्रो`, `${stops} स्टॉप, ${to} पर उतरिए। गेट पर बोल्क क्यूआर दिखाइए।`],
      en: [`${l.line} metro from ${from}`, `${stops} stops towards ${end}. Get off at ${to}. Show your Bolq QR at the gate.`],
      ta: [`${from} இருந்து ${l.line} மெட்ரோ`, `${stops} நிறுத்தங்கள். ${to}-ல் இறங்குங்கள்.`],
      te: [`${from} నుండి ${l.line} మెట్రో`, `${stops} స్టాప్‌లు. ${to}లో దిగండి.`],
    },
    train: {
      hinglish: [`${from} se local train`, `${l.line}. ${stops} station ke baad ${to} par utariye. Ticket Bolq QR mein hai.`],
      hi: [`${from} से लोकल ट्रेन`, `${stops} स्टेशन के बाद ${to} पर उतरिए।`],
      en: [`Suburban train from ${from}`, `${l.line}. Get off at ${to} after ${stops} stations. Your ticket is in the Bolq QR.`],
      ta: [`${from} இருந்து மின்சார ரயில்`, `${stops} நிலையங்களுக்குப் பிறகு ${to}-ல் இறங்குங்கள்.`],
      te: [`${from} నుండి లోకల్ రైలు`, `${stops} స్టేషన్ల తర్వాత ${to}లో దిగండి.`],
    },
    bus: {
      hinglish: [`${from} se ${l.line}`, `${stops} stop, ${to} par utariye. Conductor ko Bolq QR dikhaiye.`],
      hi: [`${from} से ${l.line}`, `${stops} स्टॉप, ${to} पर उतरिए।`],
      en: [`${l.line} from ${from}`, `${stops} stops, get off at ${to}. Show the conductor your Bolq QR.`],
      ta: [`${from} இருந்து ${l.line}`, `${stops} நிறுத்தங்கள், ${to}-ல் இறங்குங்கள்.`],
      te: [`${from} నుండి ${l.line}`, `${stops} స్టాప్‌లు, ${to}లో దిగండి.`],
    },
  };
  const [title, detail] = T[l.mode][L];
  return { mode: l.mode, title, detail, say: `${title}. ${detail}`, minutes: l.minutes, fare };
}

export function guide(p: Plan, L: LangCode): GuideStep[] {
  const dirs = p.isReturn ? 2 : 1;
  return p.legs.map((l) => stepFor(l, L, dirs));
}

/** What gets paid now (one QR for metro/train/bus) vs on the way (autos, paid to the driver at the end). */
export function costSplit(p: Plan) {
  const dirs = p.isReturn ? 2 : 1;
  const later = p.legs.filter((l) => l.mode === "auto").reduce((s, l) => s + l.fareTotal * dirs, 0);
  const now = p.total - later;
  return { now, later, total: p.total };
}
