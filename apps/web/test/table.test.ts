import { describe, expect, it } from 'vitest';
import type { TableConfig } from '../src/lib/types.ts';
import {
  CHAIR_SIZE,
  GLASS_MIN_GAP,
  GLASS_RIM_MARGIN,
  GLASS_SEAT_GAP,
  SEAT_MARKER_INSET,
  chairCenter,
  freeSpot,
  glassLayout,
  seatWorld,
  separateSeats,
} from '../src/lib/table.ts';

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

const rectTable = (seats: Record<string, number>, length = 160, width = 90): TableConfig => ({
  id: 'r',
  name: '',
  shape: 'rect',
  diameter: 100,
  length,
  width,
  seats,
  direction: 'cw',
  updatedAt: 0,
});

describe('glassLayout', () => {
  it('places one glass per seat inside round table rim with required clearances', () => {
    const tb = table({ a: 0, b: 0.25, c: 0.5, d: 0.75 }, 100);
    const seats = Object.entries(tb.seats).map(([id, t]) => ({ id, t }));
    const glasses = glassLayout(tb, seats);
    expect(glasses).toHaveLength(4);
    const maxR = tb.diameter / 20 - GLASS_RIM_MARGIN + 1e-6;
    for (const g of glasses) {
      expect(Math.hypot(g.x, g.z)).toBeLessThanOrEqual(maxR);
      for (const s of seats) {
        const w = seatWorld(tb, s.t);
        const mx = w.x - w.nx * SEAT_MARKER_INSET;
        const mz = w.z - w.nz * SEAT_MARKER_INSET;
        expect(Math.hypot(g.x - mx, g.z - mz)).toBeGreaterThanOrEqual(GLASS_SEAT_GAP - 1e-6);
      }
    }
    for (let i = 0; i < glasses.length; i++) {
      for (let j = i + 1; j < glasses.length; j++) {
        const a = glasses[i]!;
        const b = glasses[j]!;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(GLASS_MIN_GAP - 1e-6);
      }
    }
  });

  it('offsets the glass tangentially right of the seat marker on a round table', () => {
    const tb = table({ a: 0 }, 120);
    const glasses = glassLayout(tb, [{ id: 'a', t: 0 }]);
    expect(glasses).toHaveLength(1);
    expect(glasses[0]!.x).toBeGreaterThan(0.4);
  });

  it('enforces bounds and clearances on a crowded minimum-size round table', () => {
    const seats = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, t: i / 6 }));
    const tb = table(Object.fromEntries(seats.map((s) => [s.id, s.t])), 60);
    const glasses = glassLayout(tb, seats);
    expect(glasses).toHaveLength(6);
    const maxR = tb.diameter / 20 - GLASS_RIM_MARGIN + 1e-6;
    for (const g of glasses) {
      expect(Math.hypot(g.x, g.z)).toBeLessThanOrEqual(maxR);
      for (const s of seats) {
        const w = seatWorld(tb, s.t);
        const mx = w.x - w.nx * SEAT_MARKER_INSET;
        const mz = w.z - w.nz * SEAT_MARKER_INSET;
        expect(Math.hypot(g.x - mx, g.z - mz)).toBeGreaterThanOrEqual(GLASS_SEAT_GAP - 1e-6);
      }
    }
    for (let i = 0; i < glasses.length; i++) {
      for (let j = i + 1; j < glasses.length; j++) {
        expect(Math.hypot(glasses[i]!.x - glasses[j]!.x, glasses[i]!.z - glasses[j]!.z)).toBeGreaterThanOrEqual(
          GLASS_MIN_GAP - 1e-6,
        );
      }
    }
  });

  it('enforces bounds and clearances on rectangular tables', () => {
    const seats = [
      { id: 'a', t: 0.05 },
      { id: 'b', t: 0.12 },
      { id: 'c', t: 0.35 },
      { id: 'd', t: 0.55 },
      { id: 'e', t: 0.65 },
      { id: 'f', t: 0.85 },
    ];
    const tb = rectTable(Object.fromEntries(seats.map((s) => [s.id, s.t])), 80, 60);
    const glasses = glassLayout(tb, seats);
    expect(glasses).toHaveLength(6);
    const hx = tb.length / 20 - GLASS_RIM_MARGIN + 1e-6;
    const hz = tb.width / 20 - GLASS_RIM_MARGIN + 1e-6;
    for (const g of glasses) {
      expect(Math.abs(g.x)).toBeLessThanOrEqual(hx);
      expect(Math.abs(g.z)).toBeLessThanOrEqual(hz);
      for (const s of seats) {
        const w = seatWorld(tb, s.t);
        const mx = w.x - w.nx * SEAT_MARKER_INSET;
        const mz = w.z - w.nz * SEAT_MARKER_INSET;
        expect(Math.hypot(g.x - mx, g.z - mz)).toBeGreaterThanOrEqual(GLASS_SEAT_GAP - 1e-6);
      }
    }
    for (let i = 0; i < glasses.length; i++) {
      for (let j = i + 1; j < glasses.length; j++) {
        expect(Math.hypot(glasses[i]!.x - glasses[j]!.x, glasses[i]!.z - glasses[j]!.z)).toBeGreaterThanOrEqual(
          GLASS_MIN_GAP - 1e-6,
        );
      }
    }
  });

  it('is deterministic regardless of input seat order', () => {
    const tb = rectTable({ a: 0.1, b: 0.4, c: 0.7 }, 140, 80);
    const g1 = glassLayout(tb, [
      { id: 'a', t: 0.1 },
      { id: 'b', t: 0.4 },
      { id: 'c', t: 0.7 },
    ]);
    const g2 = glassLayout(tb, [
      { id: 'c', t: 0.7 },
      { id: 'a', t: 0.1 },
      { id: 'b', t: 0.4 },
    ]);
    expect(g1).toEqual(g2);
  });

  it('grounds coasters on recessed oak deck or center mat without straddling the mat edge', () => {
    const roundTb = table({ a: 0, b: 0.5 }, 100);
    for (const g of glassLayout(roundTb, [{ id: 'a', t: 0 }, { id: 'b', t: 0.5 }])) {
      expect(g.surfaceY).toBe(0);
    }

    const rTb = rectTable({ a: 0.1, b: 0.35, c: 0.6, d: 0.85 }, 160, 90);
    const matR = Math.min(rTb.length / 10, rTb.width / 10) * 0.72 * 0.508;
    const placed = glassLayout(rTb, [
      { id: 'a', t: 0.1 },
      { id: 'b', t: 0.35 },
      { id: 'c', t: 0.6 },
      { id: 'd', t: 0.85 },
    ]);
    for (const g of placed) {
      const dist = Math.hypot(g.x, g.z);
      if (dist <= matR) expect(g.surfaceY).toBe(0);
      else expect(g.surfaceY).toBe(-0.028);
      expect(Math.abs(dist - matR)).toBeGreaterThanOrEqual(0.61);
      expect(Math.hypot(g.coasterDx, g.coasterDz)).toBeGreaterThanOrEqual(0.014);
    }
    const yaws = new Set(placed.map((g) => Math.round((g.coasterYaw - g.angle) * 1000)));
    expect(yaws.size).toBeGreaterThan(1);
  });

  it('prevents glass overlaps and preserves center clearance for 12 players on round-50 and round-60 tables', () => {
    for (const diameter of [50, 60]) {
      const seats = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, t: i / 12 }));
      const tb = table(Object.fromEntries(seats.map((s) => [s.id, s.t])), diameter);
      const glasses = glassLayout(tb, seats);
      expect(glasses).toHaveLength(12);
      const maxR = tb.diameter / 20 - GLASS_RIM_MARGIN + 1e-6;
      let minPair = Infinity;
      let minCenter = Infinity;
      for (let i = 0; i < glasses.length; i++) {
        const g = glasses[i]!;
        const r = Math.hypot(g.x, g.z);
        expect(r).toBeLessThanOrEqual(maxR);
        if (r < minCenter) minCenter = r;
        for (let j = i + 1; j < glasses.length; j++) {
          const d = Math.hypot(g.x - glasses[j]!.x, g.z - glasses[j]!.z);
          if (d < minPair) minPair = d;
        }
      }
      expect(minPair).toBeGreaterThanOrEqual(0.9);
      expect(minCenter - 0.43).toBeGreaterThanOrEqual(0.85);
      expect(glassLayout(tb, [...seats].reverse())).toEqual(glasses);
    }
  });

  it('prevents glass overlaps and preserves center clearance for 12 players on rect-50 and rect-80x60 tables', () => {
    for (const [length, width] of [
      [50, 50],
      [80, 60],
    ] as const) {
      const seats = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, t: i / 12 }));
      const tb = rectTable(Object.fromEntries(seats.map((s) => [s.id, s.t])), length, width);
      const glasses = glassLayout(tb, seats);
      expect(glasses).toHaveLength(12);
      const hx = tb.length / 20 - GLASS_RIM_MARGIN + 1e-6;
      const hz = tb.width / 20 - GLASS_RIM_MARGIN + 1e-6;
      let minPair = Infinity;
      let minCenter = Infinity;
      for (let i = 0; i < glasses.length; i++) {
        const g = glasses[i]!;
        expect(Math.abs(g.x)).toBeLessThanOrEqual(hx);
        expect(Math.abs(g.z)).toBeLessThanOrEqual(hz);
        const r = Math.hypot(g.x, g.z);
        if (r < minCenter) minCenter = r;
        for (let j = i + 1; j < glasses.length; j++) {
          const d = Math.hypot(g.x - glasses[j]!.x, g.z - glasses[j]!.z);
          if (d < minPair) minPair = d;
        }
      }
      expect(minPair).toBeGreaterThanOrEqual(0.9);
      expect(minCenter - 0.43).toBeGreaterThanOrEqual(0.85);
      expect(glassLayout(tb, [...seats].reverse())).toEqual(glasses);
    }
  });
});
