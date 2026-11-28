// The voice bar at the bottom of setup screens (in the spirit of a live voice assistant bar):
// the orb (tap to talk), a live waveform with what Bolq hears, and a round "next" button.
// It never shows a microphone: the orb is the voice.
import { useEffect, useRef } from "react";
import { level } from "../lib/audio";
import { Icon } from "./Icon";
import { OrbGlyph } from "./OrbGlyph";

export type DockState = "idle" | "listening" | "thinking" | "speaking";

export function VoiceDock({ label, hint, state, heard, onTalk, onNext, nextLabel }: {
  label: string; hint?: string; state: DockState; heard?: string; onTalk: () => void; onNext: () => void; nextLabel?: string;
}) {
  const bars = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (state !== "listening" && state !== "speaking") return;
    let raf = 0;
    const tick = (t: number) => {
      const el = bars.current;
      if (el) {
        const kids = el.children;
        for (let i = 0; i < kids.length; i++) {
          const wave = 0.5 + 0.5 * Math.sin(t / 180 + i * 0.9);
          const h = 0.18 + Math.min(1, level.current * 1.6 + (state === "speaking" ? 0.25 : 0.08)) * (0.35 + 0.65 * wave);
          (kids[i] as HTMLElement).style.transform = `scaleY(${h.toFixed(3)})`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state]);

  const live = state === "listening";
  return (
    <div className={`vdock ${state}`}>
      <button className="vdock-orb" onClick={onTalk} aria-label={live ? "Listening, tap to stop" : "Tap and talk"}>
        <span className="vdock-halo" />
        <OrbGlyph size={44} live={live || state === "speaking"} />
      </button>
      <span className="vdock-mid" aria-live="polite">
        {live || state === "speaking" ? (
          <>
            <span className="vdock-wave" ref={bars} aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</span>
            <small>{live ? (heard ? `“${heard}”` : "Listening… just talk") : "Bolq is speaking"}</small>
          </>
        ) : state === "thinking" ? (
          <><b className="vdock-think"><i /><i /><i /></b><small>{heard ? `“${heard}”` : "Got it…"}</small></>
        ) : (
          <><b>{label}</b><small>{hint ?? "Tap the orb and talk"}</small></>
        )}
      </span>
      <button className="vdock-next" onClick={onNext} aria-label={nextLabel ?? label}><Icon name="chevron" size={22} stroke={2.6} /></button>
    </div>
  );
}
