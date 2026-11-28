# Bolq for Android

The Android app is the same React app in a native shell ([Capacitor 8](https://capacitorjs.com)), with the phone's own microphone and location permissions ([`AndroidManifest.xml`](app/src/main/AndroidManifest.xml)). App id: `app.bolq.voice`.

## Install

Download `bolq-android.apk` from the [latest release](https://github.com/ashfaque-rifaye/bolq/releases/latest), open it on the phone, allow installs from your browser when asked, then allow the microphone and location. The release build talks to https://bolq.vercel.app.

## Build

Needs the Android SDK (platform 36) and JDK 21. From the repo root:

```bash
VITE_API_BASE=https://bolq.vercel.app npm run android
```

This builds the web app, copies it into `app/src/main/assets/public` (`cap sync`), and runs Gradle. The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.

`VITE_API_BASE` is the Bolq server the app calls (it adds `/api/...`). For a server on your laptop, use its Wi-Fi address, for example `http://192.168.1.20:3000`; plain `http` is allowed by [`network_security_config.xml`](app/src/main/res/xml/network_security_config.xml).

## Notes

- Speech recognition in the app uses the server's Chirp 3 endpoint (the Android WebView has no built-in speech recognition), so voice needs the server.
- Open the project in Android Studio with **File → Open → `android/`** to run it on a device or emulator.
