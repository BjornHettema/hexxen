import { Quaternion, Vector3 } from 'three';
import type { GlassPlacement } from '../lib/table.ts';

export const GLASS_HEIGHT = 1.0;
export const GLASS_TOP_RADIUS = 0.4;
export const GLASS_RADIUS = 0.36;
export const GLASS_BASE_RADIUS = 0.3;
export const COASTER_THICKNESS = 0.028;
export const GLASS_BASE_THICKNESS = 0.08;
export const GLASS_WALL = 0.03;
export const BEER_TOP = 0.74;
export const FOAM_TOP = 0.82;
export const BEER_SURFACE_Y = COASTER_THICKNESS + FOAM_TOP;

export const BEER_LINEAR_DAMPING = 7.5;
export const BEER_ANGULAR_DAMPING = 6.5;
export const BEER_GRAVITY_SCALE = 0.055;
export const BEER_ENTRY_SPEED = 1.5;
export const DRY_LINEAR_DAMPING = 0.15;
export const DRY_ANGULAR_DAMPING = 0.35;

export const STAVE_COUNT = 8;

export interface GlassStave {
  halfExtents: [number, number, number];
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

export interface GlassCylinder {
  halfHeight: number;
  radius: number;
  y: number;
}

export function glassRadiusAt(height: number): number {
  return GLASS_BASE_RADIUS + (GLASS_TOP_RADIUS - GLASS_BASE_RADIUS) * (height / GLASS_HEIGHT);
}

export function glassStaves(): GlassStave[] {
  const tilt = Math.atan((GLASS_TOP_RADIUS - GLASS_BASE_RADIUS) / GLASS_HEIGHT);
  const halfHeight = GLASS_HEIGHT / 2 / Math.cos(tilt);
  const middle = glassRadiusAt(GLASS_HEIGHT / 2) - GLASS_WALL / 2;
  const halfWidth = GLASS_TOP_RADIUS * Math.tan(Math.PI / STAVE_COUNT) + GLASS_WALL / 2;
  const yAxis = new Vector3(0, 1, 0);
  const xAxis = new Vector3(1, 0, 0);
  return Array.from({ length: STAVE_COUNT }, (_, i) => {
    const angle = (i / STAVE_COUNT) * Math.PI * 2;
    const q = new Quaternion().setFromAxisAngle(yAxis, angle).multiply(new Quaternion().setFromAxisAngle(xAxis, tilt));
    return {
      halfExtents: [halfWidth, halfHeight, GLASS_WALL / 2],
      position: [Math.sin(angle) * middle, COASTER_THICKNESS + GLASS_HEIGHT / 2, Math.cos(angle) * middle],
      quaternion: [q.x, q.y, q.z, q.w],
    };
  });
}

export const GLASS_BASE: GlassCylinder = {
  halfHeight: (COASTER_THICKNESS + GLASS_BASE_THICKNESS) / 2,
  radius: GLASS_BASE_RADIUS,
  y: (COASTER_THICKNESS + GLASS_BASE_THICKNESS) / 2,
};

export const GLASS_LIQUID: GlassCylinder = {
  halfHeight: (BEER_TOP - GLASS_BASE_THICKNESS) / 2,
  radius: GLASS_BASE_RADIUS - GLASS_WALL,
  y: COASTER_THICKNESS + (BEER_TOP + GLASS_BASE_THICKNESS) / 2,
};

export function glassContaining(
  pos: { x: number; y: number; z: number },
  glasses: readonly GlassPlacement[],
): GlassPlacement | null {
  for (const g of glasses) {
    const height = pos.y - g.surfaceY;
    if (height < 0 || height > GLASS_HEIGHT + 0.3) continue;
    if (Math.hypot(pos.x - g.x, pos.z - g.z) <= GLASS_RADIUS) return g;
  }
  return null;
}
