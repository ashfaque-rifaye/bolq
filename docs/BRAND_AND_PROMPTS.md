# Bolq brand kit and generation prompts

## The brand in one line
**Bolq** (from *bolo*, "speak"): say where you're going, and the trip happens. Tagline: **"Bolo, aur chalo."** (Speak, and go.)

## Logo concept
An iridescent orb (the voice agent) with three voice bars on the left that turn into a route line with two stations on the right. **Speech becomes a journey.**
- Mark: `public/icon.svg` (app icon, black rounded square) and `src/components/Logo.tsx` (in-app).
- Wordmark: lowercase **bolq.**, Plus Jakarta Sans ExtraBold, tight tracking, with an iridescent full stop.

## Palette
| Role | Hex |
|---|---|
| Ink (text, black pills, cards) | `#0B0B0F` |
| Paper (app background) | `#F2F2F0` |
| Iridescent gradient | `#5BE3FF → #4D7CFF → #9C5BFF → #FF6FD8` |
| Mic button | `#FCD3F1` with `#9A1F73` icon |
| Metro | `#FFD23F` · Bus `#FF9A3D` · Auto `#24C486` |

---

## Higgsfield prompts
Your Higgsfield account had 0 credits when this was written, so nothing was generated. Paste these in when you have credits.

### 1. Logo mark (model: **Recraft V4.1**, model_type `vector`, 1:1)
```
Minimal app logo mark for "Bolq", a voice-first public transport app for India. A glossy iridescent orb (pearl white core blending to sky blue, violet and pink at the edges) centered on a matte black rounded-square tile. Inside the orb, on the left, three short rounded black vertical voice bars of different heights; from the last bar a thick black horizontal line continues to the right like a metro route, with a small yellow station dot and a larger white station circle at the end. Flat vector, crisp edges, no text, no shadows outside the tile, balanced negative space, works at 32px.
```
Colors: `#0B0B0F, #FFFFFF, #5BE3FF, #4D7CFF, #9C5BFF, #FF6FD8, #FFD23F`

### 2. Wordmark (model: **Recraft V4.1**, model_type `vector`, 3:1)
```
Wordmark "bolq." in lowercase geometric sans serif, extra bold, tight letter spacing, solid near-black (#0B0B0F) letters, the final full stop is a small iridescent gradient dot (sky blue to violet to pink). Clean white background, flat vector, no other elements.
```

### 3. Voice orb hero image (model: **GPT Image 2.6**, quality high, 9:16)
```
A soft, glossy, iridescent liquid orb floating in the center of a pale off-white background (#F2F2F0). The orb is a slightly irregular blob shape with a bright pearl-white core, cyan and electric blue on the left, violet below, hot pink and magenta on the right, gentle glassy rim light, soft pink and blue glow around it. Dreamy, premium, minimal, Apple-style product render, no text.
```

### 4. App store / deck cover (model: **GPT Image 2.6**, quality high, 16:9)
```
Three modern smartphones floating at slight angles on a soft lavender-to-white gradient background. Left phone: light screen with a large iridescent voice orb and the words "Kahan chalein?". Middle phone: light screen showing a trip plan with a bus, metro and walking route as a timeline and a price of ₹237. Right phone: dark screen with a black glass ticket card, a white QR code and an iridescent glowing border. Clean product photography, soft shadows, premium fintech/transit aesthetic.
```

### 5. Indore street context shot for the deck (model: **GPT Image 2.6**, 16:9)
```
Documentary-style photo of a busy evening street near a historic palace gate in central India, shared autos and a city bus in warm golden light, a commuter in her 60s holding a phone close to her mouth as if speaking to it, shallow depth of field, natural colors, realistic, no visible brand logos, no text.
```

---

## Google Flow (Veo) prompts for demo B-roll
Use these only for short cutaways (2–4 s each). The main demo must be a real screen recording of the app working.

1. **Opening shot**
```
Slow push-in on a smartphone held in one hand on a crowded city bus stop at dusk in India. The phone screen shows a glowing iridescent orb that gently pulses. Warm street lights, autos passing with motion blur, cinematic, shallow depth of field, 4 seconds.
```
2. **Older rider**
```
A woman in her late 60s sitting on a bench at a metro station speaks into her phone and smiles as she hears an answer; the phone shows a simple screen with a large orb. Soft natural light, documentary feel, 4 seconds.
```
3. **Metro arrival**
```
A clean modern metro train pulling into an elevated station in an Indian city at golden hour, passengers waiting, gentle camera pan, cinematic, 3 seconds.
```

## Logo v2: Google Flow prompts (run only after approval)

Generate 4 variations each, square 1:1, then pick one. No text inside the mark; the "bolq" wordmark is set in the app.

1. **Voice orb + route** (recommended): "Premium app icon for 'Bolq', a voice-first Indian travel app. A glossy iridescent liquid orb (cyan, royal blue, violet, pink) with a single thin glowing route line curving out of it like a sound wave turning into a road, ending in a small golden location dot. Deep midnight-indigo rounded-square background, soft studio light, subtle glass reflections, minimal, centered, Apple-quality 3D, no text, no letters."
2. **Speech-bubble pin, refined**: "Minimal luxury app icon: a soft 3D map pin whose top is shaped like a speech bubble, frosted glass with an iridescent cyan-violet-pink gradient, a tiny gold spark, on a deep indigo rounded square, gentle shadow, high-end, no text."
3. **Letter b as a journey**: "Elegant 3D monogram of a lowercase letter b formed by one continuous glowing ribbon that loops like a metro line with two station dots, iridescent violet-to-cyan, deep navy rounded-square background, premium, no other text."
4. **Indian motif**: "Modern app icon: an iridescent voice wave shaped subtly like an auto-rickshaw canopy silhouette, glowing cyan-violet-pink, gold accent dot, midnight background, minimal flat-3D hybrid, no text."
