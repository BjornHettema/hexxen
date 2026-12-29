let ctx: AudioContext | null = null;
let last = 0;
let lastClink = 0;
const clackBuffers = new WeakMap<AudioContext, AudioBuffer>();
const splashBuffers = new WeakMap<AudioContext, AudioBuffer>();
const masterBuses = new WeakMap<AudioContext, AudioNode>();

function getMasterBus(ac: AudioContext): AudioNode {
  const hit = masterBuses.get(ac);
  if (hit) return hit;
  if (typeof ac.createDynamicsCompressor !== 'function') {
    masterBuses.set(ac, ac.destination);
    return ac.destination;
  }
  const hp = ac.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 185;
  hp.Q.value = 0.707;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.003;
  comp.release.value = 0.16;
  const makeup = ac.createGain();
  makeup.gain.value = 1.12;
  hp.connect(comp).connect(makeup).connect(ac.destination);
  masterBuses.set(ac, hp);
  return hp;
}

function getClackBuffer(ac: AudioContext): AudioBuffer {
  const hit = clackBuffers.get(ac);
  if (hit) return hit;
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.05), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 6);
  clackBuffers.set(ac, buf);
  return buf;
}

function getSplashBuffer(ac: AudioContext): AudioBuffer {
  const hit = splashBuffers.get(ac);
  if (hit) return hit;
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.22), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.4);
  splashBuffers.set(ac, buf);
  return buf;
}

export function unlockAudio(): void {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state !== 'running') void ctx.resume().catch(() => undefined);
}

export function resumeAudio(): void {
  if (!ctx || ctx.state === 'running') return;
  void ctx.resume().catch(() => undefined);
}

function running(): AudioContext | null {
  return ctx && ctx.state === 'running' ? ctx : null;
}

interface Voice {
  type: OscillatorType;
  t0: number;
  freq: number;
  dur: number;
  peak: number;
  to?: number;
  glide?: number;
  attack?: number;
  hold?: number;
  detune?: number;
  filter?: { type: BiquadFilterType; freq: number; q?: number };
  tail?: number;
}

function voice(ac: AudioContext, v: Voice): OscillatorNode {
  const o = ac.createOscillator();
  o.type = v.type;
  o.frequency.setValueAtTime(v.freq, v.t0);
  if (v.to) o.frequency.exponentialRampToValueAtTime(v.to, v.t0 + (v.glide ?? v.dur));
  if (v.detune) o.detune.value = v.detune;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, v.t0);
  g.gain.exponentialRampToValueAtTime(v.peak, v.t0 + (v.attack ?? 0.01));
  if (v.hold !== undefined) g.gain.setValueAtTime(v.peak, v.t0 + v.hold);
  g.gain.exponentialRampToValueAtTime(0.0001, v.t0 + v.dur);
  let out: AudioNode = o;
  if (v.filter) {
    const f = ac.createBiquadFilter();
    f.type = v.filter.type;
    f.frequency.value = v.filter.freq;
    if (v.filter.q !== undefined) f.Q.value = v.filter.q;
    out = out.connect(f);
  }
  out.connect(g).connect(getMasterBus(ac));
  o.start(v.t0);
  o.stop(v.t0 + v.dur + (v.tail ?? 0.03));
  return o;
}

function tone(ac: AudioContext, freq: number, t0: number, dur: number, peak: number, type: OscillatorType, lowpass = 0): void {
  voice(ac, {
    type,
    t0,
    freq,
    dur,
    peak,
    attack: 0.015,
    hold: dur * 0.7,
    tail: 0.05,
    ...(lowpass ? { filter: { type: 'lowpass', freq: lowpass } } : {}),
  });
}

export function clack(volume: number): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  if (now - last < 0.03) return;
  last = now;
  const v = Math.min(1, Math.max(0.05, volume));
  const src = ac.createBufferSource();
  src.buffer = getClackBuffer(ac);
  src.playbackRate.value = 0.85 + Math.random() * 0.3;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1800 + Math.random() * 1600;
  bp.Q.value = 3;
  const gain = ac.createGain();
  gain.gain.value = v * 0.9;
  src.connect(bp).connect(gain).connect(getMasterBus(ac));
  src.start(now);
}

export function slideWhistle(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  voice(ac, { type: 'sine', t0: now, freq: 1500, to: 260, glide: 0.55, dur: 0.58, peak: 0.2, attack: 0.03, hold: 0.45 });
  voice(ac, { type: 'sine', t0: now + 0.62, freq: 140, to: 55, glide: 0.18, dur: 0.22, peak: 0.35 });
}

export function witchy(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  tone(ac, 110, now, 1.3, 0.06, 'triangle');
  tone(ac, 116.5, now, 1.3, 0.06, 'triangle');
  tone(ac, 220, now, 1.3, 0.045, 'triangle');
  tone(ac, 233, now, 1.3, 0.045, 'triangle');
  const glide = voice(ac, { type: 'sine', t0: now, freq: 988, to: 415, glide: 1.1, dur: 1.2, peak: 0.12, attack: 0.12, hold: 0.9, tail: 0.05 });
  const lfo = ac.createOscillator();
  const depth = ac.createGain();
  lfo.frequency.value = 7;
  depth.gain.value = 28;
  lfo.connect(depth).connect(glide.frequency);
  lfo.start(now);
  lfo.stop(now + 1.25);
  for (let i = 0; i < 6; i++) {
    voice(ac, {
      type: 'sawtooth',
      t0: now + 0.55 + i * 0.085,
      freq: 560 + i * 45,
      to: 430 + i * 40,
      glide: 0.06,
      dur: 0.065,
      peak: 0.16,
      attack: 0.008,
      filter: { type: 'bandpass', freq: 1500, q: 4 },
      tail: 0.015,
    });
  }
}

export function party(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  const melody: [number, number, number][] = [
    [392, 0, 0.1],
    [523, 0.1, 0.1],
    [659, 0.2, 0.1],
    [784, 0.3, 0.16],
    [659, 0.48, 0.1],
    [784, 0.58, 0.1],
    [1047, 0.68, 0.38],
  ];
  for (const [f, at, dur] of melody) tone(ac, f, now + at, dur, 0.1, 'square', 2600);
  for (const [f, at] of [
    [196, 0],
    [262, 0.3],
    [392, 0.68],
  ] as const)
    tone(ac, f, now + at, 0.25, 0.08, 'triangle');
}

export function drinkTune(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  const notes: [number, number, number][] = [
    [784, 0, 0.16],
    [659, 0.13, 0.16],
    [523, 0.26, 0.16],
    [587, 0.39, 0.16],
    [392, 0.54, 0.42],
  ];
  for (const [f, at, dur] of notes) {
    voice(ac, { type: 'sine', t0: now + at, freq: f, dur, peak: 0.2, attack: 0.006, tail: 0.02 });
    voice(ac, { type: 'sine', t0: now + at, freq: f * 4, dur, peak: 0.035, attack: 0.006, tail: 0.02 });
  }
}

export function drip(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  [0, 0.28].forEach((at, i) => {
    voice(ac, { type: 'sine', t0: now + at, freq: 700 + i * 150, to: 1500 + i * 250, glide: 0.07, dur: 0.16, peak: 0.22, tail: 0.02 });
  });
}

export function cluck(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  const blip = (at: number, from: number, to: number, peak: number) =>
    voice(ac, {
      type: 'square',
      t0: now + at,
      freq: from,
      to,
      dur: 0.07,
      peak,
      attack: 0.008,
      filter: { type: 'bandpass', freq: 1300, q: 3 },
      tail: 0.02,
    });
  blip(0, 1300, 650, 0.22);
  blip(0.12, 1250, 620, 0.2);
  blip(0.24, 1350, 640, 0.2);
  const t0 = now + 0.42;
  const bawk = voice(ac, {
    type: 'sawtooth',
    t0,
    freq: 620,
    dur: 0.28,
    peak: 0.24,
    attack: 0.02,
    filter: { type: 'bandpass', freq: 1100, q: 2.5 },
    tail: 0.02,
  });
  bawk.frequency.linearRampToValueAtTime(1050, t0 + 0.07);
  bawk.frequency.exponentialRampToValueAtTime(480, t0 + 0.26);
}

export function fanfare(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  const notes: [number, number, number][] = [
    [523, 0, 0.12],
    [659, 0.11, 0.12],
    [784, 0.22, 0.12],
    [1047, 0.33, 0.55],
  ];
  for (const [f, at, dur] of notes) {
    for (const detune of [-6, 6]) {
      voice(ac, { type: 'triangle', t0: now + at, freq: f, detune, dur, peak: 0.12, attack: 0.02, hold: dur * 0.6, tail: 0.05 });
    }
  }
}

export function allTwentyOneFanfare(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  const notes: [number, number, number][] = [
    [523, 0, 0.16],
    [659, 0.11, 0.16],
    [784, 0.22, 0.16],
    [1047, 0.33, 0.22],
    [1319, 0.5, 0.24],
    [1568, 0.68, 0.72],
  ];
  for (const [f, at, dur] of notes) {
    for (const detune of [-8, 8]) {
      voice(ac, { type: 'triangle', t0: now + at, freq: f, detune, dur, peak: 0.13, attack: 0.02, hold: dur * 0.65, tail: 0.08 });
    }
  }
  const chord = [523, 659, 784, 1047];
  for (const f of chord) {
    voice(ac, { type: 'sine', t0: now + 0.68, freq: f, dur: 0.85, peak: 0.055, attack: 0.03, hold: 0.45, tail: 0.12 });
  }
}

export function coin(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  tone(ac, 988, now, 0.09, 0.12, 'square', 3000);
  tone(ac, 1319, now + 0.08, 0.32, 0.12, 'square', 3000);
}

export function glassClink(volume = 0.6): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  if (now - lastClink < 0.045) return;
  lastClink = now;
  const v = Math.min(1, Math.max(0.08, volume));
  const base = 2250 + Math.random() * 240;
  voice(ac, { type: 'sine', t0: now, freq: base, dur: 0.22, peak: 0.14 * v, attack: 0.003, tail: 0.04 });
  voice(ac, { type: 'triangle', t0: now, freq: base * 1.68, dur: 0.14, peak: 0.07 * v, attack: 0.002, tail: 0.03 });
}

export function splash(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  voice(ac, { type: 'sine', t0: now, freq: 340, to: 1120, glide: 0.09, dur: 0.18, peak: 0.24, attack: 0.006, tail: 0.03 });
  voice(ac, { type: 'sine', t0: now + 0.08, freq: 520, to: 1480, glide: 0.07, dur: 0.14, peak: 0.16, attack: 0.005, tail: 0.03 });
  const src = ac.createBufferSource();
  src.buffer = getSplashBuffer(ac);
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(900, now);
  bp.frequency.exponentialRampToValueAtTime(2400, now + 0.18);
  bp.Q.value = 1.6;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.28, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
  src.connect(bp).connect(gain).connect(getMasterBus(ac));
  src.start(now);
}

export function badgeChime(): void {
  const ac = running();
  if (!ac) return;
  const now = ac.currentTime;
  voice(ac, { type: 'triangle', t0: now, freq: 659, dur: 0.24, peak: 0.14, attack: 0.008, hold: 0.06, tail: 0.1 });
  voice(ac, { type: 'sine', t0: now, freq: 1318, dur: 0.2, peak: 0.07, attack: 0.005, tail: 0.08 });
  voice(ac, { type: 'triangle', t0: now + 0.11, freq: 988, dur: 0.42, peak: 0.16, attack: 0.008, hold: 0.12, tail: 0.16 });
  voice(ac, { type: 'sine', t0: now + 0.11, freq: 1976, dur: 0.34, peak: 0.065, attack: 0.005, tail: 0.12 });
}

