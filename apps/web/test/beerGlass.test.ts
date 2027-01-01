import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import type { GlassPlacement } from '../src/lib/table.ts';
import {
  BEER_ANGULAR_DAMPING,
  BEER_ENTRY_SPEED,
  BEER_GRAVITY_SCALE,
  BEER_LINEAR_DAMPING,
  BEER_TOP,
  COASTER_THICKNESS,
  FOAM_TOP,
  GLASS_BASE,
  GLASS_BASE_RADIUS,
  GLASS_HEIGHT,
  GLASS_LIQUID,
  GLASS_TOP_RADIUS,
  GLASS_WALL,
  STAVE_COUNT,
  glassContaining,
  glassStaves,
} from '../src/three/glassShape.ts';

type Rapier = typeof import('@dimforge/rapier3d-compat').default;

const fromTest = createRequire(import.meta.url);
const fromGame = createRequire(fromTest.resolve('@react-three/rapier'));
let RAPIER: Rapier;

const DIE_SIZE = 0.32;
const HALF = DIE_SIZE / 2;
const STEP = 1 / 90;
const placement = { seatId: 'a', x: 0, z: 0, surfaceY: 0 } as GlassPlacement;

interface Drop {
  from: [number, number, number];
  velocity: [number, number, number];
  spin?: [number, number, number];
}

function simulate({ from, velocity, spin = [0, 0, 0] }: Drop) {
  const world = new RAPIER.World({ x: 0, y: -98.1, z: 0 });
  world.timestep = STEP;
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  world.createCollider(RAPIER.ColliderDesc.cylinder(1, 5).setTranslation(0, -1, 0).setFriction(0.7), fixed);
  world.createCollider(
    RAPIER.ColliderDesc.cylinder(GLASS_BASE.halfHeight, GLASS_BASE.radius).setTranslation(0, GLASS_BASE.y, 0).setRestitution(0.1),
    fixed,
  );
  for (const s of glassStaves()) {
    const [x, y, z, w] = s.quaternion;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(...s.halfExtents)
        .setTranslation(...s.position)
        .setRotation({ x, y, z, w })
        .setFriction(0.25)
        .setRestitution(0.45),
      fixed,
    );
  }
  const liquid = world.createCollider(
    RAPIER.ColliderDesc.cylinder(GLASS_LIQUID.halfHeight, GLASS_LIQUID.radius).setTranslation(0, GLASS_LIQUID.y, 0).setSensor(true),
    fixed,
  );
  const die = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(...from)
      .setLinvel(...velocity)
      .setAngvel({ x: spin[0], y: spin[1], z: spin[2] })
      .setLinearDamping(0.15)
      .setAngularDamping(0.35)
      .setCcdEnabled(true),
  );
  const box = world.createCollider(
    RAPIER.ColliderDesc.roundCuboid(HALF - 0.03, HALF - 0.03, HALF - 0.03, 0.03).setDensity(2).setRestitution(0.35).setFriction(0.45),
    die,
  );
  let entered: number | null = null;
  let settled: number | null = null;
  for (let i = 0; i < 3.5 / STEP; i++) {
    world.step();
    if (entered === null && world.intersectionPair(liquid, box)) {
      entered = i * STEP;
      die.setLinearDamping(BEER_LINEAR_DAMPING);
      die.setAngularDamping(BEER_ANGULAR_DAMPING);
      die.setGravityScale(BEER_GRAVITY_SCALE, true);
      const v = die.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      const k = speed > BEER_ENTRY_SPEED ? BEER_ENTRY_SPEED / speed : 1;
      die.setLinvel({ x: v.x * k, y: v.y * k, z: v.z * k }, true);
    }
    const v = die.linvel();
    const pos = die.translation();
    if (entered !== null && settled === null && pos.y < 0.45 && Math.hypot(v.x, v.y, v.z) < 0.2) settled = i * STEP;
  }
  const end = die.translation();
  const result = { entered, settled, end: { x: end.x, y: end.y, z: end.z } };
  world.free();
  return result;
}

beforeAll(async () => {
  RAPIER = fromGame('@dimforge/rapier3d-compat') as Rapier;
  await RAPIER.init();
});

describe('V-4 hollow beer glass shape', () => {
  it('has the approved tumbler proportions and an opening wider than a die', () => {
    expect([GLASS_HEIGHT, GLASS_TOP_RADIUS, GLASS_BASE_RADIUS]).toEqual([1, 0.4, 0.3]);
    expect(2 * (GLASS_TOP_RADIUS - GLASS_WALL)).toBeGreaterThan(DIE_SIZE * Math.SQRT2);
    expect(BEER_TOP).toBeLessThan(FOAM_TOP);
    expect(FOAM_TOP).toBeLessThan(GLASS_HEIGHT);
  });

  it('builds 8 staves that close the ring without covering the mouth', () => {
    const staves = glassStaves();
    expect(staves).toHaveLength(STAVE_COUNT);
    for (const s of staves) {
      const inner = Math.hypot(s.position[0], s.position[2]) - s.halfExtents[2];
      expect(inner).toBeGreaterThan(HALF * Math.SQRT2);
      expect(s.halfExtents[0]).toBeGreaterThanOrEqual(GLASS_TOP_RADIUS * Math.tan(Math.PI / STAVE_COUNT));
    }
  });

  it('reports a die inside the glass and ignores one beside it', () => {
    expect(glassContaining({ x: 0.1, y: 0.3, z: 0 }, [placement])).toBe(placement);
    expect(glassContaining({ x: 0.6, y: 0.16, z: 0 }, [placement])).toBeNull();
    expect(glassContaining({ x: 0, y: 2, z: 0 }, [placement])).toBeNull();
  });
});

describe('V-4 die in beer physics', () => {
  it('sinks visibly and comes to rest on the glass base', () => {
    const { entered, settled, end } = simulate({ from: [0.05, 2.5, 0], velocity: [0, -12, 0], spin: [20, 5, 8] });
    expect(entered).not.toBeNull();
    expect(settled).not.toBeNull();
    const sinkTime = settled! - entered!;
    expect(sinkTime).toBeGreaterThan(0.35);
    expect(sinkTime).toBeLessThan(1.6);
    expect(end.y).toBeLessThan(BEER_TOP);
    expect(end.y).toBeGreaterThan(COASTER_THICKNESS);
    expect(glassContaining(end, [placement])).toBe(placement);
  });

  it('keeps every steep throw that reaches the beer inside the glass', () => {
    let sunk = 0;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const drop = simulate({
        from: [Math.cos(a) * 0.12, 2 + (i % 5) * 0.3, Math.sin(a) * 0.12],
        velocity: [Math.cos(a * 3) * 1.5, -8 - (i % 7) * 3, Math.sin(a * 3) * 1.5],
        spin: [i % 11, 25 - i, (i * 7) % 30],
      });
      if (drop.entered === null) continue;
      sunk += 1;
      expect(glassContaining(drop.end, [placement])).toBe(placement);
      expect(drop.settled).not.toBeNull();
    }
    expect(sunk).toBeGreaterThan(30);
  });

  it('blocks a fast sideways die at the wall', () => {
    for (const speed of [10, 25, 45]) {
      const { entered, end } = simulate({ from: [-2.5, 0.4, 0.02], velocity: [speed, 1, 0] });
      expect(entered).toBeNull();
      expect(glassContaining(end, [placement])).toBeNull();
    }
  });
});
