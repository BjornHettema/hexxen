import { useData } from '../store/data.ts';

let iosLabel: HTMLLabelElement | null = null;
let lastPulse = 0;

function iosSwitch(): HTMLLabelElement | null {
  if (iosLabel) return iosLabel;
  if (typeof document === 'undefined') return null;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.id = 'hexxen-haptic';
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  const label = document.createElement('label');
  label.htmlFor = input.id;
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
  label.appendChild(input);
  document.body.appendChild(label);
  iosLabel = label;
  return label;
}

function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function haptic(pattern: number | number[]): void {
  if (!useData.getState().settings.haptics) return;
  const now = performance.now();
  if (now - lastPulse < 60) return;
  lastPulse = now;
  if (canVibrate()) {
    navigator.vibrate(pattern);
    return;
  }
  const label = iosSwitch();
  if (!label) return;
  const pulses = Array.isArray(pattern) ? Math.ceil(pattern.length / 2) : 1;
  for (let i = 0; i < Math.min(pulses, 4); i++) setTimeout(() => label.click(), i * 110);
}

export const HAPTIC = {
  tap: 10,
  throw: 18,
  land: 8,
  drink: [40, 50, 40],
  big: [90, 60, 180],
  offTable: [30, 40, 30, 40, 30],
} as const satisfies Record<string, number | readonly number[]>;

export function hapticPreset(name: keyof typeof HAPTIC): void {
  const p = HAPTIC[name];
  haptic(typeof p === 'number' ? p : [...p]);
}
