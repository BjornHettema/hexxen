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

export interface GlassPlacement {
  seatId: string;
  x: number;
  z: number;
  nx: number;
  nz: number;
  angle: number;
  surfaceY: number;
  coasterYaw: number;
  coasterDx: number;
  coasterDz: number;
}

export const SEAT_MARKER_INSET = 0.9;
export const GLASS_MIN_GAP = 1.05;
export const GLASS_SEAT_GAP = 0.68;
export const GLASS_RIM_MARGIN = 0.62;
export const RECT_MAT_HEIGHT = 0.028;
const COASTER_MAT_CLEARANCE = 0.62;

export function rectMatRadius(table: TableConfig): number {
  if (table.shape === 'round') return 0;
  return Math.min(table.length / 10, table.width / 10) * 0.72 * 0.508;
}

export function tableSurfaceY(table: TableConfig, x: number, z: number): number {
  if (table.shape === 'round') return 0;
  return Math.hypot(x, z) <= rectMatRadius(table) ? 0 : -RECT_MAT_HEIGHT;
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function perimeterWorld(table: TableConfig): number {
  return table.shape === 'round'
    ? Math.PI * (table.diameter / 10)
    : 2 * (table.length / 10 + table.width / 10);
}

function clampInsideRim(table: TableConfig, x: number, z: number, margin: number): { x: number; z: number } {
  if (table.shape === 'round') {
    const maxR = Math.max(0.2, table.diameter / 20 - margin);
    const r = Math.hypot(x, z);
    if (r > maxR && r > 1e-6) {
      return { x: (x * maxR) / r, z: (z * maxR) / r };
    }
    return { x, z };
  }
  const hx = Math.max(0.2, table.length / 20 - margin);
  const hz = Math.max(0.2, table.width / 20 - margin);
  return {
    x: Math.max(-hx, Math.min(hx, x)),
    z: Math.max(-hz, Math.min(hz, z)),
  };
}

const GLASS_SAFE_PAIR_DIST = 0.9;

function seatCoasterJitter(table: TableConfig, seat: { id: string; t: number }): {
  jitterInset1: number;
  jitterInset2: number;
  jitterOffset1: number;
  jitterOffset2: number;
  coasterYawJitter: number;
  coasterDx: number;
  coasterDz: number;
} {
  const rng = mulberry32(
    hashSeed(`${table.shape}:${table.diameter}:${table.length}:${table.width}:${seat.id}:${Math.round(seat.t * 10000)}`),
  );
  const jitterInset1 = 1.15 + rng() * 0.45;
  const jitterInset2 = 1.0 + rng() * 0.42;
  const jitterOffset1 = -(0.85 + rng() * 0.55);
  const jitterOffset2 = -(0.9 + rng() * 0.62);
  const coasterShift = 0.015 + rng() * 0.04;
  const coasterShiftAngle = rng() * Math.PI * 2;
  const coasterYawJitter = (rng() - 0.5) * 1.1;
  return {
    jitterInset1,
    jitterInset2,
    jitterOffset1,
    jitterOffset2,
    coasterYawJitter,
    coasterDx: Math.cos(coasterShiftAngle) * coasterShift,
    coasterDz: Math.sin(coasterShiftAngle) * coasterShift,
  };
}

function innerRectPoint(hx: number, hz: number, frac: number): { x: number; z: number; nx: number; nz: number } {
  const perim = 4 * (hx + hz);
  let d = wrap(frac) * perim;
  if (d < 2 * hz) return { x: -hx, z: hz - d, nx: -1, nz: 0 };
  d -= 2 * hz;
  if (d < 2 * hx) return { x: -hx + d, z: -hz, nx: 0, nz: -1 };
  d -= 2 * hx;
  if (d < 2 * hz) return { x: hx, z: -hz + d, nx: 1, nz: 0 };
  d -= 2 * hz;
  return { x: hx - d, z: hz, nx: 0, nz: 1 };
}

function perimeterGlassFallback(
  table: TableConfig,
  ordered: ReadonlyArray<{ id: string; t: number }>,
): GlassPlacement[] {
  const count = ordered.length;
  const result: GlassPlacement[] = [];
  if (table.shape === 'round') {
    const maxR = Math.max(0.2, table.diameter / 20 - GLASS_RIM_MARGIN);
    const baseAngle = Math.PI / 2 + ordered[0]!.t * Math.PI * 2 - (count > 1 ? Math.PI / count : 0);
    for (let i = 0; i < count; i++) {
      const seat = ordered[i]!;
      const jitter = seatCoasterJitter(table, seat);
      const a = baseAngle + (i / count) * Math.PI * 2;
      const nx = Math.cos(a);
      const nz = Math.sin(a);
      const x = maxR * nx;
      const z = maxR * nz;
      const basePosAngle = Math.atan2(nx, nz);
      result.push({
        seatId: seat.id,
        x,
        z,
        nx,
        nz,
        angle: basePosAngle,
        surfaceY: tableSurfaceY(table, x, z),
        coasterYaw: basePosAngle + jitter.coasterYawJitter,
        coasterDx: jitter.coasterDx,
        coasterDz: jitter.coasterDz,
      });
    }
    return result;
  }

  const hx = Math.max(0.2, table.length / 20 - GLASS_RIM_MARGIN);
  const hz = Math.max(0.2, table.width / 20 - GLASS_RIM_MARGIN);
  for (let i = 0; i < count; i++) {
    const seat = ordered[i]!;
    const jitter = seatCoasterJitter(table, seat);
    const pt = innerRectPoint(hx, hz, i / count);
    const basePosAngle = Math.atan2(pt.nx, pt.nz);
    result.push({
      seatId: seat.id,
      x: pt.x,
      z: pt.z,
      nx: pt.nx,
      nz: pt.nz,
      angle: basePosAngle,
      surfaceY: tableSurfaceY(table, pt.x, pt.z),
      coasterYaw: basePosAngle + jitter.coasterYawJitter,
      coasterDx: jitter.coasterDx,
      coasterDz: jitter.coasterDz,
    });
  }
  return result;
}

export function glassLayout(
  table: TableConfig,
  seats: ReadonlyArray<{ id: string; t: number }>,
): GlassPlacement[] {
  if (seats.length === 0) return [];
  const ordered = [...seats].sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  const markers = ordered.map((s) => {
    const w = seatWorld(table, s.t);
    return {
      id: s.id,
      x: w.x - w.nx * SEAT_MARKER_INSET,
      z: w.z - w.nz * SEAT_MARKER_INSET,
    };
  });
  const perim = perimeterWorld(table);
  const minHalf = table.shape === 'round' ? table.diameter / 20 : Math.min(table.length, table.width) / 20;
  const preferredMargin = Math.min(1.0, Math.max(GLASS_RIM_MARGIN, minHalf * 0.25));
  const maxInset = Math.max(GLASS_RIM_MARGIN, minHalf - Math.min(1.35, minHalf * 0.52));
  const matR = rectMatRadius(table);
  const fallbackOffsets = [-1.04, -0.86, -1.24, -1.44, 1.04, 0.86, 1.24, -0.68, 0.68, -1.64, 1.44, 1.64, -1.84, 1.84];
  const fallbackInsets = [1.14, 0.94, 1.38, 0.76, 1.58, 0.64, 1.76];
  const placed: GlassPlacement[] = [];

  for (const seat of ordered) {
    const {
      jitterInset1,
      jitterInset2,
      jitterOffset1,
      jitterOffset2,
      coasterYawJitter,
      coasterDx,
      coasterDz,
    } = seatCoasterJitter(table, seat);

    const attempts: Array<{ inset: number; offset: number; margin: number }> = [
      { inset: Math.min(jitterInset1, maxInset), offset: jitterOffset1, margin: preferredMargin },
      { inset: Math.min(jitterInset2, maxInset), offset: jitterOffset2, margin: preferredMargin },
    ];
    for (const rawInset of fallbackInsets) {
      const inset = Math.min(rawInset, maxInset);
      for (const offset of fallbackOffsets) {
        attempts.push({ inset, offset, margin: inset >= 0.88 ? preferredMargin : GLASS_RIM_MARGIN });
      }
    }

    let best: GlassPlacement | null = null;
    let bestScore = -Infinity;

    for (const att of attempts) {
      const tCand = wrap(seat.t + att.offset / perim);
      const w = seatWorld(table, tCand);
      const clamped = clampInsideRim(table, w.x - w.nx * att.inset, w.z - w.nz * att.inset, att.margin);
      let minSeat = Infinity;
      for (const m of markers) {
        const d = Math.hypot(clamped.x - m.x, clamped.z - m.z);
        if (d < minSeat) minSeat = d;
      }
      let minGlass = Infinity;
      for (const g of placed) {
        const d = Math.hypot(clamped.x - g.x, clamped.z - g.z);
        if (d < minGlass) minGlass = d;
      }
      const straddlesMat = matR > 0 && Math.abs(Math.hypot(clamped.x, clamped.z) - matR) < COASTER_MAT_CLEARANCE;
      const baseAngle = Math.atan2(w.nx, w.nz);
      const cand: GlassPlacement = {
        seatId: seat.id,
        x: clamped.x,
        z: clamped.z,
        nx: w.nx,
        nz: w.nz,
        angle: baseAngle,
        surfaceY: tableSurfaceY(table, clamped.x, clamped.z),
        coasterYaw: baseAngle + coasterYawJitter,
        coasterDx,
        coasterDz,
      };
      if (minSeat >= GLASS_SEAT_GAP && minGlass >= GLASS_MIN_GAP && !straddlesMat) {
        best = cand;
        break;
      }
      const overlapPenalty = minGlass < GLASS_SAFE_PAIR_DIST ? (GLASS_SAFE_PAIR_DIST - minGlass) * 4 : 0;
      const score = Math.min(minSeat / GLASS_SEAT_GAP, minGlass / GLASS_MIN_GAP) - overlapPenalty - (straddlesMat ? 0.35 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }

    if (best) placed.push(best);
  }

  let minPairDist = Infinity;
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const d = Math.hypot(placed[i]!.x - placed[j]!.x, placed[i]!.z - placed[j]!.z);
      if (d < minPairDist) minPairDist = d;
    }
  }
  let minCenterDist = Infinity;
  for (const g of placed) {
    const r = Math.hypot(g.x, g.z);
    if (r < minCenterDist) minCenterDist = r;
  }
  const minRequiredCenter = Math.min(1.4, minHalf * 0.6);
  if ((placed.length >= 2 && minPairDist < GLASS_SAFE_PAIR_DIST) || minCenterDist < minRequiredCenter) {
    return perimeterGlassFallback(table, ordered);
  }

  return placed;
}
