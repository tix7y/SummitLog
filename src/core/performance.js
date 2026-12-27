export function measurePeakQuality({ duration = 2000, threshold = 35, onChange } = {}) {
  let frames = 0, started = 0, raf = 0, stopped = false;
  const sample = now => {
    if (stopped) return;
    if (!started) started = now;
    frames++;
    const elapsed = now - started;
    if (elapsed >= duration) {
      const fps = frames * 1000 / elapsed;
      const quality = fps < threshold ? 'lite' : 'full';
      onChange?.({ fps: Math.round(fps), quality });
      return;
    }
    raf = requestAnimationFrame(sample);
  };
  raf = requestAnimationFrame(sample);
  return () => { stopped = true; cancelAnimationFrame(raf); };
}
export function isPageVisible() { return document.visibilityState === 'visible'; }
