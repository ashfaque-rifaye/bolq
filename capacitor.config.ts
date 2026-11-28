import type { CapacitorConfig } from "@capacitor/cli";

// Bolq as a native Android app: the same React app in a native shell, with the phone's own
// microphone and location permissions. Build with `npm run android` (see README).
const config: CapacitorConfig = {
  appId: "app.bolq.voice",
  appName: "Bolq",
  webDir: "dist",
  backgroundColor: "#05050a",
  android: {
    // the app talks to a Bolq server on your network (VITE_API_BASE), which may be plain http
    allowMixedContent: true,
  },
  server: {
    androidScheme: "https",
    cleartext: true,
  },
};

export default config;
