// Microphone loudness for the orb. On Android, opening the mic twice can break speech
// recognition, so there we animate from recognition events instead of real levels.

export const level = { current: 0 };

const isAndroid = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);

let stopFn: (() => void) | null = null;

export async function startMeter(): Promise<void> {
  if (isAndroid || stopFn || !navigator.mediaDevices?.getUserMedia) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    let raf = 0;
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      level.current = level.current * 0.6 + Math.min(1, rms * 4) * 0.4;
      raf = requestAnimationFrame(tick);
    };
    tick();
    stopFn = () => {
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
      level.current = 0;
    };
  } catch {
    /* permission denied: orb still animates from events */
  }
}

export function stopMeter() {
  stopFn?.();
  stopFn = null;
}

/** Nudge the level from speech events when no real meter is running. */
export function bump(amount = 0.6) {
  if (stopFn) return;
  level.current = Math.min(1, level.current + amount);
}
