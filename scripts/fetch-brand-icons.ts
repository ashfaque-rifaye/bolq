// Downloads the official app icons from each app's public Google Play listing (og:image) into
// public/brands/. Run: npx tsx scripts/fetch-brand-icons.ts
import fs from "node:fs";

const APPS: Record<string, string> = {
  uber: "com.ubercab", ola: "com.olacabs.customer", rapido: "com.rapido.passenger", nammayatri: "in.juspay.nammayatri",
  gpay: "com.google.android.apps.nbu.paisa.user", phonepe: "com.phonepe.app", paytm: "net.one97.paytm", amazonpay: "in.amazon.mShop.android.shopping",
  bhim: "in.org.npci.upiapp", ondc: "com.ondc.ondcconsumerapp",
};
fs.mkdirSync("public/brands", { recursive: true });
for (const [id, pkg] of Object.entries(APPS)) {
  try {
    const html = await (await fetch(`https://play.google.com/store/apps/details?id=${pkg}&hl=en_IN`, { headers: { "user-agent": "Mozilla/5.0", "accept-language": "en-IN" } })).text();
    const m = html.match(/<img src="(https:\/\/play-lh\.googleusercontent\.com\/[^"=]+)=[^"]*"[^>]*alt="Icon image"/);
    if (!m) { console.log(id, "no icon found"); continue; }
    const url = m[1] + `=s${process.env.ICON_SIZE ?? 512}`;
    const img = Buffer.from(await (await fetch(url)).arrayBuffer());
    fs.writeFileSync(`public/brands/${id}.png`, img);
    console.log(id, "saved", img.length, "bytes");
  } catch (e) { console.log(id, "failed", (e as Error).message); }
}
