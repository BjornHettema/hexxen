import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CATCHUP_BUFFER_MS,
  CATCHUP_RATE,
  FRAME_INTERVAL_MS,
  PLAYOUT_DELAY_MS,
  StreamPlayer,
  decodePose,
  encodePose,
} from '../src/three/throwStream.ts';

describe('throwStream', () => {
  it('round-trips DiePose with quantization accuracy and clamps bounds', () => {
    const pos = new THREE.Vector3(1.2346, -0.5124, 3.8912);
    const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 2, -1).normalize(), 1.15);
    const encoded = encodePose(pos, quat);
    expect(encoded).toHaveLength(7);
    expect(encoded.every((n) => Number.isInteger(n))).toBe(true);

    const decoded = decodePose(encoded);
    expect(decoded.p.x).toBeCloseTo(pos.x, 2);
    expect(decoded.p.y).toBeCloseTo(pos.y, 2);
    expect(decoded.p.z).toBeCloseTo(pos.z, 2);
    expect(decoded.q.length()).toBeCloseTo(1, 5);
    expect(Math.abs(decoded.q.dot(quat))).toBeGreaterThan(0.999);

    const extreme = encodePose({ x: 500, y: -500, z: 120 }, { x: 2, y: -3, z: 0.5, w: 1 });
    expect(extreme[0]).toBe(100000);
    expect(extreme[1]).toBe(-100000);
    expect(extreme[2]).toBe(100000);
    expect(extreme[3]).toBe(1000);
    expect(extreme[4]).toBe(-1000);

    const zeroQuat = decodePose([0, 0, 0, 0, 0, 0, 0]);
    expect(zeroQuat.q.w).toBe(1);
    expect(zeroQuat.q.length()).toBe(1);
  });

  it('interpolates position linearly and rotation spherically after jitter buffer priming', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q0 = new THREE.Quaternion();
    const q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

    expect(
      player.push('p1', {
        throwId: 1,
        at: 0,
        dice: [encodePose({ x: 0, y: 1, z: 0 }, q0), encodePose({ x: 2, y: 1, z: 0 }, q0)],
      }),
    ).toBe(true);
    expect(
      player.push('p1', {
        throwId: 1,
        at: 100,
        dice: [encodePose({ x: 1, y: 3, z: -2 }, q1), encodePose({ x: 2, y: 1, z: 0 }, q0)],
      }),
    ).toBe(true);

    player.step(0.05);
    const s = player.sample();
    expect(s).not.toBeNull();
    expect(s!.dice[0]!.p.x).toBeCloseTo(0.5, 2);
    expect(s!.dice[0]!.p.y).toBeCloseTo(2, 2);
    expect(s!.dice[0]!.p.z).toBeCloseTo(-1, 2);

    const expectedMidQ = new THREE.Quaternion().slerpQuaternions(q0, q1, 0.5).normalize();
    expect(Math.abs(s!.dice[0]!.q.dot(expectedMidQ))).toBeGreaterThan(0.999);
    expect(s!.finished).toBe(false);
  });

  it('holds playout during initial jitter delay when buffer is below PLAYOUT_DELAY_MS', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();
    player.push('p1', {
      throwId: 1,
      at: 0,
      dice: [encodePose({ x: 0, y: 1, z: 0 }, q), encodePose({ x: 1, y: 1, z: 0 }, q)],
    });
    player.push('p1', {
      throwId: 1,
      at: 33,
      dice: [encodePose({ x: 3.3, y: 1, z: 0 }, q), encodePose({ x: 1, y: 1, z: 0 }, q)],
    });

    player.step((PLAYOUT_DELAY_MS - 10) / 1000);
    expect(player.sample()!.dice[0]!.p.x).toBeCloseTo(0, 3);

    player.push('p1', {
      throwId: 1,
      at: 66,
      dice: [encodePose({ x: 6.6, y: 1, z: 0 }, q), encodePose({ x: 1, y: 1, z: 0 }, q)],
    });
    player.step(0.016);
    expect(player.sample()!.dice[0]!.p.x).toBeGreaterThan(1);
  });

  it('catches up at 1.35x when buffer exceeds 140ms', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();
    player.push('p1', {
      throwId: 1,
      at: 0,
      dice: [encodePose({ x: 0, y: 1, z: 0 }, q), encodePose({ x: 0, y: 1, z: 0 }, q)],
    });
    player.push('p1', {
      throwId: 1,
      at: CATCHUP_BUFFER_MS + 60,
      dice: [encodePose({ x: 2, y: 1, z: 0 }, q), encodePose({ x: 0, y: 1, z: 0 }, q)],
    });

    player.step(0.1);
    const s = player.sample();
    const expectedAlpha = (100 * CATCHUP_RATE) / (CATCHUP_BUFFER_MS + 60);
    expect(s!.dice[0]!.p.x).toBeCloseTo(2 * expectedAlpha, 2);
  });

  it('rejects out-of-order, duplicate, wrong-player, and post-end frames', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();
    const p = encodePose({ x: 0, y: 1, z: 0 }, q);

    expect(player.push('p2', { throwId: 1, at: 0, dice: [p, p] })).toBe(false);
    expect(player.push('p1', { throwId: 1, at: 0, dice: [p, p] })).toBe(true);
    expect(player.push('p1', { throwId: 1, at: 0, dice: [p, p] })).toBe(false);
    expect(player.push('p1', { throwId: 1, at: 33, dice: [p, p] })).toBe(true);
    expect(player.push('p1', { throwId: 1, at: 20, dice: [p, p] })).toBe(false);
    expect(player.push('p1', { throwId: 1, at: 33, dice: [p, p], end: true })).toBe(true);
    expect(player.push('p1', { throwId: 1, at: 66, dice: [p, p] })).toBe(false);
  });

  it('preserves held die from frame 0 and returns null when frame 0 was missed', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();

    player.push('p1', {
      throwId: 1,
      at: 0,
      dice: [encodePose({ x: 0, y: 1, z: 0 }, q), encodePose({ x: -1.5, y: 0.16, z: 0.4 }, q)],
    });
    player.push('p1', {
      throwId: 1,
      at: 60,
      dice: [encodePose({ x: 1, y: 2, z: 0 }, q), null],
    });
    player.push('p1', {
      throwId: 1,
      at: 120,
      dice: [encodePose({ x: 2, y: 1, z: 0 }, q), null],
      end: true,
    });

    player.step(0.09);
    const s = player.sample();
    expect(s!.dice[0]!.p.x).toBeCloseTo(1.5, 2);
    expect(s!.dice[1]).not.toBeNull();
    expect(s!.dice[1]!.p.x).toBeCloseTo(-1.5, 2);
    expect(s!.dice[1]!.p.z).toBeCloseTo(0.4, 2);

    const missed = new StreamPlayer();
    missed.setPlayer('p1');
    missed.push('p1', {
      throwId: 2,
      at: 33,
      dice: [encodePose({ x: 1, y: 1, z: 0 }, q), null],
    });
    missed.push('p1', {
      throwId: 2,
      at: 100,
      dice: [encodePose({ x: 2, y: 1, z: 0 }, q), null],
    });
    missed.step(0.05);
    const ms = missed.sample();
    expect(ms!.dice[0]).not.toBeNull();
    expect(ms!.dice[1]).toBeNull();
  });

  it('overrides older streams on new throwId and handles end + player change cleanly', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();
    const p1 = encodePose({ x: 0, y: 1, z: 0 }, q);
    const p2 = encodePose({ x: 3, y: 2, z: -1 }, q);

    player.push('p1', { throwId: 1, at: 0, dice: [p1, p1] });
    const seq1 = player.peek()!.seq;
    expect(player.push('p1', { throwId: 2, at: 0, dice: [p2, p2] })).toBe(true);
    const seq2 = player.peek()!.seq;
    expect(seq2).toBeGreaterThan(seq1);
    expect(player.push('p1', { throwId: 1, at: 33, dice: [p1, p1] })).toBe(false);

    expect(player.push('p1', { throwId: 2, at: 80, dice: [p2, p2], end: true })).toBe(true);
    expect(player.peek()!.ended).toBe(true);
    expect(player.peek()!.finished).toBe(false);

    player.step(0.08);
    expect(player.peek()!.finished).toBe(true);
    expect(player.sample()!.finished).toBe(true);

    player.syncPlayer('p2');
    expect(player.peek()).toBeNull();
    expect(player.sample()).toBeNull();
  });

  it('handles rapid rerolls before end, reload lower throwId at 0, and null-null end frame', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();
    const p1 = encodePose({ x: -12.345, y: -1.5, z: 9.876 }, q);
    const p2 = encodePose({ x: 4.321, y: 0.16, z: -2.5 }, q);

    expect(player.push('p1', { throwId: 2, at: 0, dice: [p1, p1] })).toBe(true);
    expect(player.push('p1', { throwId: 3, at: 0, dice: [p2, p2] })).toBe(true);
    expect(player.peek()!.throwId).toBe(3);

    expect(player.push('p1', { throwId: 1, at: 33, dice: [p1, p1] })).toBe(false);
    expect(player.push('p1', { throwId: 1, at: 0, dice: [p1, p2] })).toBe(true);
    expect(player.peek()!.throwId).toBe(1);
    expect(player.push('p1', { throwId: 1, at: 66, dice: [null, null], end: true })).toBe(true);
    expect(player.peek()!.ended).toBe(true);

    expect(player.push('p1', { throwId: 1, at: 0, dice: [p2, p2] })).toBe(true);
    expect(player.peek()!.ended).toBe(false);
  });

  it('does not produce NaN poses or corrupt playhead on NaN inputs', () => {
    const encoded = encodePose({ x: Number.NaN, y: 1, z: 0 }, { x: 0, y: 0, z: 0, w: Number.NaN });
    expect(encoded.every((n) => Number.isInteger(n))).toBe(true);

    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();
    const p1 = encodePose({ x: 0, y: 1, z: 0 }, q);
    const p2 = encodePose({ x: 2, y: 1, z: 0 }, q);
    player.push('p1', { throwId: 1, at: 0, dice: [p1, p1] });
    player.push('p1', { throwId: 1, at: 100, dice: [p2, p2] });
    player.step(Number.NaN);
    const s = player.sample();
    expect(Number.isFinite(s!.dice[0]!.p.x)).toBe(true);
  });

  it('uses 52 ms (~19.2 Hz) cadence for reduced relay volume', () => {
    expect(FRAME_INTERVAL_MS).toBe(52);
  });

  it('interpolates parabolic flight with cubic Hermite curve closer than linear lerp', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();
    const yAt = (tSec: number) => 1 + 4 * tSec - 5 * tSec * tSec;
    const msList = [0, 52, 104, 156];
    for (const ms of msList) {
      const tSec = ms / 1000;
      player.push('p1', {
        throwId: 1,
        at: ms,
        dice: [encodePose({ x: tSec, y: yAt(tSec), z: 0 }, q), null],
      });
    }
    player.step(0.078);
    const s = player.sample()!;
    const exactY = yAt(0.078);
    const linearMidY = (yAt(0.052) + yAt(0.104)) / 2;
    expect(Math.abs(s.dice[0]!.p.y - exactY)).toBeLessThan(Math.abs(linearMidY - exactY));
    expect(s.dice[0]!.p.y).toBeCloseTo(exactY, 2);
  });

  it('clamps Hermite overshoot so bounce segments do not dip below lower sample y', () => {
    const player = new StreamPlayer();
    player.setPlayer('p1');
    const q = new THREE.Quaternion();
    player.push('p1', { throwId: 1, at: 0, dice: [encodePose({ x: 0, y: 1.5, z: 0 }, q), null] });
    player.push('p1', { throwId: 1, at: 100, dice: [encodePose({ x: 0.2, y: 0.16, z: 0 }, q), null] });
    player.push('p1', { throwId: 1, at: 200, dice: [encodePose({ x: 0.4, y: 0.16, z: 0 }, q), null] });
    player.push('p1', { throwId: 1, at: 300, dice: [encodePose({ x: 0.6, y: 1.5, z: 0 }, q), null] });

    player.step(0.15);
    const s = player.sample()!;
    expect(s.dice[0]!.p.y).toBeGreaterThanOrEqual(0.16);
  });
});
