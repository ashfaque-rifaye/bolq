// Bolq logo: the ribbon "b" generated in Google Flow (a lowercase b drawn as one glowing line that
// loops like a metro route, with two station dots), on Bolq's own midnight tile.

/** The ribbon "b" alone (transparent). `animated` adds the splash motion. */
export function LogoGlyph({ size = 120, animated = false }: { size?: number; animated?: boolean; ripple?: boolean }) {
  return (
    <span className={`lglyph ${animated ? "anim" : ""}`} style={{ height: size, width: size * 0.57 }} aria-hidden="true">
      <img src="/brand/logo-glyph.webp" alt="" draggable={false} />
    </span>
  );
}

/** App-icon tile. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return <img className="lmark" src={size > 96 ? "/brand/icon-512.png" : "/brand/icon-192.png"} width={size} height={size} alt="" aria-hidden="true" draggable={false} style={{ flex: "none", borderRadius: size * 0.225 }} />;
}

export function Wordmark({ size = 32 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      bol<span className="q">q</span>
    </span>
  );
}

export function Logo({ size = 32 }: { size?: number; dark?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: size * 0.32 }}>
      <LogoMark size={size * 1.15} />
      <Wordmark size={size * 0.86} />
    </span>
  );
}
