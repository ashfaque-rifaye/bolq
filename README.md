<p align="center">
  <img src="public/brand/icon-512.png" width="112" alt="Bolq logo" />
</p>

<h3 align="center">One voice for every ride.</h3>

<p align="center">
Bolq is a voice-first travel app for India: say where you're going in any Indian language, and it plans the trip across metro, local trains, autos, cabs and bikes, books the ride and pays with the UPI app you already use.
</p>

<p align="center">
  <img alt="React 18" src="https://img.shields.io/badge/React-18-149eca?logo=react&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white" />
  <img alt="Vite" src="https://img.shields.io/badge/Vite-6-646cff?logo=vite&logoColor=white" />
  <img alt="Express" src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" />
  <img alt="Android via Capacitor 8" src="https://img.shields.io/badge/Android-Capacitor%208-3ddc84?logo=android&logoColor=white" />
  <img alt="MapLibre" src="https://img.shields.io/badge/MapLibre-GL%204-396cb2" />
  <img alt="Google Chirp 3 + Gemini" src="https://img.shields.io/badge/Google-Chirp%203%20%2B%20Gemini-4285f4?logo=googlecloud&logoColor=white" />
  <img alt="Vercel" src="https://img.shields.io/badge/Live-Vercel-000000?logo=vercel&logoColor=white" />
</p>

<p align="center">
  <a href="https://bolq.vercel.app"><img src="docs/img/hero.jpg" width="860" alt="Bolq answering a spoken trip request with every way to go, on a real map" /></a><br />
  <sub>▶ A frame from the demo: one sentence in English, the answer with every way to go. Click to open the live app.</sub>
</p>

You talk; Bolq does the app-switching. It understands Hindi, English, Tamil and mixed speech, finds the places on a real map, shows every way to go with time and cost, compares Uber, Ola, Rapido and Namma Yatri, books, reads out your driver's OTP, and pays by voice within limits you set once.

> **Fastest way to try it:** open **https://bolq.vercel.app** in Chrome, or install the [Android APK](https://github.com/ashfaque-rifaye/bolq/releases/latest). To run it yourself, `docker compose up --build` works with **zero keys** ([Run it](#run-it-in-60-seconds)).

**Contents:** [Problem](#the-problem) · [What it does](#what-it-does) · [How it connects to apps](#how-bolq-connects-to-your-apps) · [Results](#results) · [How it works](#how-it-works) · [Reference](#product-reference) · [Safety](#safety-and-limits) · [AI and cost](#ai-cost-and-monitoring) · [Run it](#run-it-in-60-seconds) · [Configuration](#configuration) · [API](#api) · [Layout](#project-layout) · [Demo](#how-the-demo-was-made) · [Notes](#notes)

## The problem

A single trip in an Indian city often means four ride apps for prices, a maps app for the metro, and a UPI app to pay, all built around typing in English on a small screen. People who are more comfortable speaking Hindi, Tamil or a mix, or who can't type easily, are left to ask someone or overpay.

Bolq puts all of that behind one conversation. You say "Kal subah 8 baje Rajiv Chowk se Delhi airport jaana padega, metro se kaise jaana hai?" and get the route, the fare split, and a ticket, without opening another app.

## What it does

### 1. Setup by voice, in about 40 seconds

<img src="docs/img/setup.jpg" width="820" alt="Setup preview: what Bolq will ask, with the voice bar at the bottom" />

Bolq first shows what it will ask, then talks you through it: your name, location, which ride and UPI apps are on the phone, how you pay in each, and a weekly voice-pay limit. Setup speaks English by default; say "Hindi" or tap हिंदी on the first screen to switch. After setup Bolq answers in whatever language you speak. Every step can be answered by voice, by tapping, or by typing; if Bolq hears nothing it listens again. Answers the rules don't catch ("haan bhai sab jod do") go to a model ([`/api/onboard`](server/index.ts)).

Location uses the best GPS fix within a few seconds and names your street and area ("Shastri Nagar 1st Avenue, Velachery"), never a nearby shop or clinic, and keeps your exact point as the trip start ([`server/geo.ts`](server/geo.ts)).

**Checked end to end** (2026-11-29): a test microphone played recorded answers into the app in headless Chrome, and the whole setup ran by voice alone, from "Yes, let's start" to the UPI PIN screen. Each answer was heard exactly: "mera naam Ashfaque hai", "haan, dhoondo", "sab jod do", "PhonePe se karna".

<img src="docs/img/scan.jpg" width="820" alt="Apps found on the phone orbiting the Bolq orb" />

### 2. It remembers how you travel

<img src="docs/img/history.jpg" width="820" alt="Bolq greeting with the usual trip from ride history" />

When you start talking, Bolq suggests your usual trip for this time and day ("Is waqt aap aksar Namma Yatri se Google campus jaate hain. Wahi book karun?"), ranked by weekday, hour and how often you take it ([`src/lib/history.ts`](src/lib/history.ts)).

### 3. Every way to go, on a real map

<img src="docs/img/options.jpg" width="820" alt="Delhi: metro plus auto, bike taxi, with times and costs" />

Places come from OpenStreetMap (Photon), biased to your city. Roads come from OSRM. Transit runs over **132 metro and suburban lines with 2,288 station stops in 17 cities** ([`shared/transit-india.json`](shared/transit-india.json)), with interchanges, walking and first/last-mile autos. Each option shows leave and arrive times, the total, what you pay now versus on the way, and tags (best, cheapest, fastest, least walking). Group size and return trips are understood ("hum teen log hain", "wapas bhi aana hai"), and city metro discounts are applied: Indore Metro gives 35% off for groups of 3+ or 30% off returns, the larger one, never both.

| Say | You see |
|---|---|
| "Hey Bolq, I want to go from Kempegowda airport to Google campus." | Local train + Metro + auto ₹197 (104 min), Auto ₹738 (70 min), Cab ₹816 (71 min) |
| "Kal subah 8 baje Rajiv Chowk se Delhi airport jaana padega. Metro se kaise jaana hai?" | Metro + auto ₹73 (43 min, ₹43 metro ticket now), Bike taxi ₹157 (36 min) |
| "Rajwada se Super Corridor jaana hai, hum teen log hain, wapas bhi aana hai, sabse sasta batao" (Indore) | 3 people, return: Auto ₹324, Cab ₹508, Metro + auto ₹315 with the Indore Metro 35% group discount (₹63 saved); read back before booking |
| "book a ride from egg more to perun goody" (misheard) | Corrected to Egmore → Perungudi, Chennai; Bike taxi ₹150, Local train + auto ₹110, Local train ₹15, Auto ₹351 |

### 4. Agents compare the ride apps, book, and read out the OTP

<img src="docs/img/booked.jpg" width="820" alt="Booked: driver, vehicle, plate and OTP" />

One helper per app (Uber, Ola, Rapido, Namma Yatri) quotes in parallel; Bolq ranks them and explains the pick (how each app is reached: [How Bolq connects to your apps](#how-bolq-connects-to-your-apps)). After booking it says the driver, vehicle, plate and OTP, and then rides along with you:

| When | Bolq says (real run, Egmore → Perungudi) |
|---|---|
| Driver on the way | "Harish is 4 minutes away, coming along Egmore High Road." |
| Driver arrives | "Harish Kumar is here. Toyota Etios, number TN 09 CS 8897. Your OTP is 8 1 7 6." |
| Boarding | "Before you get in, check the plate says TN 09 CS 8897, then tell Harish the OTP 8 1 7 6. I'll guide you all the way." |
| On the trip | "We're on TTK Road. 23 minutes to Perungudi." · "We're on Madhya Kailash flyover. 12 minutes to Perungudi." |
| Near the drop | "Perungudi is coming up. Keep your things ready." |

The map follows the vehicle with an ETA tag, the driver's way to you is drawn as a dashed line, and every spoken update stays on a timeline under the driver card. Street names come from reverse geocoding the vehicle's point on the real route; the driver and the movement are demo data. It also answers "where's my driver?" and "OTP?" at any time. Every ride is kept in **Your rides** with app, driver, plate, OTP and time ([`src/lib/bookings.ts`](src/lib/bookings.ts)).

### 5. Scheduled rides that are ready when you land

<img src="docs/img/landing.jpg" width="820" alt="Landed at Delhi T3: driver arriving, OTP 7305" />

Pick a day and time on a wheel (or say "kal subah 8 baje"). Bolq books a scheduled ride 15 minutes before pickup and, as the driver arrives, tells you who's coming and the OTP.

### 6. Pay by voice, safely

<img src="docs/img/safety.jpg" width="820" alt="Voice-pay safety tiers and weekly limit" />

| Amount | Approval |
|---|---|
| Under ₹100, within your weekly limit | Voice alone ("haan") |
| ₹100–₹500 | Voice + fingerprint |
| Over ₹500, over the limit, or unusual | UPI PIN in your UPI app's own PIN screen |

<img src="docs/img/paid.jpg" width="820" alt="Paid ₹774 to the driver via Google Pay" />

### 7. Metro tickets and step-by-step guidance

<img src="docs/img/ticket.jpg" width="820" alt="One QR ticket for the metro" />

Transit fares paid now become one signed QR ([`/api/beckn/confirm`](server/index.ts)). The guide then walks you stop by stop and answers "aage kya karna hai?".

<img src="docs/img/guide.jpg" width="820" alt="Step-by-step guidance on the map" />

### 8. Light and dark, any screen

<img src="docs/img/dark.jpg" width="820" alt="Dark mode" />
<img src="docs/img/devices.jpg" width="820" alt="Galaxy Z Fold layout with map and plan side by side" />

Light and dark follow the phone or a one-tap toggle. On wide screens (Galaxy Z Fold open, dual-screen phones, tablets) the map and plan sit side by side.

**All screens** (real captures from the app, light mode):

<img src="docs/img/screens.png" width="100%" alt="Grid of 16 real Bolq screens: intro, setup, apps, payments, UPI PIN, voice, options, agents, live ride, paid, landing, Delhi options, ticket, guide, dark mode" />

## How Bolq connects to your apps

<img src="docs/img/connections.jpg" width="100%" alt="How Bolq connects: you speak to the Bolq voice agent, which reaches maps and transit data, the ONDC network, ride-app partner APIs and app links, and your own UPI app" />

Today you open four ride apps to compare, a maps app for the metro, and a UPI app to pay. Bolq sits in front of all of them: **one voice agent with a small helper (an "adapter") for each app**. You speak once; the agent asks every helper in parallel, puts the answers side by side, books through the one you pick, and hands the payment to your own UPI app. You never type into the other apps, and Bolq remembers every booking, driver and OTP in one place.

Each helper uses the most direct door that app offers:

| Connects to | How it connects in production | What this version does |
|---|---|---|
| **Maps and transit** | OpenStreetMap places (Photon), roads (OSRM), and every metro and suburban line in India | **Live now:** [`server/geo.ts`](server/geo.ts), [`server/trip.ts`](server/trip.ts) |
| **Namma Yatri** (and other ONDC ride providers) | The open ONDC network (Beckn protocol): `search → select → init → confirm → status` returns real fares, the driver, the vehicle and the OTP. No private partnership needed. | Fares from a per-app price model; booking, driver and OTP are test data |
| **Metro and local-train tickets** | ONDC ticketing for transit operators on the network: the same four calls return a QR ticket valid at the gates | The same four calls are served in ONDC's shape ([`/api/beckn/*`](server/index.ts)) and return an HMAC-signed QR; not a real operator ticket |
| **Uber, Ola, Rapido** | Partner APIs where the company offers one (live fares, booking, driver, OTP). Otherwise Bolq hands off: it opens the app with pickup and drop already filled in, and you confirm there. | Fares from a per-app price model (surge and ETA included); booking, driver and OTP are test data |
| **Which apps are on the phone** | Android lets an app check which of a declared list of apps are installed (package visibility); Bolq asks only for ride and UPI apps, after you agree | The scan shows a fixed list |
| **Paying** | Every payment goes to **your own UPI app**: a standard `upi://pay` link carries the payee and exact amount, and you approve there with your PIN or fingerprint. The weekly voice limit is a UPI AutoPay mandate you approve once; small fares can use UPI Lite. Bolq never sees the PIN or holds money. | Real `upi://pay` links are built ([`shared/upi.ts`](shared/upi.ts)); the PIN screen is a stand-in and no money moves |
| **Your trip history** | Bolq's own bookings, plus ride history from apps you link, where the partner allows it, with your consent | Sample history per city plus Bolq's own bookings |
| **Driver updates and OTP** | Status callbacks from the provider (ONDC `on_status`, partner webhooks) | Generated per booking; spoken and shown the same way |

What Bolq adds on top of the apps: one sentence instead of five apps, every option side by side with time and cost, the choice explained, payment kept in your own UPI app under limits you set, and the driver, plate and OTP read out when you need them (for example, as you land).

## Results

**Real runs** (recorded 2026-11-28 and 2026-11-29; the first three from the demo recordings, the last two against the live server):

| Run | Input | What happened |
|---|---|---|
| Bengaluru ride | "Hey Bolq, I want to go from Kempegowda airport to Google campus…" (English), then "Namma Yatri wala. Haan, book karo." (Hinglish) | 3 options (₹197 / ₹738 / ₹816); Namma Yatri cab booked; driver Prakash Kumar, KA 05 VK 2461, OTP 8379; ₹774 paid via Google Pay after "Haan ji, pay karo" |
| Delhi metro | "Kal subah 8 baje Rajiv Chowk se Delhi airport jaana padega. Metro se kaise jaana hai?" (Hindi) | Metro + auto ₹73, 43 min; ₹43 ticket approved by voice; one QR; 4-step guide to IGI T3 |
| Landing | Scheduled Uber at IGI T3 | "Rakesh Kumar is arriving · DL 1C AB 4821 · OTP 7305" shown and spoken |
| Misheard speech (live) | "book a ride from egg more to perun goody" | `gemini-3.1-flash-lite` corrected it to Egmore, Chennai → Perungudi, Chennai |
| Misheard speech (live, with the Claude key) | "egg more se perun goody jaana hai" | `claude-haiku-5-5` corrected it to Chennai Egmore (railway) → Perungudi; 7 calls cost $0.00071 in total |

Ride bookings, drivers, OTPs and payments in these runs are demo data (see [Notes](#notes)).

**Measured quality:**

| Check | Result |
|---|---|
| Test suite (`npm test`) | 24 / 24 pass: repeated words from speech recognition, Hinglish, Devanagari, Tamil and English trips, misheard landmarks, intents, payment tiers, Chennai multi-leg plan, ride quotes, city tariffs, the Round 1 Indore sentence, Indore Metro discounts |
| Live latency, bolq.vercel.app (n = 6 each, from a home connection in India) | place search p50 0.53 s / p90 1.15 s · trip plan 0.64 / 1.19 s · understand (rules) 0.55 / 1.22 s · understand (with Gemini) 1.24 / 1.74 s · understand (with Claude Haiku) 1.72 / 2.29 s · Chirp voice reply 0.37 / 1.00 s |
| Speech recognition, Gemini vs Chirp 3 ([`scripts/stt-check.ts`](scripts/stt-check.ts), 14 clips: 7 real rider recordings + 7 setup answers) | Gemini p50 1.36 s / p90 2.46 s · Chirp 3 p50 2.08 s / p90 3.20 s. Both got every clip right except two shared misses ("Hey Bolq" heard as "Hey Bok" / "Hey Miko"; "after the ride" as "after the right"). Gemini wrote Hinglish in Latin letters as the rules expect ("haan ji pay karo"); Chirp wrote it in Devanagari ("हां जी, पे करो") |
| Chirp 3 HD voice (local ledger, n = 96) | p50 973 ms, p90 7,172 ms (the p90 includes first-call warm-up) |
| Chirp 3 speech recognition (local ledger, n = 20) | p50 6.6 s, p90 9.7 s per utterance |
| Model spend, all development and recording since 2026-11-28 10:45 UTC | $0.8852 over 168 metered calls (Chirp voice $0.2453 / 96 calls, Chirp speech $0.1642 / 24, image icons $0.4752 / 23, text models under $0.001) |

There is no labelled accuracy benchmark for speech or understanding yet; the numbers above are from tests and real runs.

## How it works

<img src="docs/img/architecture.png" width="100%" alt="Architecture: phone app, Bolq API, Google Cloud, Claude, OpenStreetMap services, Upstash" />

```
 you speak ──► phone: mic ──► /api/stt (Chirp 3) or the browser's speech
                                   │ text
                                   ▼
               rules (shared/extract.ts) ── unsure / misheard? ──► Claude Haiku → Gemini (Vertex → AI Studio)
                                   │ from, to, when, mode, people, preference
                                   ▼
               places (Photon, biased to your city) ──► "did you mean…?" if still in another state
                                   │
                                   ▼
               /api/trip/plan: OSRM roads + Dijkstra over India's metro & local trains + city fares
                                   │ options
                                   ▼
               agent (src/lib/agent.ts): compare ride apps → book → driver + OTP → pay by tier
                                   │
                                   ▼
               reply spoken (/api/tts, Chirp 3 HD) · bookings + history saved on the phone
```

1. **Input.** The orb listens; the phone records until you stop talking (silence detection that adapts to the room). The audio goes to Gemini 3.1 Flash-Lite with a hint of what you're answering ("their name", "yes or no", "which UPI app"), then Chirp 3 if Gemini fails, then Sarvam, then the browser's own recognition. Voice stays on until you switch it off: the switch at the top of every screen shows when Bolq is listening.
2. **Understand.** Fast rules extract from, to, time, mode, group size and preference. Only when they miss, or a place resolves to another state, a model reads the sentence with your city as context (Claude Haiku first, then Gemini 3.1 Flash-Lite on Vertex, then AI Studio).
3. **Decide.** The planner builds every option from real roads and the transit network, prices each one with city tariffs, and tags best, cheapest, fastest and least walking.
4. **Act.** The agent compares ride apps, books, assigns a driver and OTP, issues one QR for transit legs, and pays within the voice-pay tier.
5. **Keep.** Bookings, OTPs, scheduled rides and trip history live on the phone; a watcher books scheduled rides 15 minutes early and announces the driver and OTP.

## Product reference

| Screen | Reached by | Shows |
|---|---|---|
| Intro | First open | Words in Indian languages, a 6-scene story, light/dark toggle |
| Setup | After the intro | Preview, name, location, app scan, ride apps, UPI apps, payments, voice-pay limit, UPI PIN |
| Home | After setup | Real map at your location, Where to?, For you, Your rides (with OTP), Go by |
| Voice | Tap the orb | Greeting with your usual trip, live transcript, replies |
| Trip | A spoken or typed trip | Options on the map, steps, compare apps, pay, live ride, ticket, guide, time picker |

**Things you can say:** a trip in any form ("X se Y", "from X to Y", "Y jaana hai", "kal subah 8 baje…", "hum teen log hain", "sabse sasta / sabse jaldi"), "haan" / "nahi", "Rapido wala", "Google Pay se", "ride ke baad", "driver kahan hai?", "OTP kya hai?", "aage kya karna hai?", "agla station?", "auto kahan milega?", "kitna time?", "map dikhao", "ruko / cancel".

**Featured cities:** Bengaluru, Delhi, Chennai (suggestions and history). Any place in India works for search and road options; metro and suburban routing covers Agra, Ahmedabad, Bengaluru, Bhopal, Chennai, Delhi, Hyderabad, Indore, Jaipur, Kanpur, Kochi, Kolkata, Lucknow, Mumbai, Nagpur, Patna and Pune.

## Safety and limits

- **Payments are tiered** (table above) and voice-pay needs explicit consent once; it can be turned off.
- **Bolq never sees a UPI PIN.** The PIN screen stands in for the UPI app's own PIN screen.
- **No real money moves** and no real ride is booked in this version (see [Notes](#notes)).
- **Spending caps on every metered call:** a total cap (`LLM_BUDGET_USD`, default $2) and, with a shared store, a daily cap (`LLM_DAILY_USD`, default $0.50). Public voice endpoints also limit text length (400 characters) and requests per person (80 per 10 minutes); past a limit, the app quietly uses the phone's own voice.
- **Keys stay on the server.** On Vercel the Claude and AI Studio keys are stored as *sensitive* environment variables: encrypted, readable only by the server function, and not readable back even by the project owner. They never reach the browser (checked: no key strings in the shipped JavaScript). Google Cloud access is keyless (Workload Identity Federation for a service account limited to Vertex AI and Speech). No key is in this repository or its history.
- **Per-person AI limits:** 40 model calls per person per 10 minutes, input cut to 200–500 characters, and trip understanding asks the model only when the rules can't read a sentence.
- **One cap across all servers:** the live site keeps its spending total in Upstash Redis (free tier, connected through Vercel), so every Vercel instance adds to and checks the same total ($2 overall, $0.50 a day) before each paid call. Checked live: three Claude calls and one voice reply added $0.00052 to the shared total, and a server with a cap below that refused the next voice call. Without the store (Docker, local), each server keeps its own total.
- **Fares are estimates** from published city tariffs and app-style pricing, not live quotes from the apps.

## AI, cost and monitoring

| Job | Model / service | Fallback |
|---|---|---|
| Understanding unusual sentences, misheard places | Claude Haiku 5.5 (`claude-haiku-5-5`, $0.10 / $0.50 per M tokens) | Gemini 3.1 Flash-Lite on Vertex ($0.25 / $1.50), then AI Studio, then rules |
| Setup answers, free questions | Same chain | Rules |
| Bolq's voice | Chirp 3 HD, voice Aoede ($30 per M characters) | Sarvam bulbul:v3, then the browser's voice |
| Speech recognition | Gemini 3.1 Flash-Lite with a context hint (about $0.0001 per answer) | Chirp 3 (`hi-IN`, `en-IN`, ~$0.016 / min), Sarvam saaras:v4, then the browser's |

If Claude fails (a revoked key, an outage, a rate limit), Gemini answers instead and Claude is skipped for 3 minutes, so nobody waits on a failing call (checked with a deliberately invalid key: the answer came from Gemini, the next call in 1.0 s). Only Haiku or Sonnet can be called on the Claude side. Every call goes through one gateway ([`server/llm.ts`](server/llm.ts)) that records tokens, cost, latency and status to `data/usage.json`, keeps endpoint health, and stops calls at the budget.

```bash
npm run usage                                # spend by model, recent calls, Google endpoint health
curl http://localhost:8787/api/usage         # same as JSON (dev server)
```

In the app: **Settings → AI models & cost**.

**Visits:** [bolq.vercel.app/stats](https://bolq.vercel.app/stats) is a read-only page with visitors, visits per day, where they came from, web vs Android, and how far people got (intro → setup → spoke → planned → booked). Events carry a random id kept on the device, the event name and a short detail; no names, IP addresses, voice or typed places are stored ([`server/analytics.ts`](server/analytics.ts), [`src/lib/track.ts`](src/lib/track.ts)).

## Run it in 60 seconds

**Prerequisites:** Docker, or Node.js 22. Chrome for voice.

```bash
docker compose up --build
```

Open **http://localhost:3000**. You should see the Bolq splash, the intro, then setup. No keys needed.

**Development** (web on :5173, API on :8787):

```bash
npm install
npm run dev
```

```bash
npm test          # 23 tests
npm run typecheck
```

**On a real phone:** open the laptop's address (for example `http://192.168.x.x:5173`) in Chrome on Android, or use the live site. Voice needs HTTPS or localhost in Chrome, so the live site is the easiest.

**Android app** (needs the Android SDK and JDK 21):

```bash
VITE_API_BASE=https://bolq.vercel.app npm run android
```

The APK lands in `android/app/build/outputs/apk/debug/`. See [android/README.md](android/README.md).

**Deploy your own on Vercel:**

```bash
npm run deploy
```

This bundles the API into one function (`api/index.js`) and deploys the web app with it ([`vercel.json`](vercel.json)).

## Configuration

Everything is optional. Copy [`.env.example`](.env.example) to `.env`.

| Variables | Turns on |
|---|---|
| `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`, `CHIRP_VOICE`, `CHIRP` | Chirp 3 HD voices, Chirp 3 speech, Gemini on Vertex (uses `gcloud auth application-default login` locally) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini via Google AI Studio |
| `ANTHROPIC_API_KEY` | Claude Haiku for understanding |
| `SARVAM_API_KEY`, `SARVAM_SPEAKER` | Sarvam speech when Chirp isn't set |
| `LLM_BUDGET_USD`, `LLM_DAILY_USD` | Spending caps |
| `GCP_WIF_PROVIDER`, `GCP_SERVICE_ACCOUNT` | Keyless Google access on Vercel |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`) | Shared spending total across Vercel instances |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Visit analytics in Turso (production only; otherwise a local file) |
| `TICKET_SECRET` | Secret that signs metro QR tickets |
| `DATA_DIR` | Where usage, demand, visits and the voice cache are written |
| `VITE_API_BASE` | Android build: which Bolq server the app uses |

## API

| Method | Path | What |
|---|---|---|
| GET | `/api/health` | Liveness |
| GET | `/api/config` | Which models and voice engines are on |
| POST | `/api/understand` | Spoken sentence → trip request + resolved places (+ "did you mean" check) |
| GET | `/api/geo/search` | Place search anywhere in India (`q`, optional `lat`, `lon`) |
| GET | `/api/geo/reverse` | Name of the place at `lat`, `lon` |
| POST | `/api/trip/plan` | Every way to go between two points, with times and fares |
| POST | `/api/tts` | Text → speech (Chirp 3 HD, or Sarvam) |
| POST | `/api/stt` | Speech → text (Gemini, then Chirp 3, then Sarvam); optional `X-Bolq-Hint` header says what the rider is answering |
| POST | `/api/onboard` | Reads a setup answer (yes/no, name, apps, UPI app) |
| POST | `/api/ask` | Free travel questions |
| POST | `/api/parse` | Model reading of a sentence for the built-in city data |
| POST | `/api/beckn/search` · `/select` · `/init` · `/confirm` | Metro ticketing flow in the ONDC/Beckn shape; `confirm` returns a signed QR |
| POST | `/api/ticket/verify` | Checks a ticket's QR signature |
| POST | `/api/rides/book` | Records a ride booking (demo) |
| POST · GET | `/api/demand` | Anonymous trip demand log and city summary |
| GET | `/api/usage` | Model spend, recent calls, endpoint health |
| POST | `/api/hit` | Anonymous usage event (visit, setup done, trip planned, ride booked…) |
| GET | `/api/stats` | Visit summary for the read-only page at [`/stats`](https://bolq.vercel.app/stats) |

## Project layout

| Path | What |
|---|---|
| [`src/`](src) | React app: [`App.tsx`](src/App.tsx), screens in [`components/`](src/components), agent, speech, history, bookings in [`lib/`](src/lib) |
| [`server/`](server) | Express API: [`index.ts`](server/index.ts) routes, [`llm.ts`](server/llm.ts) model gateway, [`voice.ts`](server/voice.ts) Chirp/Sarvam, [`geo.ts`](server/geo.ts) places and roads, [`trip.ts`](server/trip.ts) planner, [`cloud.ts`](server/cloud.ts) Vercel sign-in and shared cap |
| [`shared/`](shared) | Code used by both: trip extraction, fares, India transit network, payments, ride apps, UPI, languages |
| [`android/`](android) | Android app (Capacitor 8) — [README](android/README.md) |
| [`public/`](public) | Logo, app icons, 3D mode icons, intro clips, welcome voice |
| [`scripts/`](scripts) | Transit network build, smoke checks, usage report, icon tools |
| [`tests/`](tests) | Test suite (`npm test`) |
| [`docs/`](docs) | Images for this README, brand and prompt notes |

## How the demo was made

The demo video (2:59, in 1080p and 4K) was cut in Remotion from real screen recordings of the app (headless Chrome at phone size, light mode), with the rider's lines spoken by a person and Bolq's replies and narration in Bolq's own Chirp 3 HD voice. It ends with the architecture: how Bolq connects to each app. B-roll and the intro clips were generated in Google Flow (Veo 3.1); the music and sound effects were synthesized in code. The video project and renders are kept outside this repository.

## Notes

- **Built** in November 2026.
- **Demo data, not live integrations:** linking ride and UPI apps, the app scan, payment settings read from apps, wallet balances, ride history, ride quotes, bookings, drivers, OTPs and payments are demo flows with realistic prices. The real path would be Namma Yatri over the open ONDC/Beckn network, partner APIs for the other apps, and a UPI payment service provider (UPI Lite for PIN-less small fares).
- **Real:** places, maps, road routes, the metro and suburban network, fare rules, speech, understanding, payment tiers and signed QR tickets.
- **AI-generated assets:** the Bolq logo and the intro motion clips were made with Google Flow; the 3D mode icons with Google's Gemini image model (upscaled with Real-ESRGAN); Bolq's voice is Google Chirp 3 HD.
- **Third parties:** map data © OpenStreetMap contributors; basemaps © CARTO and OpenFreeMap. Uber, Ola, Rapido, Namma Yatri, Google Pay, PhonePe, Paytm, BHIM and Amazon Pay icons are their official store icons, used only to identify those apps; Bolq is not affiliated with any of them.
- **License:** not chosen yet.
