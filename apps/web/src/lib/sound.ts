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

export function slideWhistle(): void {
  if (!ctx || ctx.state !== 'running') return;
  const ac = ctx;
  const now = ac.currentTime;
  const o = ac.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(1500, now);
  o.frequency.exponentialRampToValueAtTime(260, now + 0.55);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.exponentialRampToValueAtTime(0.2, now + 0.03);
  g.gain.setValueAtTime(0.2, now + 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
  o.connect(g).connect(ac.destination);
  o.start(now);
  o.stop(now + 0.6);
  const t1 = now + 0.62;
  const thud = ac.createOscillator();
  thud.type = 'sine';
  thud.frequency.setValueAtTime(140, t1);
  thud.frequency.exponentialRampToValueAtTime(55, t1 + 0.18);
  const tg = ac.createGain();
  tg.gain.setValueAtTime(0.0001, t1);
  tg.gain.exponentialRampToValueAtTime(0.35, t1 + 0.01);
  tg.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.22);
  thud.connect(tg).connect(ac.destination);
  thud.start(t1);
  thud.stop(t1 + 0.25);
}

function tone(
  ac: AudioContext,
  freq: number,
  t0: number,
  dur: number,
  peak: number,
  type: OscillatorType,
  lowpass = 0,
): OscillatorNode {
  const o = ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
  g.gain.setValueAtTime(peak, t0 + dur * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  if (lowpass) {
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = lowpass;
    o.connect(lp).connect(g);
  } else {
    o.connect(g);
  }
  g.connect(ac.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
  return o;
}

export function witchy(): void {
  if (!ctx || ctx.state !== 'running') return;
  const ac = ctx;
  const now = ac.currentTime;
  tone(ac, 110, now, 1.3, 0.06, 'triangle');
  tone(ac, 116.5, now, 1.3, 0.06, 'triangle');
  const glide = ac.createOscillator();
  glide.type = 'sine';
  glide.frequency.setValueAtTime(988, now);
  glide.frequency.exponentialRampToValueAtTime(415, now + 1.1);
  const lfo = ac.createOscillator();
  const depth = ac.createGain();
  lfo.frequency.value = 7;
  depth.gain.value = 28;
  lfo.connect(depth).connect(glide.frequency);
  const gg = ac.createGain();
  gg.gain.setValueAtTime(0.0001, now);
  gg.gain.exponentialRampToValueAtTime(0.12, now + 0.12);
  gg.gain.setValueAtTime(0.12, now + 0.9);
  gg.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
  glide.connect(gg).connect(ac.destination);
  glide.start(now);
  lfo.start(now);
  glide.stop(now + 1.25);
  lfo.stop(now + 1.25);
  [0, 1, 2, 3, 4, 5].forEach((i) => {
    const t0 = now + 0.55 + i * 0.085;
    const o = ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(560 + i * 45, t0);
    o.frequency.exponentialRampToValueAtTime(430 + i * 40, t0 + 0.06);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 4;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.16, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.065);
    o.connect(bp).connect(g).connect(ac.destination);
    o.start(t0);
    o.stop(t0 + 0.08);
  });
}

export function party(): void {
  if (!ctx || ctx.state !== 'running') return;
  const ac = ctx;
  const now = ac.currentTime;
  const seq: [number, number, number][] = [
    [392, 0, 0.1],
    [523, 0.1, 0.1],
    [659, 0.2, 0.1],
    [784, 0.3, 0.16],
    [659, 0.48, 0.1],
    [784, 0.58, 0.1],
    [1047, 0.68, 0.38],
  ];
  for (const [f, at, dur] of seq) tone(ac, f, now + at, dur, 0.1, 'square', 2600);
  for (const [f, at] of [
    [196, 0],
    [262, 0.3],
    [392, 0.68],
  ] as const)
    tone(ac, f, now + at, 0.25, 0.08, 'triangle');
}

export function drinkTune(): void {
  if (!ctx || ctx.state !== 'running') return;
  const ac = ctx;
  const now = ac.currentTime;
  const notes: [number, number, number][] = [
    [784, 0, 0.16],
    [659, 0.13, 0.16],
    [523, 0.26, 0.16],
    [587, 0.39, 0.16],
    [392, 0.54, 0.42],
  ];
  for (const [f, at, dur] of notes) {
    const t0 = now + at;
    for (const [mult, peak] of [
      [1, 0.2],
      [4, 0.035],
    ] as const) {
      const o = ac.createOscillator();
      o.type = 'sine';
      o.frequency.value = f * mult;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(ac.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    }
  }
}

export function drip(): void {
  if (!ctx || ctx.state !== 'running') return;
  const ac = ctx;
  const now = ac.currentTime;
  [0, 0.28].forEach((at, i) => {
    const t0 = now + at;
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(700 + i * 150, t0);
    o.frequency.exponentialRampToValueAtTime(1500 + i * 250, t0 + 0.07);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
    o.connect(g).connect(ac.destination);
    o.start(t0);
    o.stop(t0 + 0.18);
  });
}

export function cluck(): void {
  if (!ctx || ctx.state !== 'running') return;
  const ac = ctx;
  const now = ac.currentTime;
  const blip = (t0: number, from: number, to: number, dur: number, peak: number, type: OscillatorType) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t0);
    o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1300;
    bp.Q.value = 3;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(bp).connect(g).connect(ac.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  };
  blip(now, 1300, 650, 0.07, 0.22, 'square');
  blip(now + 0.12, 1250, 620, 0.07, 0.2, 'square');
  blip(now + 0.24, 1350, 640, 0.07, 0.2, 'square');
  const t0 = now + 0.42;
  const o = ac.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(620, t0);
  o.frequency.linearRampToValueAtTime(1050, t0 + 0.07);
  o.frequency.exponentialRampToValueAtTime(480, t0 + 0.26);
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1100;
  bp.Q.value = 2.5;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.24, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
  o.connect(bp).connect(g).connect(ac.destination);
  o.start(t0);
  o.stop(t0 + 0.3);
}

export function fanfare(): void {
  if (!ctx || ctx.state !== 'running') return;
  const ac = ctx;
  const now = ac.currentTime;
  const notes: [number, number, number][] = [
    [523, 0, 0.12],
    [659, 0.11, 0.12],
    [784, 0.22, 0.12],
    [1047, 0.33, 0.55],
  ];
  for (const [f, at, dur] of notes) {
    for (const detune of [-6, 6]) {
      const o = ac.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      o.detune.value = detune;
      const g = ac.createGain();
      const t0 = now + at;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      g.gain.setValueAtTime(0.12, t0 + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(ac.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    }
  }
}

export function coin(): void {
  if (!ctx || ctx.state !== 'running') return;
  const ac = ctx;
  const now = ac.currentTime;
  tone(ac, 988, now, 0.09, 0.12, 'square', 3000);
  tone(ac, 1319, now + 0.08, 0.32, 0.12, 'square', 3000);
}
