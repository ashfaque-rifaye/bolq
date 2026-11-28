import type { Mode } from "../../shared/types";
import { OrbGlyph } from "./OrbGlyph";
import { RIDE_APPS, type AppId, type RideKind } from "../../shared/rides";
import { UPI_APPS, type UpiApp } from "../../shared/upi";

const P: Record<string, string> = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z M5 11a7 7 0 0 0 14 0 M12 18v3",
  keyboard: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z M7 10h.01 M11 10h.01 M15 10h.01 M7 14h10",
  x: "M6 6l12 12 M18 6 6 18",
  home: "M4 11 12 4l8 7 M6 9.5V20h12V9.5",
  ticket: "M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4Z M14 5v14",
  route: "M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z M8 17h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7",
  chart: "M4 20V10 M10 20V4 M16 20v-7 M22 20H2",
  settings: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1.3Z",
  metro: "M7 3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z M4 11h16 M8 14h.01 M16 14h.01 M8 17l-2 4 M16 17l2 4",
  train: "M8 3h8a4 4 0 0 1 4 4v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a4 4 0 0 1 4-4Z M4 10h16 M12 3v7 M8.5 14.5h.01 M15.5 14.5h.01 M7 21l2-3 M17 21l-2-3",
  bus: "M5 4h14a1 1 0 0 1 1 1v12H4V5a1 1 0 0 1 1-1Z M4 11h16 M7 14.5h.01 M17 14.5h.01 M6 17v2 M18 17v2 M9 7h6",
  auto: "M3 17V11l4-5h8a4 4 0 0 1 4 4v7 M3 17h18 M7 6v5h12 M6.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z M17.5 19.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  cab: "M5 11l2-5h10l2 5 M3 11h18v6H3Z M6.5 17v2 M17.5 17v2 M7 14h.01 M17 14h.01 M10 6V4h4v2",
  bike: "M5.5 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M18.5 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M5.5 15 9 9h5l4.5 6 M12 9l-1.5-3H8 M14 9l2-3h2",
  walk: "M13 4a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z M9 21l2-6 3 3v4 M9.5 9.5 12 7l3 3 3 1 M12 7l-1 6 M8 12l1.5-2.5",
  check: "M5 12.5 10 17 19 7",
  finger: "M12 11v4 M8.5 7.5a5 5 0 0 1 8.5 3.5v2.5 M7 11a5 5 0 0 1 .5-2.2 M17 16.5c-.3 1.7-1 3.2-2 4.5 M9 14.5c0 2.6-.7 4.7-2 6.5 M12 19c-.4.8-.8 1.4-1.3 2 M5 5.5a9 9 0 0 1 14 1.5 M19.8 10.5c.1.5.2 1 .2 1.5 0 1.4-.1 2.7-.4 4",
  lock: "M6 11h12v9H6Z M8 11V8a4 4 0 0 1 8 0v3",
  play: "M8 5v14l11-7Z",
  volume: "M4 9v6h4l5 4V5L8 9Z M16 9a4 4 0 0 1 0 6 M18.5 6.5a8 8 0 0 1 0 11",
  chevron: "M9 6l6 6-6 6",
  down: "M6 9l6 6 6-6",
  back: "M15 6l-6 6 6 6",
  pin: "M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z M12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  wifiOff: "M2 2l20 20 M8.5 16.5a5 5 0 0 1 7 0 M5 12.9a10 10 0 0 1 5.2-2.7 M19 12.9a10 10 0 0 0-2.3-1.6 M12 20h.01 M2 8.8a15 15 0 0 1 4.2-2.6 M22 8.8A15 15 0 0 0 10.7 5",
  users: "M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20 M10 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M20 20v-1.5a3.5 3.5 0 0 0-2.6-3.4 M15.5 4.6a3.5 3.5 0 0 1 0 6.8",
  swap: "M7 4 3 8l4 4 M3 8h14 M17 20l4-4-4-4 M21 16H7",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M12 7v5l3 2",
  shield: "M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6Z M9 12l2 2 4-4",
  refresh: "M20 11a8 8 0 0 0-14.7-4.3L4 8 M4 4v4h4 M4 13a8 8 0 0 0 14.7 4.3L20 16 M20 20v-4h-4",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M3 12h18 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18",
  wallet: "M4 7a2 2 0 0 1 2-2h11v4 M4 7v11a2 2 0 0 0 2 2h14v-11H6a2 2 0 0 1-2-2Z M16 14.5h.01",
  qr: "M4 4h6v6H4Z M14 4h6v6h-6Z M4 14h6v6H4Z M14 14h2v2h-2Z M18 14h2 M14 18h2v2 M18 18h2v2",
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z",
  layers: "M12 3 2 8l10 5 10-5Z M2 13l10 5 10-5 M2 17.5l10 5 10-5",
  map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z M9 4v14 M15 6v14",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  scan: "M4 8V5a1 1 0 0 1 1-1h3 M16 4h3a1 1 0 0 1 1 1v3 M20 16v3a1 1 0 0 1-1 1h-3 M8 20H5a1 1 0 0 1-1-1v-3 M4 12h16",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7Z",
  crown: "M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5Z",
  navigation: "M3 11 21 3l-8 18-2-8Z",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4",
  moon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z",
  monitor: "M3 5h18v11H3Z M8 20h8 M12 16v4",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M4 21a8 8 0 0 1 16 0",
};

export function Icon({ name, size = 22, stroke = 2, className }: { name: string; size?: number; stroke?: number; className?: string }) {
  // Bolq never shows a microphone: voice is always the glowing orb.
  if (name === "mic") return <OrbGlyph size={Math.round(size * 1.15)} />;
  const d = P[name] ?? P.sparkle;
  const filled = name === "play" || name === "star" || name === "bolt";
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.split(" M").map((seg, i) => <path key={i} d={i === 0 ? seg : `M${seg}`} />)}
    </svg>
  );
}

/** Round glass back button used at the top-left of every screen. */
export function BackButton({ onClick, label = "Back" }: { onClick: () => void; label?: string }) {
  return <button className="iconbtn" onClick={onClick} aria-label={label}><Icon name="back" /></button>;
}

export const modeIcon = (m: Mode | RideKind) => (m === "xl" ? "cab" : m);
export const modeColor: Record<Mode, string> = { metro: "var(--metro)", bus: "var(--bus)", auto: "var(--auto)", walk: "#5d5d78", train: "var(--train)" };

export type Art = "metro" | "bus" | "train" | "auto" | "cab" | "bike" | "walk" | "wallet" | "ticket" | "route" | "guide" | "agents" | "shield" | "mic";

/** 3D icon from the generated set (public/icons, made with Gemini image generation). */
export function Art3D({ name, size = "md", label }: { name: Art; size?: "xs" | "sm" | "md" | "lg"; label?: string }) {
  return (
    <span className={`art3d ${size}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <img src={`/icons/${name === "mic" ? "agents" : name}.webp`} alt="" draggable={false} loading="lazy" decoding="async" />
    </span>
  );
}

/** 3D tile for a travel mode. */
export function ModeTile({ mode, size = "md" }: { mode: Mode | RideKind; size?: "sm" | "md" | "lg" }) {
  return <Art3D name={(mode === "xl" ? "cab" : mode) as Art} size={size} label={mode} />;
}

/** Official app icon (from the app's public Google Play listing). */
export function BrandIcon({ id, size = "md", name }: { id: string; size?: "xs" | "sm" | "md" | "lg"; name: string }) {
  return (
    <span className={`brand ${size}`} role="img" aria-label={name}>
      <img src={`/brands/${id}.webp`} alt="" draggable={false} decoding="async" />
    </span>
  );
}

export function AppTile({ app, size = "md" }: { app: AppId; size?: "xs" | "sm" | "md" | "lg" }) {
  return <BrandIcon id={app} size={size} name={RIDE_APPS[app].name} />;
}

export function UpiTile({ app, size = "md" }: { app: UpiApp; size?: "xs" | "sm" | "md" | "lg" }) {
  return <BrandIcon id={app} size={size} name={UPI_APPS[app].name} />;
}
