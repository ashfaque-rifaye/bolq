// Everything Bolq says, in the language the user spoke.
// Hinglish replies are *shown* in Roman script but *spoken* from the Devanagari line,
// because Hindi TTS voices read Devanagari far more naturally.

import { nameIn } from "./data";
import type { LangCode, Mode, Names, Plan } from "./types";

export interface Line { show: string; say: string; ttsLang: string }

const TTS: Record<LangCode, string> = { hinglish: "hi-IN", hi: "hi-IN", en: "en-IN", ta: "ta-IN", te: "te-IN" };

type Five = Record<LangCode, string>;
function line(lang: LangCode, t: Five): Line {
  const show = t[lang];
  const say = lang === "hinglish" ? t.hi : show;
  return { show, say, ttsLang: TTS[lang] };
}

const MODE: Record<Mode, Five> = {
  walk: { hinglish: "paidal", hi: "पैदल", en: "walk", ta: "நடை", te: "నడక" },
  auto: { hinglish: "auto", hi: "ऑटो", en: "auto", ta: "ஆட்டோ", te: "ఆటో" },
  bus: { hinglish: "bus", hi: "बस", en: "bus", ta: "பஸ்", te: "బస్సు" },
  metro: { hinglish: "metro", hi: "मेट्रो", en: "metro", ta: "மெட்ரோ", te: "మెట్రో" },
  train: { hinglish: "local train", hi: "लोकल ट्रेन", en: "train", ta: "மின்சார ரயில்", te: "లోకల్ రైలు" },
};
export const modeName = (m: Mode, lang: LangCode) => MODE[m][lang];

const n = (x: Names, lang: LangCode) => nameIn(x, lang === "hinglish" ? "en" : lang);
const nHi = (x: Names) => nameIn(x, "hi");

function sequence(modes: Mode[], lang: LangCode, forSpeech = false): string {
  const l = forSpeech && lang === "hinglish" ? "hi" : lang;
  const words = modes.map((m) => MODE[m][l]);
  const join: Record<LangCode, [string, string]> = {
    hinglish: ["Pehle ", ", phir "], hi: ["पहले ", ", फिर "], en: ["First ", ", then "],
    ta: ["முதலில் ", ", பிறகு "], te: ["ముందు ", ", తర్వాత "],
  };
  if (words.length === 1) {
    const only: Five = { hinglish: `Seedha ${words[0]}`, hi: `सीधा ${words[0]}`, en: `Straight by ${words[0]}`, ta: `நேராக ${words[0]}`, te: `నేరుగా ${words[0]}` };
    return only[l];
  }
  return join[l][0] + words.join(join[l][1]);
}

export const say = {
  greet: (lang: LangCode) => line(lang, {
    hinglish: "Namaste! Kahan jaana hai? Bas bol dijiye.",
    hi: "नमस्ते! कहाँ जाना है? बस बोल दीजिए।",
    en: "Namaste! Where would you like to go? Just say it.",
    ta: "வணக்கம்! எங்கே போகணும்? சொல்லுங்க.",
    te: "నమస్కారం! ఎక్కడికి వెళ్లాలి? చెప్పండి.",
  }),
  silence: (lang: LangCode) => line(lang, {
    hinglish: "Kahan jaana hai?", hi: "कहाँ जाना है?", en: "Where do you want to go?", ta: "எங்கே போகணும்?", te: "ఎక్కడికి వెళ్లాలి?",
  }),
  sorry: (lang: LangCode) => line(lang, {
    hinglish: "Maaf kijiye, phir se boliye.", hi: "माफ़ कीजिए, फिर से बोलिए।", en: "Sorry, please say that again.",
    ta: "மன்னிக்கவும், மீண்டும் சொல்லுங்க.", te: "క్షమించండి, మళ్ళీ చెప్పండి.",
  }),
  sorryChoices: (lang: LangCode) => line(lang, {
    hinglish: "Samajh nahi aaya. Neeche se jagah chuniye, ya likh dijiye.",
    hi: "समझ नहीं आया। नीचे से जगह चुनिए, या लिख दीजिए।",
    en: "I didn't catch that. Pick a place below, or type it.",
    ta: "புரியவில்லை. கீழே இடத்தைத் தேர்ந்தெடுங்கள், அல்லது தட்டச்சு செய்யுங்கள்.",
    te: "అర్థం కాలేదు. కింద స్థలాన్ని ఎంచుకోండి, లేదా టైప్ చేయండి.",
  }),
  askFrom: (lang: LangCode, to: Names) => line(lang, {
    hinglish: `${n(to, lang)} jaana hai. Aap abhi kahan se nikal rahe hain?`,
    hi: `${nHi(to)} जाना है। आप अभी कहाँ से निकल रहे हैं?`,
    en: `Going to ${n(to, lang)}. Where are you starting from?`,
    ta: `${n(to, lang)} போகணும். எங்கிருந்து கிளம்புறீங்க?`,
    te: `${n(to, lang)}కి వెళ్ళాలి. ఎక్కడి నుండి బయలుదేరుతున్నారు?`,
  }),
  askTo: (lang: LangCode, from: Names) => line(lang, {
    hinglish: `${n(from, lang)} se kahan jaana hai?`,
    hi: `${nHi(from)} से कहाँ जाना है?`,
    en: `From ${n(from, lang)} to where?`,
    ta: `${n(from, lang)} இருந்து எங்கே போகணும்?`,
    te: `${n(from, lang)} నుండి ఎక్కడికి?`,
  }),
  ambiguous: (lang: LangCode, opts: Names[]) => {
    const a = opts.map((o) => n(o, lang));
    const h = opts.map(nHi);
    return line(lang, {
      hinglish: `${a.join(" ya ")}?`, hi: `${h.join(" या ")}?`, en: `Did you mean ${a.join(" or ")}?`,
      ta: `${a.join(" அல்லது ")}?`, te: `${a.join(" లేదా ")}?`,
    });
  },
  unknown: (lang: LangCode, place: string) => line(lang, {
    hinglish: `"${place}" mujhe nahi mila. Uske paas koi jaani-maani jagah bataiye?`,
    hi: `"${place}" मुझे नहीं मिला। उसके पास कोई जानी-मानी जगह बताइए?`,
    en: `I couldn't find "${place}". Can you name a well-known place near it?`,
    ta: `"${place}" கிடைக்கவில்லை. அதன் அருகில் உள்ள பிரபலமான இடத்தைச் சொல்லுங்க?`,
    te: `"${place}" దొరకలేదు. దాని దగ్గర ఉన్న ప్రసిద్ధ స్థలం చెప్పండి?`,
  }),
  switchedCity: (lang: LangCode, city: Names) => line(lang, {
    hinglish: `${n(city, lang)} ke liye dekh rahi hoon.`, hi: `${nHi(city)} के लिए देख रही हूँ।`, en: `Looking in ${n(city, lang)}.`,
    ta: `${n(city, lang)}-ல் பார்க்கிறேன்.`, te: `${n(city, lang)}లో చూస్తున్నాను.`,
  }),
  plan: (lang: LangCode, p: Plan) => {
    const modes = p.legs.filter((l) => !(l.mode === "walk" && l.minutes <= 3)).map((l) => l.mode);
    const seqShow = sequence(modes.length ? modes : ["walk"], lang);
    const seqHi = sequence(modes.length ? modes : ["walk"], "hi");
    const pct = p.discount.pct;
    const pax = p.pax;
    const t = p.total, m = p.minutes;
    return line(lang, {
      hinglish: `${pax > 1 ? `${pax} logon ke liye ` : ""}${n(p.from, lang)} se ${n(p.to, lang)}. ${seqShow}. Lagbhag ${m} minute. Total ${t} rupaye${pct ? `, metro par ${pct}% chhoot mili` : ""}${p.isReturn ? " (aana-jaana dono)" : ""}. Book karun?`,
      hi: `${pax > 1 ? `${pax} लोगों के लिए ` : ""}${nHi(p.from)} से ${nHi(p.to)}। ${seqHi}। लगभग ${m} मिनट। कुल ${t} रुपये${pct ? `, मेट्रो पर ${pct}% छूट मिली` : ""}${p.isReturn ? " (आना-जाना दोनों)" : ""}। बुक करूँ?`,
      en: `${pax > 1 ? `For ${pax} people, ` : ""}${n(p.from, lang)} to ${n(p.to, lang)}. ${seqShow}. About ${m} minutes. Total ₹${t}${pct ? `, with ${pct}% off the metro` : ""}${p.isReturn ? " (return included)" : ""}. Shall I book it?`,
      ta: `${pax > 1 ? `${pax} பேருக்கு, ` : ""}${n(p.from, lang)} இருந்து ${n(p.to, lang)}. ${seqShow}. சுமார் ${m} நிமிடம். மொத்தம் ${t} ரூபாய்${p.isReturn ? " (போக வர)" : ""}. புக் பண்ணட்டுமா?`,
      te: `${pax > 1 ? `${pax} మందికి, ` : ""}${n(p.from, lang)} నుండి ${n(p.to, lang)}. ${seqShow}. సుమారు ${m} నిమిషాలు. మొత్తం ${t} రూపాయలు${p.isReturn ? " (వెళ్ళి రావడం)" : ""}. బుక్ చేయనా?`,
    });
  },
  whatToChange: (lang: LangCode) => line(lang, {
    hinglish: "Kya badlun? Sabse sasta, sabse jaldi, ya kam chalna?",
    hi: "क्या बदलूँ? सबसे सस्ता, सबसे जल्दी, या कम चलना?",
    en: "What should I change? Cheapest, fastest, or least walking?",
    ta: "எதை மாற்றணும்? மலிவானது, சீக்கிரம், அல்லது குறைந்த நடை?",
    te: "ఏమి మార్చాలి? చవకైనది, త్వరగా, లేదా తక్కువ నడక?",
  }),
  payVoice: (lang: LangCode, amt: number) => line(lang, {
    hinglish: `Ho gaya! ${amt} rupaye aapki travel limit se diye.`,
    hi: `हो गया! ${amt} रुपये आपकी ट्रैवल लिमिट से दिए।`,
    en: `Done! Paid ₹${amt} from your travel limit.`,
    ta: `முடிந்தது! உங்கள் பயண வரம்பில் இருந்து ${amt} ரூபாய் செலுத்தப்பட்டது.`,
    te: `అయిపోయింది! మీ ప్రయాణ పరిమితి నుండి ${amt} రూపాయలు చెల్లించాం.`,
  }),
  payBiometric: (lang: LangCode, amt: number) => line(lang, {
    hinglish: `${amt} rupaye ke liye fingerprint lagaiye.`,
    hi: `${amt} रुपये के लिए फिंगरप्रिंट लगाइए।`,
    en: `Please confirm ₹${amt} with your fingerprint.`,
    ta: `${amt} ரூபாய்க்கு கைரேகை வைக்கவும்.`,
    te: `${amt} రూపాయలకు వేలిముద్ర వేయండి.`,
  }),
  payPin: (lang: LangCode, amt: number, reason: string) => {
    const why: Record<string, Five> = {
      large: { hinglish: "Yeh bada payment hai.", hi: "यह बड़ा पेमेंट है।", en: "This is a large payment.", ta: "இது பெரிய தொகை.", te: "ఇది పెద్ద చెల్లింపు." },
      over_limit: { hinglish: "Yeh aapki hafte ki limit se zyada hai.", hi: "यह आपकी हफ़्ते की लिमिट से ज़्यादा है।", en: "This is over your weekly limit.", ta: "இது உங்கள் வார வரம்பை விட அதிகம்.", te: "ఇది మీ వారపు పరిమితి కంటే ఎక్కువ." },
      voice_pay_off: { hinglish: "Voice payment band hai.", hi: "वॉइस पेमेंट बंद है।", en: "Voice payments are off.", ta: "குரல் கட்டணம் நிறுத்தப்பட்டுள்ளது.", te: "వాయిస్ చెల్లింపు ఆఫ్‌లో ఉంది." },
      unusual: { hinglish: "Yeh payment thoda alag lag raha hai.", hi: "यह पेमेंट थोड़ा अलग लग रहा है।", en: "This payment looks unusual.", ta: "இந்த கட்டணம் வழக்கத்துக்கு மாறானது.", te: "ఈ చెల్లింపు అసాధారణంగా ఉంది." },
    };
    const w = why[reason] ?? why.large;
    return line(lang, {
      hinglish: `${w.hinglish} ${amt} rupaye ke liye UPI PIN daaliye.`,
      hi: `${w.hi} ${amt} रुपये के लिए यूपीआई पिन डालिए।`,
      en: `${w.en} Enter your UPI PIN for ₹${amt}.`,
      ta: `${w.ta} ${amt} ரூபாய்க்கு UPI PIN உள்ளிடவும்.`,
      te: `${w.te} ${amt} రూపాయలకు UPI PIN ఎంటర్ చేయండి.`,
    });
  },
  booked: (lang: LangCode, p: Plan) => line(lang, {
    hinglish: `Ticket ready hai. Ek hi QR code mein poori yatra, ${p.pax > 1 ? `${p.pax} logon ke liye` : "aapke liye"}. Shubh yatra!`,
    hi: `टिकट तैयार है। एक ही क्यूआर कोड में पूरी यात्रा, ${p.pax > 1 ? `${p.pax} लोगों के लिए` : "आपके लिए"}। शुभ यात्रा!`,
    en: `Your ticket is ready. One QR code for the whole trip${p.pax > 1 ? `, for ${p.pax} people` : ""}. Have a good journey!`,
    ta: `டிக்கெட் தயார். முழு பயணத்துக்கும் ஒரே QR குறியீடு. இனிய பயணம்!`,
    te: `టికెట్ సిద్ధం. మొత్తం ప్రయాణానికి ఒకే QR కోడ్. శుభ ప్రయాణం!`,
  }),
  offlineBooked: (lang: LangCode) => line(lang, {
    hinglish: "Internet nahi hai. Ticket save hai, net aate hi confirm ho jayega.",
    hi: "इंटरनेट नहीं है। टिकट सेव है, नेट आते ही कन्फ़र्म हो जाएगा।",
    en: "You're offline. The ticket is saved and will confirm when you're back online.",
    ta: "இணையம் இல்லை. டிக்கெட் சேமிக்கப்பட்டது, இணையம் வந்ததும் உறுதியாகும்.",
    te: "ఇంటర్నెట్ లేదు. టికెట్ సేవ్ అయింది, నెట్ రాగానే కన్ఫర్మ్ అవుతుంది.",
  }),
  cancelled: (lang: LangCode) => line(lang, {
    hinglish: "Theek hai, sab rok diya.", hi: "ठीक है, सब रोक दिया।", en: "Okay, I've stopped everything.",
    ta: "சரி, எல்லாவற்றையும் நிறுத்திவிட்டேன்.", te: "సరే, అన్నీ ఆపేశాను.",
  }),
  nextStation: (lang: LangCode, stop: Names, mins: number) => line(lang, {
    hinglish: `Agla stop ${n(stop, lang)} hai, lagbhag ${mins} minute mein.`,
    hi: `अगला स्टॉप ${nHi(stop)} है, लगभग ${mins} मिनट में।`,
    en: `Next stop is ${n(stop, lang)}, in about ${mins} minutes.`,
    ta: `அடுத்த நிறுத்தம் ${n(stop, lang)}, சுமார் ${mins} நிமிடத்தில்.`,
    te: `తదుపరి స్టాప్ ${n(stop, lang)}, సుమారు ${mins} నిమిషాల్లో.`,
  }),
  autoWhere: (lang: LangCode, station: Names, gate: string | number) => line(lang, {
    hinglish: `${n(station, lang)} ke gate ${gate} ke bahar auto stand hai.`,
    hi: `${nHi(station)} के गेट ${gate} के बाहर ऑटो स्टैंड है।`,
    en: `There's an auto stand outside gate ${gate} at ${n(station, lang)}.`,
    ta: `${n(station, lang)} கேட் ${gate} வெளியே ஆட்டோ ஸ்டாண்ட் உள்ளது.`,
    te: `${n(station, lang)} గేట్ ${gate} బయట ఆటో స్టాండ్ ఉంది.`,
  }),
  autoNotNeeded: (lang: LangCode) => line(lang, {
    hinglish: "Is yatra mein auto ki zaroorat nahi hai.", hi: "इस यात्रा में ऑटो की ज़रूरत नहीं है।", en: "You don't need an auto on this trip.",
    ta: "இந்த பயணத்தில் ஆட்டோ தேவையில்லை.", te: "ఈ ప్రయాణంలో ఆటో అవసరం లేదు.",
  }),
  timeLeft: (lang: LangCode, mins: number) => line(lang, {
    hinglish: `Lagbhag ${mins} minute aur.`, hi: `लगभग ${mins} मिनट और।`, en: `About ${mins} more minutes.`,
    ta: `இன்னும் சுமார் ${mins} நிமிடம்.`, te: `ఇంకా సుమారు ${mins} నిమిషాలు.`,
  }),
  changeHere: (lang: LangCode, at: Names, mode: Mode) => line(lang, {
    hinglish: `${n(at, lang)} aa gaya. Ab ${MODE[mode].hinglish} lijiye.`,
    hi: `${nHi(at)} आ गया। अब ${MODE[mode].hi} लीजिए।`,
    en: `${n(at, lang)} is here. Now take the ${MODE[mode].en}.`,
    ta: `${n(at, lang)} வந்துவிட்டது. இப்போது ${MODE[mode].ta} எடுங்கள்.`,
    te: `${n(at, lang)} వచ్చింది. ఇప్పుడు ${MODE[mode].te} ఎక్కండి.`,
  }),
  arrived: (lang: LangCode, to: Names) => line(lang, {
    hinglish: `Aap ${n(to, lang)} pahunch gaye. Shubh din!`, hi: `आप ${nHi(to)} पहुँच गए। शुभ दिन!`, en: `You've reached ${n(to, lang)}. Have a good day!`,
    ta: `நீங்கள் ${n(to, lang)} வந்துவிட்டீர்கள்!`, te: `మీరు ${n(to, lang)} చేరుకున్నారు!`,
  }),
  noRide: (lang: LangCode) => line(lang, {
    hinglish: "Abhi koi yatra chal nahi rahi. Pehle ticket book kijiye.", hi: "अभी कोई यात्रा चल नहीं रही। पहले टिकट बुक कीजिए।",
    en: "No trip is running right now. Book a ticket first.", ta: "இப்போது பயணம் இல்லை. முதலில் டிக்கெட் புக் செய்யுங்கள்.",
    te: "ఇప్పుడు ప్రయాణం లేదు. ముందు టికెట్ బుక్ చేయండి.",
  }),
  limitSet: (lang: LangCode, amt: number) => line(lang, {
    hinglish: `Theek hai. Har hafte ${amt} rupaye tak ke chhote kiraye aap bolkar de sakte hain.`,
    hi: `ठीक है। हर हफ़्ते ${amt} रुपये तक के छोटे किराए आप बोलकर दे सकते हैं।`,
    en: `Done. You can pay small fares by voice, up to ₹${amt} a week.`,
    ta: `சரி. வாரத்துக்கு ${amt} ரூபாய் வரை சிறிய கட்டணங்களை குரலால் செலுத்தலாம்.`,
    te: `సరే. వారానికి ${amt} రూపాయల వరకు చిన్న ఛార్జీలను మాటతో చెల్లించవచ్చు.`,
  }),
};

// ---------- ride hailing ----------
export const hail = {
  searching: (lang: LangCode) => line(lang, {
    hinglish: "Uber, Ola, Rapido aur Namma Yatri mein daam dekh rahi hoon…",
    hi: "उबर, ओला, रैपिडो और नम्मा यात्री में दाम देख रही हूँ…",
    en: "Checking Uber, Ola, Rapido and Namma Yatri for you…",
    ta: "ஊபர், ஓலா, ரேபிடோ, நம்ம யாத்ரி விலைகளைப் பார்க்கிறேன்…",
    te: "ఉబర్, ఓలా, ర్యాపిడో, నమ్మ యాత్రిలో ధరలు చూస్తున్నాను…",
  }),
  offer: (lang: LangCode, a: { label: string; price: number; eta: number }, b?: { label: string; price: number; eta: number }) => line(lang, {
    hinglish: `${a.label} sabse achha hai: ₹${a.price}, ${a.eta} minute door.${b ? ` ${b.label} ₹${b.price}, ${b.eta} minute.` : ""} Kaunsa book karun?`,
    hi: `${a.label} सबसे अच्छा है: ${a.price} रुपये, ${a.eta} मिनट दूर।${b ? ` ${b.label} ${b.price} रुपये, ${b.eta} मिनट।` : ""} कौनसा बुक करूँ?`,
    en: `${a.label} is the best: ₹${a.price}, ${a.eta} minutes away.${b ? ` ${b.label} is ₹${b.price}, ${b.eta} minutes.` : ""} Which one should I book?`,
    ta: `${a.label} சிறந்தது: ${a.price} ரூபாய், ${a.eta} நிமிடத்தில்.${b ? ` ${b.label} ${b.price} ரூபாய்.` : ""} எதை புக் பண்ணட்டும்?`,
    te: `${a.label} ఉత్తమం: ${a.price} రూపాయలు, ${a.eta} నిమిషాల్లో.${b ? ` ${b.label} ${b.price} రూపాయలు.` : ""} ఏది బుక్ చేయాలి?`,
  }),
  askPay: (lang: LangCode, label: string, price: number, upi: string, wallet: string | null) => line(lang, {
    hinglish: `${label}, ₹${price}. Payment kaise karein? ${upi}${wallet ? `, ${wallet}` : ""}, ya ride ke baad?`,
    hi: `${label}, ${price} रुपये। पेमेंट कैसे करें? ${upi}${wallet ? `, ${wallet}` : ""}, या राइड के बाद?`,
    en: `${label}, ₹${price}. How would you like to pay? ${upi}${wallet ? `, ${wallet}` : ""}, or after the ride?`,
    ta: `${label}, ${price} ரூபாய். எப்படி பணம் செலுத்துவீர்கள்? ${upi}${wallet ? `, ${wallet}` : ""}, அல்லது பயணத்துக்குப் பிறகு?`,
    te: `${label}, ${price} రూపాయలు. ఎలా చెల్లిస్తారు? ${upi}${wallet ? `, ${wallet}` : ""}, లేదా ప్రయాణం తర్వాత?`,
  }),
  walletLow: (lang: LangCode, wallet: string, bal: number, upi: string) => line(lang, {
    hinglish: `${wallet} mein sirf ₹${bal} hain. ${upi} se karun?`,
    hi: `${wallet} में सिर्फ़ ${bal} रुपये हैं। ${upi} से करूँ?`,
    en: `${wallet} has only ₹${bal}. Shall I use ${upi}?`,
    ta: `${wallet}-ல் ${bal} ரூபாய் மட்டுமே உள்ளது. ${upi} பயன்படுத்தட்டுமா?`,
    te: `${wallet}లో ${bal} రూపాయలు మాత్రమే ఉన్నాయి. ${upi} వాడనా?`,
  }),
  booked: (lang: LangCode, d: { name: string; vehicle: string; plate: string; otp: string }, eta: number) => line(lang, {
    hinglish: `Book ho gaya! ${d.name}, ${d.vehicle}, ${d.plate}, ${eta} minute mein aa rahe hain. OTP ${d.otp.split("").join(" ")}.`,
    hi: `बुक हो गया! ${d.name}, ${d.vehicle}, ${eta} मिनट में आ रहे हैं। ओटीपी ${d.otp.split("").join(" ")}।`,
    en: `Booked! ${d.name} in a ${d.vehicle}, ${d.plate}, arriving in ${eta} minutes. Your OTP is ${d.otp.split("").join(" ")}.`,
    ta: `புக் ஆகிவிட்டது! ${d.name}, ${eta} நிமிடத்தில் வருகிறார். OTP ${d.otp.split("").join(" ")}.`,
    te: `బుక్ అయింది! ${d.name}, ${eta} నిమిషాల్లో వస్తున్నారు. OTP ${d.otp.split("").join(" ")}.`,
  }),
  driverStatus: (lang: LangCode, name: string, mins: number) => line(lang, mins <= 0 ? {
    hinglish: `${name} aa gaye hain. Pickup point par milein.`, hi: `${name} आ गए हैं। पिकअप पॉइंट पर मिलिए।`, en: `${name} has arrived at the pickup point.`, ta: `${name} வந்துவிட்டார்.`, te: `${name} వచ్చారు.`,
  } : {
    hinglish: `${name} ${mins} minute door hain.`, hi: `${name} ${mins} मिनट दूर हैं।`, en: `${name} is ${mins} minutes away.`, ta: `${name} ${mins} நிமிடம் தொலைவில்.`, te: `${name} ${mins} నిమిషాల దూరంలో ఉన్నారు.`,
  }),
  arrived: (lang: LangCode, name: string, otp: string) => line(lang, {
    hinglish: `${name} aa gaye. OTP ${otp.split("").join(" ")} batayiye.`, hi: `${name} आ गए। ओटीपी ${otp.split("").join(" ")} बताइए।`,
    en: `${name} is here. Share OTP ${otp.split("").join(" ")}.`, ta: `${name} வந்துவிட்டார். OTP ${otp.split("").join(" ")}.`, te: `${name} వచ్చారు. OTP ${otp.split("").join(" ")}.`,
  }),
  otp: (lang: LangCode, otp: string) => line(lang, {
    hinglish: `Aapka OTP ${otp.split("").join(" ")} hai.`, hi: `आपका ओटीपी ${otp.split("").join(" ")} है।`, en: `Your OTP is ${otp.split("").join(" ")}.`, ta: `உங்கள் OTP ${otp.split("").join(" ")}.`, te: `మీ OTP ${otp.split("").join(" ")}.`,
  }),
  started: (lang: LangCode, mins: number) => line(lang, {
    hinglish: `Ride shuru. Lagbhag ${mins} minute lagenge.`, hi: `राइड शुरू। लगभग ${mins} मिनट लगेंगे।`, en: `Ride started. About ${mins} minutes.`, ta: `பயணம் தொடங்கியது. சுமார் ${mins} நிமிடம்.`, te: `ప్రయాణం మొదలైంది. సుమారు ${mins} నిమిషాలు.`,
  }),
  settle: (lang: LangCode, name: string, amt: number, upi: string) => line(lang, {
    hinglish: `Pahunch gaye! ${name} ko ₹${amt} ${upi} se bhej doon?`, hi: `पहुँच गए! ${name} को ${amt} रुपये ${upi} से भेज दूँ?`,
    en: `You've arrived! Shall I pay ${name} ₹${amt} with ${upi}?`, ta: `வந்துவிட்டீர்கள்! ${name}-க்கு ${amt} ரூபாய் ${upi} மூலம் அனுப்பட்டுமா?`, te: `చేరుకున్నారు! ${name}కి ${amt} రూపాయలు ${upi}తో పంపనా?`,
  }),
  paidDriver: (lang: LangCode, name: string, amt: number) => line(lang, {
    hinglish: `₹${amt} ${name} ko bhej diye. Shukriya!`, hi: `${amt} रुपये ${name} को भेज दिए। शुक्रिया!`, en: `Sent ₹${amt} to ${name}. Thank you!`, ta: `${name}-க்கு ${amt} ரூபாய் அனுப்பப்பட்டது. நன்றி!`, te: `${name}కి ${amt} రూపాయలు పంపాను. ధన్యవాదాలు!`,
  }),
  paidWallet: (lang: LangCode, wallet: string, amt: number) => line(lang, {
    hinglish: `${wallet} se ₹${amt} kat gaye.`, hi: `${wallet} से ${amt} रुपये कट गए।`, en: `Paid ₹${amt} from ${wallet}.`, ta: `${wallet} மூலம் ${amt} ரூபாய் செலுத்தப்பட்டது.`, te: `${wallet} నుండి ${amt} రూపాయలు చెల్లించాం.`,
  }),
  payLater: (lang: LangCode, upi: string) => line(lang, {
    hinglish: `Theek hai, ride ke baad driver ke QR par ${upi} se apne aap pay ho jayega.`, hi: `ठीक है, राइड के बाद ड्राइवर के क्यूआर पर ${upi} से अपने आप पेमेंट हो जाएगा।`,
    en: `Okay. After the ride, Bolq pays the driver's QR with ${upi} for you.`, ta: `சரி. பயணம் முடிந்ததும் ${upi} மூலம் டிரைவருக்கு தானாக செலுத்தப்படும்.`, te: `సరే. ప్రయాణం తర్వాత ${upi}తో డ్రైవర్‌కి ఆటోమేటిక్‌గా చెల్లిస్తాను.`,
  }),
};

export const journey = {
  split: (lang: LangCode, now: number, later: number) => line(lang, {
    hinglish: `Abhi ₹${now} ka ek QR ticket, aur auto ke ₹${later} ride ke baad.`, hi: `अभी ${now} रुपये का एक क्यूआर टिकट, और ऑटो के ${later} रुपये राइड के बाद।`,
    en: `₹${now} now for one QR ticket, and ₹${later} for autos after each ride.`, ta: `இப்போது ${now} ரூபாய், ஆட்டோவுக்கு ${later} ரூபாய் பின்னர்.`, te: `ఇప్పుడు ${now} రూపాయలు, ఆటోకి ${later} రూపాయలు తర్వాత.`,
  }),
  step: (lang: LangCode, text: string): Line => ({ show: text, say: text, ttsLang: TTS[lang] }),
  map: (lang: LangCode) => line(lang, {
    hinglish: "Yeh raha aapka raasta, map par.", hi: "यह रहा आपका रास्ता, मैप पर।", en: "Here's your route on the map.", ta: "இதோ உங்கள் வழி, வரைபடத்தில்.", te: "ఇదిగో మీ మార్గం, మ్యాప్‌లో.",
  }),
};

export function ttsLangFor(lang: LangCode): string {
  return TTS[lang];
}
