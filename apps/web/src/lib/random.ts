import type { DieFace } from '@hexxen/engine';

export function randomInt(maxExclusive: number): number {
  const limit = Math.floor(0x1_0000_0000 / maxExclusive) * maxExclusive;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const v = buf[0]!;
    if (v < limit) return v % maxExclusive;
  }
}

export const rollDie = (): DieFace => (randomInt(6) + 1) as DieFace;

export const uid = (): string => crypto.randomUUID();
