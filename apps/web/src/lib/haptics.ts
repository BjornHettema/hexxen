import { useData } from '../store/data.ts';

let iosLabel: HTMLLabelElement | null = null;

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

function silentVibrate(): boolean {
  return typeof navigator !== 'undefined' && /Android/.test(navigator.userAgent) && /Firefox\//.test(navigator.userAgent);
}

function canVibrate(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' && !silentVibrate();
}

export function browserName(): string {
  if (typeof navigator === 'undefined') return '';
  const ua = navigator.userAgent;
  const pick = (re: RegExp, name: string) => {
    const m = ua.match(re);
    return m ? `${name} ${m[1]}` : null;
  };
  return (
    pick(/SamsungBrowser\/(\d+)/, 'Samsung Internet') ??
    pick(/Firefox\/(\d+)/, 'Firefox') ??
    pick(/EdgA?\/(\d+)/, 'Edge') ??
    pick(/OPR\/(\d+)/, 'Opera') ??
    pick(/Chrome\/(\d+)/, 'Chrome') ??
    pick(/Version\/(\d+).*Safari/, 'Safari') ??
    '?'
  ) + (/Android/.test(ua) ? ' · Android' : /iPhone|iPad/.test(ua) ? ' · iOS' : '');
}

function isIos(): boolean {
  return typeof navigator !== 'undefined' && /iPhone|iPad/.test(navigator.userAgent);
}

export function haptic(pattern: number | number[], force = false): boolean {
  if (!force && !useData.getState().settings.haptics) return false;
  if (canVibrate()) return navigator.vibrate(pattern);
  if (!isIos()) return false;
  const label = iosSwitch();
  if (!label) return false;
  const pulses = Array.isArray(pattern) ? Math.ceil(pattern.length / 2) : 1;
  for (let i = 0; i < Math.min(pulses, 4); i++) {
    if (i === 0) label.click();
    else setTimeout(() => label.click(), i * 110);
  }
  return true;
}

export function canHaptic(): boolean {
  return canVibrate() || isIos();
}

export type HapticTestOutcome = 'sent' | 'blocked' | 'unsupported';

export function testHapticPulse(): HapticTestOutcome {
  if (!canHaptic()) return 'unsupported';
  return haptic([300, 120, 300], true) ? 'sent' : 'blocked';
}

export const HAPTIC = {
  nextPlayer: [160, 90, 160],
  big: [250, 120, 320],
} as const satisfies Record<string, readonly number[]>;

export function hapticPreset(name: keyof typeof HAPTIC): void {
  haptic([...HAPTIC[name]]);
}
