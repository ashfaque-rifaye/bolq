// Voice on / off, always visible while the app is in use. On: Bolq listens after every line it says
// (and keeps listening on the trip screen). Off: nothing listens until the rider taps to talk.
import { OrbGlyph } from "./OrbGlyph";

export function VoicePill({ on, busy, interim, onToggle, onTalk }: {
  on: boolean; busy: "idle" | "listening" | "thinking" | "speaking" | string; interim: string;
  onToggle: () => void; onTalk: () => void;
}) {
  const text = busy === "listening" ? (interim.trim() ? `“${interim.trim()}”` : "Listening… just talk")
    : busy === "thinking" ? "Got it…"
    : busy === "speaking" ? "Bolq is talking"
    : on ? "Voice on · tap to talk" : "Voice off · tap to talk";
  return (
    <div className={`voice-pill ${busy === "listening" ? "listening" : ""} ${on ? "" : "off"}`} role="group" aria-label="Voice">
      <button className="vp-talk" onClick={onTalk} aria-label="Talk to Bolq">
        <OrbGlyph size={24} live={busy === "listening" || busy === "speaking"} />
        <span className="vp-txt" aria-live="polite">{text}</span>
      </button>
      <button className={`vp-switch ${on ? "on" : ""}`} onClick={onToggle} role="switch" aria-checked={on} aria-label={on ? "Turn voice off" : "Turn voice on"} />
    </div>
  );
}
