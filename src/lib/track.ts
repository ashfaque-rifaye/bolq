// Anonymous usage events for the read-only /stats page: a random id kept on this device, the event name and
// a short detail (an app name, a city). Never names, places typed, voice audio or anything personal.
import { apiUrl } from "./base";

function id(store: Storage | undefined, key: string): string {
  try {
    let v = store?.getItem(key);
    if (!v) { v = Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4); store?.setItem(key, v); }
    return v;
  } catch { return "anon"; }
}
const native = () => Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());

export function track(name: string, detail?: string) {
  if (typeof window === "undefined" || navigator.webdriver) return; // not from automated test runs
  const body = JSON.stringify({
    name, detail: detail?.slice(0, 80),
    vid: id(window.localStorage, "bolq.vid"), sid: id(window.sessionStorage, "bolq.sid"),
    platform: native() ? "android" : "web", lang: navigator.language,
    ref: document.referrer ? new URL(document.referrer).host : "",
  });
  try {
    fetch(apiUrl("/api/hit"), { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch { /* offline */ }
}
