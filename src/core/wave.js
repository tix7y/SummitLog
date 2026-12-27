export function mountWave(canvas, value = 0, focused = false) {
  if (!canvas) return () => {};
  const context = canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let target = Math.max(0, Math.min(100, value));
  let current = target;
  let velocity = 0;
  let frame = 0;
  let width = 0;
  let height = 0;
  let phase = 0;
  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw(true);
  };
  function draw(staticFrame = false) {
    context.clearRect(0, 0, width, height);
    const mid = height * 0.55;
    const spring = target - current;
    velocity = (velocity + spring * 0.075) * 0.82;
    current += velocity;
    if (reduced || staticFrame) current = target;
    phase += focused && !reduced ? 0.035 : 0.012;
    context.beginPath();
    for (let x = 0; x <= width; x += 2) {
      const envelope = Math.sin((x / Math.max(1, width)) * Math.PI);
      const wave = Math.sin(x * 0.035 + phase) * (focused ? 7 : 3) * envelope;
      const y = mid - wave - (current / 100) * height * 0.22;
      if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.lineWidth = focused ? 2.5 : 1.5;
    context.strokeStyle = '#f4f4f1';
    context.stroke();
    context.lineTo(width, height);
    context.lineTo(0, height);
    context.closePath();
    context.fillStyle = 'rgba(244,244,241,.08)';
    context.fill();
    if (!reduced && !staticFrame) frame = requestAnimationFrame(() => draw());
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return () => { cancelAnimationFrame(frame); observer.disconnect(); };
}
