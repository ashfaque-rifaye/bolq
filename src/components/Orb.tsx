import { useEffect, useRef } from "react";
import { level } from "../lib/audio";

export type OrbState = "idle" | "listening" | "thinking" | "speaking";

interface Props {
  state: OrbState;
  size?: number;
  onPress?: () => void;
  label?: string;
}

// Iridescent liquid orb: a wobbling blob filled with drifting cyan / blue / violet / pink light,
// a bright pearl highlight and a soft halo. It breathes when idle, swells with your voice when
// listening, swirls when thinking and pulses when speaking.
const BLOBS = [
  { c: [91, 227, 255], s: 0.55, p: 0.0, r: 0.78 }, // cyan
  { c: [77, 124, 255], s: -0.42, p: 1.7, r: 0.72 }, // blue
  { c: [156, 91, 255], s: 0.36, p: 3.4, r: 0.74 }, // violet
  { c: [255, 111, 216], s: -0.6, p: 4.6, r: 0.7 }, // pink
  { c: [255, 178, 236], s: 0.75, p: 2.4, r: 0.5 }, // light pink
];

export function Orb({ state, size = 260, onPress, label }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const supportsFilter = "filter" in ctx;
    const cx = size / 2, cy = size / 2, R = size * 0.34;
    let t = Math.random() * 10;
    let amp = 0.15;
    let spin = 0;
    let raf = 0;
    let last = performance.now();

    const path = (w: number, time: number, scale = 1) => {
      ctx.beginPath();
      const N = 96;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const r = R * scale * (1 + w * (0.05 * Math.sin(3 * a + time * 0.9) + 0.035 * Math.sin(5 * a - time * 1.3) + 0.022 * Math.sin(7 * a + time * 2.1)));
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const st = stateRef.current;
      const lv = level.current;
      level.current *= 0.92; // decay bumps
      const target =
        st === "listening" ? 0.35 + lv * 1.6
        : st === "speaking" ? 0.35 + 0.3 * Math.abs(Math.sin(t * 5.5))
        : st === "thinking" ? 0.4
        : 0.16 + 0.06 * Math.sin(t * 1.4);
      amp += (target - amp) * Math.min(1, dt * 6);
      const speed = reduce ? 0.15 : st === "thinking" ? 2.6 : st === "listening" ? 1.4 : st === "speaking" ? 1.2 : 0.6;
      t += dt * speed;
      spin += dt * (st === "thinking" ? 2.2 : 0.25);

      ctx.clearRect(0, 0, size, size);
      const w = 1 + amp * 2.4;
      const breathe = 1 + amp * 0.05;

      // soft halo
      ctx.save();
      if (supportsFilter) ctx.filter = `blur(${Math.round(size * 0.07)}px)`;
      path(w, t, 1.02 * breathe);
      const halo = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
      halo.addColorStop(0, `rgba(91,227,255,${0.35 + amp * 0.3})`);
      halo.addColorStop(0.5, `rgba(156,91,255,${0.3 + amp * 0.3})`);
      halo.addColorStop(1, `rgba(255,111,216,${0.35 + amp * 0.3})`);
      ctx.fillStyle = halo;
      ctx.fill();
      ctx.restore();

      // body
      ctx.save();
      path(w, t, breathe);
      ctx.clip();
      ctx.fillStyle = "#efe9ff";
      ctx.fillRect(0, 0, size, size);
      for (const b of BLOBS) {
        const tint = st === "thinking" && b.c[0] === 156 ? 1.15 : st === "listening" && b.c[0] === 255 ? 1.1 : st === "speaking" && b.c[2] === 255 && b.c[0] < 100 ? 1.12 : 1;
        const ang = spin + t * b.s + b.p;
        const bx = cx + Math.cos(ang) * R * 0.48;
        const by = cy + Math.sin(ang * 1.1) * R * 0.48;
        const br = R * b.r * tint * (1 + amp * 0.15);
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, `rgba(${b.c[0]},${b.c[1]},${b.c[2]},0.95)`);
        g.addColorStop(0.55, `rgba(${b.c[0]},${b.c[1]},${b.c[2]},0.45)`);
        g.addColorStop(1, `rgba(${b.c[0]},${b.c[1]},${b.c[2]},0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, size, size);
      }
      // pearl highlight (bright white core, slightly up-left)
      const hx = cx - R * 0.12 + Math.sin(t * 0.7) * R * 0.08;
      const hy = cy - R * 0.1 + Math.cos(t * 0.6) * R * 0.08;
      const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, R * 0.62);
      hg.addColorStop(0, "rgba(255,255,255,0.98)");
      hg.addColorStop(0.35, "rgba(255,255,255,0.75)");
      hg.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, size, size);
      // glossy rim light
      ctx.lineWidth = size * 0.012;
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      path(w, t, breathe * 0.985);
      ctx.stroke();
      ctx.restore();

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <div className="orb-wrap" style={{ width: size, height: size }}>
      <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />
      {onPress && <button className="orb-hit" onClick={onPress} aria-label={label ?? "Tap to speak"} />}
    </div>
  );
}
