let ctx: AudioContext | null = null;
let last = 0;

export function unlockAudio(): void {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

export function clack(volume: number): void {
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (now - last < 0.03) return;
  last = now;
  const v = Math.min(1, Math.max(0.05, volume));
  const len = 0.05;
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 6);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1800 + Math.random() * 1600;
  bp.Q.value = 3;
  const gain = ctx.createGain();
  gain.gain.value = v * 0.9;
  src.connect(bp).connect(gain).connect(ctx.destination);
  src.start(now);
}

export function chime(kind: 'witch' | 'lowest'): void {
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const notes = kind === 'witch' ? [392, 466, 587, 740] : [523, 392, 330];
  notes.forEach((f, i) => {
    const o = ctx!.createOscillator();
    const g = ctx!.createGain();
    o.type = kind === 'witch' ? 'triangle' : 'sine';
    o.frequency.value = f;
    const t0 = now + i * 0.11;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
    o.connect(g).connect(ctx!.destination);
    o.start(t0);
    o.stop(t0 + 0.4);
  });
}

export function buzz(pattern: number | number[]): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}
