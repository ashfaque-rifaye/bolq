// Where the Bolq server lives. Same origin on the web; the Android app is built with
// VITE_API_BASE pointing at a Bolq server (your laptop on the same Wi-Fi, or a deployed one).
const BASE = ((import.meta as { env?: Record<string, string> }).env?.VITE_API_BASE ?? "").replace(/\/$/, "");
export const apiUrl = (path: string) => (path.startsWith("/api/") || path.startsWith("/audio/") ? BASE + path : path);
