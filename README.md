# Bolq · one voice for every ride

**Say where you're going, in any Indian language. Bolq's agents compare metro, local trains, autos, Uber, Ola, Rapido and Namma Yatri, then book and pay with the UPI app or wallet you already use. No app switching.**

> "Bengaluru airport se Google campus jaana hai, sabse sasta"
> → *"Cheapest: airport train + Purple Line, ₹197. Fastest: cab, about 70 minutes. Namma Yatri has the best cab."* → "Namma Yatri wala, book karo" → driver, plate and **OTP** read out → at the end Bolq pays the driver's UPI QR after a simple "haan".

> "Kal subah 8 baje Rajiv Chowk se Delhi airport, metro se"
> → auto to Shivaji Stadium, then Airport Express, ₹73 in all; the ₹43 metro ticket is bought now as one QR, and "aage kya karna hai?" guides you stop by stop.

**Try it:** open **https://bolq.vercel.app** in Chrome on your phone or laptop, or install the Android app from the [latest release](https://github.com/ashfaque-rifaye/bolq/releases/latest). Allow the microphone and location, then just talk.

## Available on Android and on the web
- **Android app** (native, Capacitor): `android/` holds the full Android Studio project. Build the APK with `npm run android` (output: `android/app/build/outputs/apk/debug/app-debug.apk`). It uses the phone's own microphone and GPS permissions.
- **Web / PWA:** `docker compose up --build`, then open **http://localhost:3000** in Chrome (desktop or Android). Installable as an app from the browser menu.

The Android app talks to a Bolq server (the release build uses https://bolq.vercel.app). Point it at your own when building:
```bash
VITE_API_BASE=http://<your-laptop-ip>:3000 npm run android
```

### Hosting on Vercel
`npm run deploy` bundles the API into one Vercel function (`api/index.js`) and deploys the web app with it. Google voice and Gemini use **keyless** sign-in: Vercel's OIDC identity is exchanged through Google Workload Identity Federation for a service account that can only call Vertex AI and Speech (set `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `GOOGLE_CLOUD_PROJECT`). No API keys are stored on Vercel. A shared spending cap (`LLM_BUDGET_USD` overall, `LLM_DAILY_USD` per day) uses Upstash Redis when its `KV_REST_API_*` variables are present; paid voice also has a per-person limit and falls back to the phone's own speech.

## Run it
```bash
docker compose up --build
```
Open **http://localhost:3000**. No API keys or `.env` needed: speech falls back to the browser, understanding to the built-in rules.

Optional keys (see `.env.example`): a Google Cloud project for **Chirp 3 HD** voices and **Chirp 3** speech recognition; `ANTHROPIC_API_KEY` and/or Gemini for understanding unusual sentences and free questions.

Development: `npm install`, `npm run dev` (web :5173, API :8787), `npm test`.

## What it does
- **Voice-first setup in about 40 seconds:** Bolq asks your name, your location, then finds the ride and UPI apps on your phone, reads how you pay in each one (pre-selected, editable), and sets a weekly voice-pay limit you approve once in your own UPI app's PIN screen.
- **Remembers how you travel:** trip history from the ride apps you link (and Bolq's own bookings) powers *"Around now you usually take Rapido to Tidel Park, ₹96. Same again?"* the moment you start talking.
- **Real places, real maps, all of India:** any landmark, station or address (OpenStreetMap / Photon), biased to your city, with a "did you mean…?" check when speech mishears a local name. Light (CARTO Voyager) and dark (CARTO Dark Matter) street maps, with OpenFreeMap as a fallback.
- **Every way to go:** autos, cabs and bike taxis on real roads (OSRM); every metro and suburban line in India from OpenStreetMap (Delhi, Bengaluru, Chennai, Mumbai, Kolkata, Hyderabad, Pune, Ahmedabad, Kochi, Jaipur, Lucknow and more), with interchanges, walking and first/last-mile autos. Each option shows times, total cost, pay-now vs on-the-way, and tags (best, cheapest, fastest, least walking).
- **Schedule properly:** a day + time picker (or just say "kal subah 8 baje"). Scheduled rides are booked 15 minutes before pickup; as the driver arrives (say, when your flight lands) Bolq tells you who's coming, the plate and the **OTP**.
- **Your rides in one place:** every booking with app, driver, vehicle, plate, OTP and time; ask "OTP kya hai?" or "driver kahan hai?" any time.
- **Pay by voice, safely:**

| Amount | Approval |
|---|---|
| Under ₹100, within your weekly limit | Voice alone ("haan") |
| ₹100–₹500 | Voice + fingerprint/face |
| Over ₹500, over the limit, or unusual | UPI PIN, typed in your UPI app's own screen |

- **Any device:** phone-first; on wide screens (Galaxy Z Fold open, dual-screen phones, tablets) the map and plan sit side by side.

## AI models, metering and budget
Every model call goes through one gateway (`server/llm.ts`): Claude **Haiku** first (Sonnet is the only other Claude model allowed), then Gemini via **Vertex AI**, then **AI Studio**. Each call is logged with tokens, cost, latency and status to `data/usage.json`; a hard cap (`LLM_BUDGET_USD`, default $2) stops all calls when reached; endpoint health is shown in **Settings → AI models & cost**, at `GET /api/usage`, and with `npm run usage`. Rules handle common sentences, so most requests never call a model.

## Architecture
```
React + Vite app (Android via Capacitor, and PWA)
  src/lib/agent.ts       the voice agent (plan, compare agents, pay, live ride, settle)
  src/lib/history.ts     trip history from linked ride apps → "the usual" suggestions
  src/lib/bookings.ts    every ride: app, driver, plate, OTP; scheduled-ride watcher
  shared/extract.ts      fast rules: from, to, when, mode, people, preference
  shared/trip.ts         fares (metro slabs per city, auto tariffs, cabs, bikes), app quotes
  shared/payments.ts     tiered voice-pay approval
Express server
  /api/understand        rules → Claude Haiku / Gemini, city-aware place correction
  /api/geo/*             Photon search + reverse geocoding, OSRM routes
  /api/trip/plan         multimodal planner over India's metro + suburban network
  /api/tts, /api/stt     Chirp 3 HD voices / Chirp 3 recognition (browser speech without a key)
  /api/onboard           AI reading of setup answers the rules miss
```

## What's real and what isn't yet
| Part | Status |
|---|---|
| Voice understanding, places, maps, routes, transit network, fares, payment tiers, QR tickets | Working |
| Chirp 3 HD voice and Chirp 3 recognition | Working with a Google Cloud project; browser speech otherwise |
| Ride apps (linking, quotes, booking, drivers, OTP) and UPI payments | Demo flows with realistic pricing. The real path is Namma Yatri over the open ONDC/Beckn network, partner APIs for the others, and a UPI PSP (UPI Lite for PIN-less small fares). |

## Credits
Map data © OpenStreetMap contributors; basemaps © CARTO and OpenFreeMap. App icons for Uber, Ola, Rapido, Namma Yatri and the UPI apps are their official store icons, used to identify those apps. The Bolq logo and the intro's motion clips were made with Google Flow.
