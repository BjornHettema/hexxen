import type { TableConfig } from './types.ts';

export interface RimPoint {
  x: number;
  y: number;

  nx: number;
  ny: number;
}

export const CHAIR_SIZE = 45;
export const CHAIR_GAP = 12;

export const LIMITS = {
  diameter: { min: 60, max: 220, step: 5 },
  length: { min: 80, max: 360, step: 5 },
  width: { min: 60, max: 160, step: 5 },
} as const;

export function extent(table: TableConfig): { w: number; h: number } {
  return table.shape === 'round'
    ? { w: table.diameter, h: table.diameter }
    : { w: table.length, h: table.width };
}

const wrap = (t: number) => ((t % 1) + 1) % 1;

export function rimPoint(table: TableConfig, tRaw: number): RimPoint {
  const t = wrap(tRaw);
  if (table.shape === 'round') {
    const r = table.diameter / 2;
    const a = Math.PI / 2 + t * Math.PI * 2;
    return { x: r * Math.cos(a), y: r * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) };
  }
  const L = table.length;
  const W = table.width;
  let d = t * 2 * (L + W);

  if (d < L / 2) return { x: -d, y: W / 2, nx: 0, ny: 1 };
  d -= L / 2;

  if (d < W) return { x: -L / 2, y: W / 2 - d, nx: -1, ny: 0 };
  d -= W;

  if (d < L) return { x: -L / 2 + d, y: -W / 2, nx: 0, ny: -1 };
  d -= L;

  if (d < W) return { x: L / 2, y: -W / 2 + d, nx: 1, ny: 0 };
  d -= W;

  return { x: L / 2 - d, y: W / 2, nx: 0, ny: 1 };
}

export function nearestT(table: TableConfig, x: number, y: number): number {
  if (table.shape === 'round') {
    const a = Math.atan2(y, x);
    return wrap((a - Math.PI / 2) / (Math.PI * 2));
  }
  const L = table.length;
  const W = table.width;
  const P = 2 * (L + W);
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const candidates: { dist: number; along: number }[] = [];

  {
    const px = clamp(x, -L / 2, L / 2);
    const along = px <= 0 ? -px : P - px;
    candidates.push({ dist: Math.hypot(x - px, y - W / 2), along });
  }

  {
    const py = clamp(y, -W / 2, W / 2);
    candidates.push({ dist: Math.hypot(x + L / 2, y - py), along: L / 2 + (W / 2 - py) });
  }

  {
    const px = clamp(x, -L / 2, L / 2);
    candidates.push({ dist: Math.hypot(x - px, y + W / 2), along: L / 2 + W + (px + L / 2) });
  }

  {
    const py = clamp(y, -W / 2, W / 2);
    candidates.push({ dist: Math.hypot(x - L / 2, y - py), along: L / 2 + W + L + (py + W / 2) });
  }
  candidates.sort((a, b) => a.dist - b.dist);
  return wrap(candidates[0]!.along / P);
}

export function chairCenter(table: TableConfig, t: number): { x: number; y: number; angle: number } {
  const p = rimPoint(table, t);
  const off = CHAIR_GAP + CHAIR_SIZE / 2;
  return { x: p.x + p.nx * off, y: p.y + p.ny * off, angle: (Math.atan2(p.ny, p.nx) * 180) / Math.PI };
}

const CHAIR_SPACING = CHAIR_SIZE + 12;
const SEARCH_STEP = 0.002;

function clashes(table: TableConfig, seats: Record<string, number>, id: string, t: number): boolean {
  const c = chairCenter(table, t);
  return Object.entries(seats).some(([other, ot]) => {
    if (other === id) return false;
    const o = chairCenter(table, ot);
    return Math.hypot(c.x - o.x, c.y - o.y) < CHAIR_SPACING;
  });
}

export function freeSpot(
  table: TableConfig,
  seats: Record<string, number>,
  id: string,
  wanted: number,
  only?: 1 | -1,
): number | null {
  const start = wrap(wanted);
  if (!clashes(table, seats, id, start)) return start;
  for (let k = 1; k * SEARCH_STEP <= (only ? 1 : 0.5); k++) {
    for (const dir of only ? [only] : [1, -1]) {
      const t = wrap(start + dir * k * SEARCH_STEP);
      if (!clashes(table, seats, id, t)) return t;
    }
  }
  return null;
}

export function separateSeats(table: TableConfig, seats: Record<string, number>): Record<string, number> {
  const ids = Object.keys(seats).sort((a, b) => seats[a]! - seats[b]!);
  const placed: Record<string, number> = {};
  for (const id of ids) {
    const spot = freeSpot(table, placed, id, seats[id]!);
    placed[id] = spot ?? seats[id]!;
  }
  return placed;
}

export function fillSeats(existing: Record<string, number>, ids: string[]): Record<string, number> {
  const seats: Record<string, number> = {};
  for (const id of ids) if (existing[id] !== undefined) seats[id] = existing[id]!;
  for (const id of ids) {
    if (seats[id] !== undefined) continue;
    const taken = Object.values(seats).sort((a, b) => a - b);
    if (taken.length === 0) {
      seats[id] = 0;
      continue;
    }
    let bestStart = taken[taken.length - 1]!;
    let bestGap = taken[0]! + 1 - bestStart;
    for (let i = 0; i < taken.length - 1; i++) {
      const gap = taken[i + 1]! - taken[i]!;
      if (gap > bestGap) {
        bestGap = gap;
        bestStart = taken[i]!;
      }
    }
    seats[id] = wrap(bestStart + bestGap / 2);
  }
  return seats;
}

export function seatOrder(table: TableConfig, ids: string[]): string[] {
  const sorted = [...ids].sort((a, b) => (table.seats[a] ?? 0) - (table.seats[b] ?? 0));
  return table.direction === 'cw' ? sorted : sorted.reverse();
}

export function seatWorld(table: TableConfig, t: number): { x: number; z: number; nx: number; nz: number } {
  const p = rimPoint(table, t);
  return { x: p.x / 10, z: p.y / 10, nx: p.nx, nz: p.ny };
}
