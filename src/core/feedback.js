const vibration = (kind = 'light') => {
  const tg = window.Telegram?.WebApp;
  try {
    if (kind === 'success') tg?.HapticFeedback?.notificationOccurred('success');
    else if (kind === 'warning') tg?.HapticFeedback?.notificationOccurred('warning');
    else tg?.HapticFeedback?.impactOccurred(kind);
  } catch {}
};

let audioContext;
function audio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return null;
  audioContext ||= new Audio();
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  return audioContext;
}
function tone(frequency, duration, volume, type = 'sine', delay = 0) {
  const ctx = audio();
  if (!ctx) return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const start = ctx.currentTime + delay;
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}
export function checkpointFeedback() {
  vibration('success');
  tone(920, 0.12, 0.035, 'sine');
  tone(1320, 0.16, 0.018, 'sine', 0.045);
}
export function timerFeedback() {
  vibration('light');
  tone(540, 0.09, 0.025, 'triangle');
}
export function tabFeedback() { vibration('soft'); }
export function routeCompleteFeedback(playSound = true) {
  vibration('success');
  if (!playSound) return;
  tone(392, 0.7, 0.045, 'sine');
  tone(523.25, 0.9, 0.035, 'sine', 0.12);
  tone(659.25, 1.1, 0.025, 'sine', 0.24);
}
export function startAmbientWind(streak = 0) {
  const ctx = audio();
  if (!ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.35;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 420 + Math.min(12, Math.max(0, streak)) * 28;
  const gain = ctx.createGain();
  gain.gain.value = 0.008 + Math.min(12, Math.max(0, streak)) * 0.0007;
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start();
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    try { gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12); source.stop(ctx.currentTime + 0.5); } catch {}
  };
}
