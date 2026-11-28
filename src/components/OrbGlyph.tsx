// Small glowing orb used everywhere a microphone icon would be (Bolq never shows a mic).
export function OrbGlyph({ size = 26, live = false }: { size?: number; live?: boolean }) {
  return <span className={`orbg ${live ? "live" : ""}`} style={{ width: size, height: size }} aria-hidden="true"><i /><i /><i /></span>;
}
