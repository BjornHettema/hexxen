import { describe, expect, it } from 'vitest';
import type { TableConfig } from '../src/lib/types.ts';
import { CHAIR_SIZE, chairCenter, freeSpot, separateSeats } from '../src/lib/table.ts';

const table = (seats: Record<string, number>, diameter = 100): TableConfig => ({
  id: 't',
  name: '',
  shape: 'round',
  diameter,
  length: 160,
  width: 90,
  seats,
  direction: 'cw',
  updatedAt: 0,
});

const gap = (tb: TableConfig, a: number, b: number) => {
  const ca = chairCenter(tb, a);
  const cb = chairCenter(tb, b);
  return Math.hypot(ca.x - cb.x, ca.y - cb.y);
};

describe('chair placement', () => {
  it('keeps a free spot as it is', () => {
    const tb = table({ a: 0, b: 0.5 });
    expect(freeSpot(tb, tb.seats, 'a', 0.25)).toBe(0.25);
  });

  it('moves a chair next to a neighbour instead of on top of it', () => {
    const tb = table({ a: 0, b: 0.5 });
    const spot = freeSpot(tb, tb.seats, 'a', 0.5);
    expect(spot).not.toBeNull();
    expect(gap(tb, spot!, 0.5)).toBeGreaterThanOrEqual(CHAIR_SIZE);
  });

  it('searches only in the given direction for arrow keys', () => {
    const tb = table({ a: 0.45, b: 0.5 });
    const spot = freeSpot(tb, tb.seats, 'a', 0.47, 1);
    expect(spot).toBeGreaterThan(0.5);
  });

  it('spreads chairs that overlap after the table shrinks', () => {
    const tb = table({ a: 0, b: 0.08, c: 0.16 }, 60);
    const spread = separateSeats(tb, tb.seats);
    expect(gap(tb, spread.a!, spread.b!)).toBeGreaterThanOrEqual(CHAIR_SIZE);
    expect(gap(tb, spread.b!, spread.c!)).toBeGreaterThanOrEqual(CHAIR_SIZE);
    expect(gap(tb, spread.a!, spread.c!)).toBeGreaterThanOrEqual(CHAIR_SIZE);
  });
});
