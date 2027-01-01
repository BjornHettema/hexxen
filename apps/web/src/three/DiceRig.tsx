import { useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, RoundCuboidCollider, useRapier, type CollisionEnterPayload, type IntersectionEnterPayload, type RapierRigidBody } from '@react-three/rapier';
import type { DieFace } from '@hexxen/engine';
import type { TableLive, ThrowFrame } from '@hexxen/room';
import type { DiceStyle, PipStyle, Quality, TableConfig } from '../lib/types.ts';
import { glassLayout, type GlassPlacement } from '../lib/table.ts';
import {
  BEER_ANGULAR_DAMPING,
  BEER_ENTRY_SPEED,
  BEER_GRAVITY_SCALE,
  BEER_LINEAR_DAMPING,
  BEER_SURFACE_Y,
  DRY_ANGULAR_DAMPING,
  DRY_LINEAR_DAMPING,
  GLASS_TOP_RADIUS,
  glassContaining,
} from './glassShape.ts';
import { DIE_SIZE, FACES, bodyMaterial, decalGeometry, decalMaterial, dieGeometry, faceUp, readTop } from './diceAssets.ts';
import { DieGlow } from './DieGlow.tsx';
import { FRAME_INTERVAL_MS, StreamPlayer, encodePose } from './throwStream.ts';
import type { Finger, Focus, RollResult, ScenePhase, SeatInfo, ThrowCommand, WatchInfo, WorldSeat } from './types.ts';
import { clack, glassClink, splash } from '../lib/sound.ts';

const G = 98.1;
const HALF = DIE_SIZE / 2;
const HAND_DISTANCE = 2.95;
const HAND_DROP = 0.36;
const HAND_SPACING = 0.24;
const SWIPE_REFERENCE_DISTANCE = 2.5;
const SPRING_K = 210;
const SPRING_C = 13;
const CAMERA_FOV = 50;

type Mode = 'hand' | 'flying' | 'rest' | 'fixed';

interface HandState {
  ready: boolean;
  p: THREE.Vector3;
  v: THREE.Vector3;
  q: THREE.Quaternion;
  w: THREE.Vector3;
  j: THREE.Vector3;
}

export interface DiceRigProps {
  phase: ScenePhase;
  inHand: [boolean, boolean];
  selected: [boolean, boolean];
  style: DiceStyle;
  pips: PipStyle;
  quality: Quality;
  table: TableConfig;
  viewer: WorldSeat;
  throwCmd: ThrowCommand | null;
  watch: WatchInfo | null;
  finger: MutableRefObject<Finger>;
  focus: MutableRefObject<Focus>;
  sound: boolean;
  onRolled: (r: RollResult) => void;
  onDieTap: (i: 0 | 1) => void;
  onThrowFrame?: ((frame: ThrowFrame) => void) | undefined;
  throwStream?: MutableRefObject<StreamPlayer | null> | undefined;
  onTableLive?: ((live: TableLive) => void) | undefined;
  watchLive?: MutableRefObject<{ playerId: string; live: TableLive; at: number } | null> | undefined;
  watchSelected?: [boolean, boolean] | undefined;
  seats?: SeatInfo[] | undefined;
  onSplash?: ((x: number, y: number, z: number) => void) | undefined;
}

const fwd = new THREE.Vector3();
const camUp = new THREE.Vector3();
const right = new THREE.Vector3();
const anchor = new THREE.Vector3();
const target = new THREE.Vector3();
const accel = new THREE.Vector3();
const axis = new THREE.Vector3();
const wTarget = new THREE.Vector3();
const dq = new THREE.Quaternion();
const ndc = new THREE.Vector2();
const raycaster = new THREE.Raycaster();
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const IDLE_AXIS = new THREE.Vector3(0.4, 1, 0.2).normalize();
const rnd = new THREE.Vector3();
const HELD_MIN_SPIN = 2.2;
const HELD_MAX_SPIN = 42;
const HELD_SPIN_DECAY = 1.4;
const WILD_FROM = 1.2;
const WILD_SPAN = 1;
const restQ = new THREE.Quaternion();
const baseFaceQ = new THREE.Quaternion();
const diffQ = new THREE.Quaternion();
const focusPt0 = new THREE.Vector3();
const focusPt1 = new THREE.Vector3();

interface StreamRest {
  x: number;
  z: number;
  yaw: number;
  onTable: boolean;
}

function yawOf(value: DieFace, q: THREE.Quaternion): number {
  const face = FACES.find((f) => f.value === value) ?? FACES[0]!;
  baseFaceQ.setFromUnitVectors(face.axis, WORLD_UP);
  diffQ.copy(baseFaceQ).invert().premultiply(q);
  return 2 * Math.atan2(diffQ.y, diffQ.w);
}

function newHand(): HandState {
  return {
    ready: false,
    p: new THREE.Vector3(),
    v: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    w: new THREE.Vector3(),
    j: new THREE.Vector3(0.3, 0.8, -0.5).normalize(),
  };
}

function horizontal(v: THREE.Vector3): THREE.Vector3 {
  const h = new THREE.Vector3(v.x, 0, v.z);
  return h.lengthSq() > 1e-6 ? h.normalize() : h;
}

function clampToTable(table: TableConfig, x: number, z: number): [number, number] {
  if (table.shape === 'round') {
    const R = (table.diameter / 20) * 0.85;
    const r = Math.hypot(x, z);
    return r > R ? [(x * R) / r, (z * R) / r] : [x, z];
  }
  const hx = (table.length / 20) * 0.86;
  const hz = (table.width / 20) * 0.86;
  return [Math.max(-hx, Math.min(hx, x)), Math.max(-hz, Math.min(hz, z))];
}

function overTable(table: TableConfig, x: number, z: number): boolean {
  if (table.shape === 'round') return Math.hypot(x, z) < table.diameter / 20;
  return Math.abs(x) < table.length / 20 && Math.abs(z) < table.width / 20;
}

function nearGlass(pos: { x: number; y: number; z: number }, glasses: readonly GlassPlacement[]): boolean {
  const maxR = GLASS_TOP_RADIUS + DIE_SIZE * 0.85;
  for (const g of glasses) {
    if (Math.hypot(pos.x - g.x, pos.z - g.z) <= maxR) return true;
  }
  return false;
}

const STILL_LIN = 0.2;
const STILL_ANG = 0.5;
const LOOSE_AFTER = 1.8;
const LOOSE_LIN = 1.2;
const LOOSE_ANG = 4;
const MAX_ROLL = 3.5;

export function DiceRig(props: DiceRigProps) {
  const { rapier } = useRapier();
  const b0 = useRef<RapierRigidBody>(null);
  const b1 = useRef<RapierRigidBody>(null);
  const bodies = [b0, b1] as const;
  const modes = useRef<[Mode, Mode]>(['hand', 'hand']);
  const hands = useRef<[HandState, HandState]>([newHand(), newHand()]);
  const roll = useRef<{
    t: number;
    still: number;
    loose: number;
    clip: number;
    thrown: [boolean, boolean];
    throwId: number;
    lastSampleAt: number;
  } | null>(null);
  const scripted = useRef<{
    t: number;
    duration: number;
    startPos: [THREE.Vector3, THREE.Vector3];
    startQuat: [THREE.Quaternion, THREE.Quaternion];
    endPos: [THREE.Vector3, THREE.Vector3];
    endQuat: [THREE.Quaternion, THREE.Quaternion];
    values: [DieFace, DieFace];
    thrown: [boolean, boolean];
    clacked: boolean;
  } | null>(null);
  const lastCmd = useRef(-1);
  const settledKey = useRef(-1);
  const settledStreamSeq = useRef(-1);
  const lastWatchPlayer = useRef<string | null>(null);
  const streamRest = useRef<[StreamRest, StreamRest] | null>(null);
  const drainKey = useRef(-1);
  const drainTime = useRef(0);
  const liveLastAt = useRef(0);
  const liveLastAim = useRef(false);
  const liveLastInHand = useRef<string>('');
  const liveLastCueAt = useRef(0);
  const liveHandPose = useRef<[THREE.Vector3, THREE.Vector3]>([new THREE.Vector3(), new THREE.Vector3()]);
  const liveHandQuat = useRef<[THREE.Quaternion, THREE.Quaternion]>([new THREE.Quaternion(), new THREE.Quaternion()]);
  const yaws = useRef<[number, number]>([0.3, -0.5]);
  const soaked = useRef<[boolean, boolean]>([false, false]);
  const p = useRef(props);
  p.current = props;
  const glasses = useMemo(() => (props.seats ? glassLayout(props.table, props.seats) : []), [props.table, props.seats]);
  const glassesRef = useRef<GlassPlacement[]>(glasses);
  glassesRef.current = glasses;
  const { camera, size } = useThree();

  const dryOff = (i: 0 | 1, b: RapierRigidBody) => {
    if (!soaked.current[i]) return;
    soaked.current[i] = false;
    b.setLinearDamping(DRY_LINEAR_DAMPING);
    b.setAngularDamping(DRY_ANGULAR_DAMPING);
    b.setGravityScale(1, true);
  };

  const plunge = (i: 0 | 1, b: RapierRigidBody, glass: GlassPlacement) => {
    if (soaked.current[i]) return;
    soaked.current[i] = true;
    b.setLinearDamping(BEER_LINEAR_DAMPING);
    b.setAngularDamping(BEER_ANGULAR_DAMPING);
    b.setGravityScale(BEER_GRAVITY_SCALE, true);
    const v = b.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    const slow = speed > BEER_ENTRY_SPEED ? BEER_ENTRY_SPEED / speed : 1;
    b.setLinvel({ x: v.x * slow, y: v.y * slow, z: v.z * slow }, true);
    const surface: [number, number, number] = [glass.x, glass.surfaceY + BEER_SURFACE_Y, glass.z];
    if (p.current.sound) splash();
    p.current.onSplash?.(...surface);
    p.current.onTableLive?.({ mode: 'rolling', cue: 'splash', splashPos: surface });
  };

  const setMode = (i: 0 | 1, m: Mode) => {
    const b = bodies[i].current;
    if (!b || modes.current[i] === m) return;
    if (m === 'hand' || m === 'flying') dryOff(i, b);
    if (m === 'hand') {
      const t = b.translation();
      const r = b.rotation();
      const h = hands.current[i];
      h.p.set(t.x, t.y, t.z);
      h.v.set(0, 0, 0);
      h.q.set(r.x, r.y, r.z, r.w);
      h.w.set(0, 0, 0);
      h.ready = true;
      b.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
    } else if (m === 'fixed') {
      b.setBodyType(rapier.RigidBodyType.Fixed, true);
    } else {
      b.setBodyType(rapier.RigidBodyType.Dynamic, true);
    }
    modes.current[i] = m;
  };

  const launch = (cmd: ThrowCommand) => {
    const { inHand, viewer, table } = p.current;
    const thrown: [boolean, boolean] = [inHand[0], inHand[1]];

    if (cmd.targetValues) {
      roll.current = null;
      const startPos: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
      const startQuat: [THREE.Quaternion, THREE.Quaternion] = [new THREE.Quaternion(), new THREE.Quaternion()];
      const endPos: [THREE.Vector3, THREE.Vector3] = [new THREE.Vector3(), new THREE.Vector3()];
      const endQuat: [THREE.Quaternion, THREE.Quaternion] = [new THREE.Quaternion(), new THREE.Quaternion()];
      const rightH = horizontal(right);
      let fwdH = horizontal(fwd);
      if (Math.abs(fwd.y) > 0.9) fwdH = horizontal(camUp);
      const both = thrown[0] && thrown[1];
      ([0, 1] as const).forEach((i) => {
        const b = bodies[i].current;
        if (!b) return;
        const t = b.translation();
        const r = b.rotation();
        if (!thrown[i]) {
          setMode(i, 'fixed');
          startPos[i].set(t.x, t.y, t.z);
          endPos[i].set(t.x, t.y, t.z);
          startQuat[i].set(r.x, r.y, r.z, r.w);
          endQuat[i].set(r.x, r.y, r.z, r.w);
          return;
        }
        const side = both ? (i === 0 ? -1 : 1) : 1;
        const useAnchor = !hands.current[i].ready || modes.current[i] === 'fixed';
        if (useAnchor) {
          startPos[i].copy(anchor).addScaledVector(rightH, both ? side * 0.28 : 0);
          startQuat[i].set(r.x, r.y, r.z, r.w);
        } else {
          startPos[i].set(t.x, t.y, t.z);
          startQuat[i].set(r.x, r.y, r.z, r.w);
        }
        setMode(i, 'hand');
        b.setNextKinematicTranslation(startPos[i]);
        b.setNextKinematicRotation(startQuat[i]);
        const endX = rightH.x * side * 0.34 + fwdH.x * (i === 0 ? -0.06 : 0.08);
        const endZ = rightH.z * side * 0.34 + fwdH.z * (i === 0 ? -0.06 : 0.08);
        endPos[i].set(endX, HALF, endZ);
        faceUp(cmd.targetValues![i], yaws.current[i] + (i === 0 ? 0.2 : -0.25), endQuat[i]);
      });
      scripted.current = {
        t: 0,
        duration: 0.6,
        startPos,
        startQuat,
        endPos,
        endQuat,
        values: cmd.targetValues,
        thrown,
        clacked: false,
      };
      return;
    }
    scripted.current = null;

    const rightH = horizontal(right);
    let fwdH = horizontal(fwd);
    if (Math.abs(fwd.y) > 0.9) fwdH = horizontal(camUp);

    const visibleH = 2 * SWIPE_REFERENCE_DISTANCE * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
    const unitsPerPx = visibleH / Math.max(1, size.height);
    const swipe = cmd.swipe ?? { vx: cmd.aimX * 700, vy: -(900 + cmd.strength * 1800) };
    const vxc = swipe.vx * unitsPerPx;
    const vyc = -swipe.vy * unitsPerPx;
    const flat = new THREE.Vector3().addScaledVector(rightH, vxc).addScaledVector(fwdH, vyc);
    const speed = flat.length();
    const unit = speed > 1e-3 ? flat.clone().divideScalar(speed) : fwdH.clone();
    const wildness = (speed - 1.5) / 8;
    const strength = THREE.MathUtils.clamp(wildness, 0, 1);
    const seatDistance = Math.max(2, Math.hypot(viewer.x, viewer.z));

    ([0, 1] as const).forEach((i) => {
      const b = bodies[i].current;
      if (!b) return;
      if (!thrown[i]) {
        setMode(i, 'fixed');
        return;
      }
      const handW = hands.current[i].w.clone();
      setMode(i, 'flying');
      const side = thrown[0] && thrown[1] ? (i === 0 ? -1 : 1) : 0;
      if (!hands.current[i].ready) {
        const startPos = anchor.clone().addScaledVector(right, side * 0.26);
        b.setTranslation({ x: startPos.x, y: startPos.y, z: startPos.z }, true);
        hands.current[i].p.copy(startPos);
        hands.current[i].ready = true;
      }
      const s = b.translation();
      const lin = new THREE.Vector3();

      const fromButton = cmd.swipe === null;
      const aim = unit.clone();
      const minForward = fromButton ? 0.3 : 0.05;
      if (aim.dot(fwdH) < minForward) aim.addScaledVector(fwdH, minForward - aim.dot(fwdH)).normalize();
      if (fromButton) aim.applyAxisAngle(WORLD_UP, (Math.random() - 0.5) * 0.7);
      const perp = new THREE.Vector3(-aim.z, 0, aim.x);
      const reach = fromButton
        ? seatDistance * (0.35 + 0.6 * strength) * (0.8 + Math.random() * 0.4)
        : seatDistance * (0.3 + 0.7 * strength);
      const scatter = fromButton ? 0.9 : 0.3 + 0.3 * strength;
      const rawX = s.x + aim.x * reach + perp.x * side * 0.3 + (Math.random() - 0.5) * scatter;
      const rawZ = s.z + aim.z * reach + perp.z * side * 0.3 + (Math.random() - 0.5) * scatter;
      const [inX, inZ] = clampToTable(table, rawX, rawZ);
      const wildFrom = WILD_FROM * THREE.MathUtils.clamp(seatDistance / 5, 0.72, 1);
      const overshoot = fromButton ? 0 : THREE.MathUtils.clamp((wildness - wildFrom) / WILD_SPAN, 0, 1);
      const tx = inX + (rawX - inX) * overshoot;
      const tz = inZ + (rawZ - inZ) * overshoot;
      const reined = Math.hypot(rawX - tx, rawZ - tz) > 0.2;
      const carry = reined ? 0.84 : 0.92;
      const horizDist = Math.hypot(tx - s.x, tz - s.z);
      const T = fromButton
        ? THREE.MathUtils.clamp(0.24 + horizDist * 0.048 + (Math.random() - 0.5) * 0.05, 0.24, 0.56)
        : THREE.MathUtils.clamp(0.16 + horizDist * 0.045 + 0.04 * strength, 0.17, 0.46);
      lin.set(((tx - s.x) / T) * carry, (HALF + 0.05 - s.y) / T + 0.5 * G * T, ((tz - s.z) / T) * carry);
      b.setLinvel({ x: lin.x, y: lin.y, z: lin.z }, true);

      const spinSpeed = fromButton ? 32 + Math.random() * 14 : 20 + 14 * strength + Math.random() * 6;
      const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(spinSpeed)
        .add(handW.clampLength(0, 25).multiplyScalar(1.4));
      b.setAngvel({ x: spin.x, y: spin.y, z: spin.z }, true);
    });
    roll.current = { t: 0, still: 0, loose: 0, clip: 0, thrown, throwId: cmd.id, lastSampleAt: 0 };
    if (p.current.onThrowFrame && p.current.quality !== 'off') {
      const d0 = b0.current ? encodePose(b0.current.translation(), b0.current.rotation()) : null;
      const d1 = b1.current ? encodePose(b1.current.translation(), b1.current.rotation()) : null;
      if (d0 || d1) p.current.onThrowFrame({ throwId: cmd.id, at: 0, dice: [d0, d1] });
    }
  };

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 30);
    const P = p.current;
    P.focus.current.streaming = false;

    camera.getWorldDirection(fwd);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    anchor.copy(camera.position).addScaledVector(fwd, HAND_DISTANCE + 0.1).addScaledVector(camUp, -HAND_DROP);
    const f = P.finger.current;
    const aiming = P.phase === 'hand' && f.active;
    if (aiming) {
      ndc.set(f.x, f.y);
      raycaster.setFromCamera(ndc, camera);
      raycaster.ray.at(HAND_DISTANCE, anchor);
    }

    if (P.phase === 'rolling' && P.throwCmd && P.throwCmd.id !== lastCmd.current && b0.current && b1.current) {
      lastCmd.current = P.throwCmd.id;
      launch(P.throwCmd);
    }

    const time = state.clock.elapsedTime;
    if (P.phase === 'watch' && P.watch) {
      watchFrame(P.watch, dt, state.invalidate);
      return;
    }
    settledKey.current = -1;
    settledStreamSeq.current = -1;
    lastWatchPlayer.current = null;
    streamRest.current = null;
    drainKey.current = -1;
    drainTime.current = 0;

    const sc = scripted.current;
    if (sc && P.phase === 'rolling') {
      sc.t += dt;
      const u = Math.min(1, sc.t / sc.duration);
      const ease = 1 - Math.pow(1 - u, 3);
      const hop = u < 0.72 ? Math.sin((u / 0.72) * Math.PI) * 0.95 : Math.sin(((u - 0.72) / 0.28) * Math.PI) * 0.16;
      if (!sc.clacked && u >= 0.72) {
        sc.clacked = true;
        if (P.sound) clack(0.5);
      }
      const focus = P.focus.current;
      let ptCount = 0;
      for (let idx = 0; idx < 2; idx++) {
        const i = idx as 0 | 1;
        const b = bodies[i].current;
        if (!b) continue;
        if (sc.thrown[i]) {
          target.lerpVectors(sc.startPos[i], sc.endPos[i], ease);
          target.y += hop;
          dq.slerpQuaternions(sc.startQuat[i], sc.endQuat[i], ease);
          if (u < 1) {
            const spinAmt = (1 - ease) * Math.PI * 2.2 * (i === 0 ? 1 : -1);
            baseFaceQ.setFromAxisAngle(i === 0 ? right : IDLE_AXIS, spinAmt);
            dq.premultiply(baseFaceQ).normalize();
          }
          setMode(i, 'hand');
          if (u >= 1) {
            b.setTranslation({ x: sc.endPos[i].x, y: sc.endPos[i].y, z: sc.endPos[i].z }, true);
            b.setRotation({ x: sc.endQuat[i].x, y: sc.endQuat[i].y, z: sc.endQuat[i].z, w: sc.endQuat[i].w }, true);
            hands.current[i].p.copy(sc.endPos[i]);
            hands.current[i].q.copy(sc.endQuat[i]);
            hands.current[i].ready = true;
            setMode(i, 'fixed');
          } else {
            b.setNextKinematicTranslation(target);
            b.setNextKinematicRotation(dq);
          }
          (ptCount === 0 ? focusPt0 : focusPt1).copy(u >= 1 ? sc.endPos[i] : target);
          ptCount += 1;
        } else {
          (ptCount === 0 ? focusPt0 : focusPt1).copy(sc.endPos[i]);
          ptCount += 1;
        }
      }
      focus.valid = ptCount > 0;
      if (ptCount === 2) {
        focus.point.copy(focusPt0).add(focusPt1).multiplyScalar(0.5);
        focus.spread = focusPt0.distanceTo(focusPt1);
      } else if (ptCount === 1) {
        focus.point.copy(focusPt0);
        focus.spread = 0;
      }
      if (u >= 1) {
        scripted.current = null;
        P.onRolled({ values: sc.values, thrown: sc.thrown, offTable: false, cocked: [false, false], inGlass: false });
      }
      state.invalidate();
      return;
    }
    if (sc && P.phase !== 'rolling') scripted.current = null;

    const onlyOne = P.phase === 'hand' && P.inHand[0] !== P.inHand[1];
    for (let idx = 0; idx < 2; idx++) {
      const i = idx as 0 | 1;
      const b = bodies[i].current;
      if (!b) continue;
      const toHand = P.phase === 'idle' || (P.phase === 'hand' && P.inHand[i]);
      if (!toHand) {
        if (P.phase === 'hand' && !P.inHand[i]) setMode(i, 'fixed');
        continue;
      }
      setMode(i, 'hand');
      const h = hands.current[i];
      if (!h.ready) {
        const t = b.translation();
        h.p.set(t.x, t.y, t.z);
        h.ready = true;
      }
      target
        .copy(anchor)
        .addScaledVector(right, onlyOne ? 0 : (i === 0 ? -1 : 1) * HAND_SPACING)
        .addScaledVector(camUp, aiming ? 0 : Math.sin(time * 2 + i * 1.3) * 0.02);
      const k = aiming ? SPRING_K * (i === 0 ? 1 : 0.72) : SPRING_K * 0.6;
      accel.copy(target).sub(h.p).multiplyScalar(k).addScaledVector(h.v, -SPRING_C * (aiming ? 1 : 1.2));
      h.v.addScaledVector(accel, dt);
      if (h.v.length() > 60) h.v.setLength(60);
      h.p.addScaledVector(h.v, dt);

      axis.crossVectors(WORLD_UP, h.v);
      const motion = h.v.length();
      if (aiming) {
        rnd.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
        h.j.lerp(rnd, 1 - Math.exp(-dt * 3)).normalize();
        if (axis.lengthSq() > 1e-6) wTarget.copy(axis.normalize()).multiplyScalar(motion * 7);
        else wTarget.set(0, 0, 0);
        wTarget.addScaledVector(h.j, motion * 4 + HELD_MIN_SPIN);
        if (wTarget.length() > h.w.length()) h.w.lerp(wTarget, 1 - Math.exp(-dt * 10));
        else h.w.multiplyScalar(Math.exp(-dt * HELD_SPIN_DECAY));
        if (h.w.length() < HELD_MIN_SPIN) h.w.lerp(wTarget, 1 - Math.exp(-dt * 4));
        if (h.w.length() > HELD_MAX_SPIN) h.w.setLength(HELD_MAX_SPIN);
      } else {
        if (axis.lengthSq() > 1e-6) wTarget.copy(axis.normalize()).multiplyScalar(motion * 5);
        else wTarget.set(0, 0, 0);
        wTarget.addScaledVector(IDLE_AXIS, 1.2);
        h.w.lerp(wTarget, 1 - Math.exp(-dt * 8));
      }
      const angle = h.w.length() * dt;
      if (angle > 1e-6) {
        dq.setFromAxisAngle(axis.copy(h.w).normalize(), angle);
        h.q.premultiply(dq).normalize();
      }
      b.setNextKinematicTranslation(h.p);
      b.setNextKinematicRotation(h.q);
    }

    if (P.phase === 'hand' && P.onTableLive && P.quality !== 'off') {
      const nowMs = performance.now();
      const handKey = `${Number(P.inHand[0])}${Number(P.inHand[1])}`;
      const changedState = handKey !== liveLastInHand.current || aiming !== liveLastAim.current;
      const shouldStream = aiming && nowMs - liveLastAt.current >= 50;
      if (changedState || shouldStream) {
        liveLastInHand.current = handKey;
        liveLastAim.current = aiming;
        liveLastAt.current = nowMs;
        const d0 = b0.current ? encodePose(b0.current.translation(), b0.current.rotation()) : null;
        const d1 = b1.current ? encodePose(b1.current.translation(), b1.current.rotation()) : null;
        P.onTableLive({
          mode: 'hand',
          inHand: [P.inHand[0], P.inHand[1]],
          aiming,
          dice: [d0, d1],
        });
      }
    } else if (P.phase !== 'hand') {
      liveLastInHand.current = '';
      liveLastAim.current = false;
    }

    const focus = P.focus.current;
    let ptCount = 0;
    for (let idx = 0; idx < 2; idx++) {
      const i = idx as 0 | 1;
      const b = bodies[i].current;
      if (!b || modes.current[i] === 'hand') continue;
      const t = b.translation();
      if (t.y < -0.6) continue;
      (ptCount === 0 ? focusPt0 : focusPt1).set(t.x, t.y, t.z);
      ptCount += 1;
    }
    focus.valid = ptCount > 0;
    if (ptCount === 2) {
      focus.point.copy(focusPt0).add(focusPt1).multiplyScalar(0.5);
      focus.spread = focusPt0.distanceTo(focusPt1);
    } else if (ptCount === 1) {
      focus.point.copy(focusPt0);
      focus.spread = 0;
    }

    const r = roll.current;
    if (r) {
      r.t += dt;
      let allStill = true;
      let allLoose = true;
      let clipped = false;
      for (let idx = 0; idx < 2; idx++) {
        const i = idx as 0 | 1;
        const b = bodies[i].current;
        if (!b || !r.thrown[i]) continue;
        const v = b.linvel();
        const w = b.angvel();
        const lv = Math.hypot(v.x, v.y, v.z);
        const av = Math.hypot(w.x, w.y, w.z);
        if (lv > STILL_LIN || av > STILL_ANG) allStill = false;
        if (lv > LOOSE_LIN || av > LOOSE_ANG) allLoose = false;
        const pos = b.translation();
        if (soaked.current[i] && !glassContaining(pos, glassesRef.current)) dryOff(i, b);
        if (
          pos.y > -0.5 &&
          pos.y < HALF * 0.55 &&
          overTable(p.current.table, pos.x, pos.z) &&
          !nearGlass(pos, glassesRef.current)
        ) {
          clipped = true;
        }
      }
      r.still = allStill && r.t > 0.4 ? r.still + dt : 0;
      r.loose = allLoose && r.t > LOOSE_AFTER ? r.loose + dt : 0;
      r.clip = clipped && r.t > 0.6 ? r.clip + dt : 0;
      if (r.still > 0.3 || r.loose > 0.35 || r.clip > 0.4 || r.t > MAX_ROLL) {
        roll.current = null;
        const values = [1, 1] as RollResult['values'];
        const offTableDie: [boolean, boolean] = [false, false];
        const cocked: [boolean, boolean] = [false, false];
        let inGlass = false;
        for (let idx = 0; idx < 2; idx++) {
          const i = idx as 0 | 1;
          const b = bodies[i].current;
          if (!b) continue;
          const top = readTop(b.rotation());
          values[i] = top.value;
          if (!r.thrown[i]) continue;
          const pos = b.translation();
          if (
            pos.y > -0.5 &&
            pos.y < HALF * 0.55 &&
            overTable(p.current.table, pos.x, pos.z) &&
            !nearGlass(pos, glassesRef.current)
          ) {
            b.setTranslation({ x: pos.x, y: HALF, z: pos.z }, true);
          }
          setMode(i, 'rest');
          const finalPos = b.translation();
          const hitGlass = glassContaining(finalPos, glassesRef.current);
          if (hitGlass) {
            inGlass = true;
            offTableDie[i] = true;
            plunge(i, b, hitGlass);
          } else if (finalPos.y < -0.6) {
            offTableDie[i] = true;
          }
          cocked[i] = !offTableDie[i] && (top.flatness < 0.86 || finalPos.y > HALF + 0.14);
        }
        const offTable = offTableDie[0] || offTableDie[1];
        if (P.onThrowFrame && P.quality !== 'off') {
          const at = Math.min(10000, Math.round(r.t * 1000));
          const d0 = r.thrown[0] && b0.current ? encodePose(b0.current.translation(), b0.current.rotation()) : null;
          const d1 = r.thrown[1] && b1.current ? encodePose(b1.current.translation(), b1.current.rotation()) : null;
          P.onThrowFrame({ throwId: r.throwId, at, dice: [d0, d1], end: true });
        }
        P.onRolled({ values, thrown: r.thrown, offTable, cocked, inGlass });
      } else if (P.onThrowFrame && P.quality !== 'off') {
        const at = Math.min(10000, Math.round(r.t * 1000));
        if (at - r.lastSampleAt >= FRAME_INTERVAL_MS && at > r.lastSampleAt) {
          r.lastSampleAt = at;
          const d0 = r.thrown[0] && b0.current ? encodePose(b0.current.translation(), b0.current.rotation()) : null;
          const d1 = r.thrown[1] && b1.current ? encodePose(b1.current.translation(), b1.current.rotation()) : null;
          if (d0 || d1) P.onThrowFrame({ throwId: r.throwId, at, dice: [d0, d1] });
        }
      }
    }
    if (P.phase === 'hand' || P.phase === 'idle' || P.phase === 'rolling' || roll.current !== null || scripted.current !== null) {
      state.invalidate();
    }
  });

  const watchFrame = (w: WatchInfo, dt: number, invalidate: () => void) => {
    roll.current = null;
    if (lastWatchPlayer.current !== w.playerId) {
      lastWatchPlayer.current = w.playerId;
      drainKey.current = -1;
      drainTime.current = 0;
    }
    const stream = p.current.throwStream?.current ?? null;
    stream?.syncPlayer(w.playerId);
    const info = stream?.peek() ?? null;
    const hasNewStream = !!info && info.seq !== settledStreamSeq.current;
    let hop = false;
    let needMore = false;

    if (w.key !== settledKey.current) {
      if (!w.thrown) {
        settledKey.current = w.key;
        streamRest.current = null;
        yaws.current = [Math.random() * Math.PI * 2, Math.random() * Math.PI * 2];
        hop = !hasNewStream && w.values !== null;
      } else if (hasNewStream && stream && info) {
        if (drainKey.current !== w.key) {
          drainKey.current = w.key;
          drainTime.current = 0;
        }
        drainTime.current += dt;
        needMore = true;
        if (info.finished || drainTime.current >= 0.15) {
          const finalSample = stream.sample();
          const rest: [StreamRest, StreamRest] = [0, 1].map((i) => {
            const idx = i as 0 | 1;
            const pos = finalSample?.dice[idx]?.p ?? hands.current[idx].p;
            const quat = finalSample?.dice[idx]?.q ?? hands.current[idx].q;
            const face = w.values ? w.values[idx] : readTop(quat).value;
            return {
              x: pos.x,
              z: pos.z,
              yaw: yawOf(face, quat),
              onTable: pos.y >= -0.6 && overTable(p.current.table, pos.x, pos.z),
            };
          }) as [StreamRest, StreamRest];
          streamRest.current = rest;
          settledKey.current = w.key;
          settledStreamSeq.current = info.seq;
          drainKey.current = -1;
          drainTime.current = 0;
        }
      } else {
        settledKey.current = w.key;
        streamRest.current = null;
        yaws.current = [Math.random() * Math.PI * 2, Math.random() * Math.PI * 2];
        hop = true;
      }
    }

    if (stream && info && info.seq !== settledStreamSeq.current) {
      stream.step(dt);
      const sampled = stream.sample();
      if (sampled) {
        ([0, 1] as const).forEach((i) => {
          const b = bodies[i].current;
          if (!b) return;
          setMode(i, 'hand');
          const h = hands.current[i];
          const pose = sampled.dice[i];
          if (pose) {
            h.p.copy(pose.p);
            h.q.copy(pose.q);
          }
          h.v.set(0, 0, 0);
          h.ready = true;
          b.setNextKinematicTranslation(h.p);
          b.setNextKinematicRotation(h.q);
        });
        const focus = p.current.focus.current;
        focus.streaming = !sampled.finished;
        focus.valid = true;
        const pts: THREE.Vector3[] = [];
        ([0, 1] as const).forEach((i) => {
          if (hands.current[i].p.y >= -0.6) pts.push(hands.current[i].p);
        });
        if (pts.length === 2) {
          focus.point.copy(pts[0]!).add(pts[1]!).multiplyScalar(0.5);
          focus.spread = pts[0]!.distanceTo(pts[1]!);
        } else if (pts.length === 1) {
          focus.point.copy(pts[0]!);
          focus.spread = 0;
        } else {
          const [fx, fz] = clampToTable(p.current.table, w.focus.x * 0.6, w.focus.z * 0.6);
          focus.point.set(fx, HALF, fz);
          focus.spread = 1.8;
        }
        invalidate();
        return;
      }
    }

    const [cx, cz] = clampToTable(p.current.table, w.seat.x * 0.45, w.seat.z * 0.45);
    const px = -w.seat.nz;
    const pz = w.seat.nx;
    const rest = streamRest.current;
    const liveEntry = p.current.watchLive?.current ?? null;
    const hasHandLive =
      !!liveEntry &&
      liveEntry.playerId === w.playerId &&
      liveEntry.live.mode === 'hand' &&
      !!liveEntry.live.dice &&
      Date.now() - liveEntry.at < 2500;
    ([0, 1] as const).forEach((i) => {
      const b = bodies[i].current;
      if (!b) return;
      setMode(i, 'hand');
      const h = hands.current[i];
      const side = i === 0 ? -1 : 1;
      const r = rest?.[i];
      const dieInHand = liveEntry?.live.inHand ? liveEntry.live.inHand[i] : true;
      if (hasHandLive && dieInHand && liveEntry?.live.dice?.[i]) {
        const pose = liveEntry.live.dice[i]!;
        liveHandPose.current[i].set(pose[0] / 1000, pose[1] / 1000, pose[2] / 1000);
        liveHandQuat.current[i].set(pose[3] / 1000, pose[4] / 1000, pose[5] / 1000, pose[6] / 1000);
        if (liveHandQuat.current[i].lengthSq() > 1e-8) liveHandQuat.current[i].normalize();
        const k = 1 - Math.exp(-dt * 18);
        h.p.lerp(liveHandPose.current[i], k);
        h.q.slerp(liveHandQuat.current[i], k).normalize();
        h.v.set(0, 0, 0);
        b.setNextKinematicTranslation(h.p);
        b.setNextKinematicRotation(h.q);
        if (
          h.p.distanceToSquared(liveHandPose.current[i]) > 1e-5 ||
          Math.abs(h.q.dot(liveHandQuat.current[i])) < 0.9999
        ) {
          needMore = true;
        }
        return;
      }
      if (w.values) {
        if (r && r.onTable) {
          target.set(r.x, HALF, r.z);
        } else {
          target.set(cx + px * side * 0.3, HALF, cz + pz * side * 0.3);
          if (hop) h.v.y += 9 + i * 2;
        }
      } else {
        target.set(w.seat.x * 0.82 + px * side * 0.32, 1.5, w.seat.z * 0.82 + pz * side * 0.32);
      }
      accel.copy(target).sub(h.p).multiplyScalar(SPRING_K * 0.6).addScaledVector(h.v, -SPRING_C * 1.2);
      h.v.addScaledVector(accel, dt);
      if (h.v.length() > 60) h.v.setLength(60);
      h.p.addScaledVector(h.v, dt);
      const yaw = w.values && r && r.onTable ? r.yaw : yaws.current[i];
      const desiredFace: DieFace = w.values ? w.values[i] : i === 0 ? 6 : 5;
      faceUp(desiredFace, yaw, restQ);
      h.q.slerp(restQ, 1 - Math.exp(-dt * 7));
      b.setNextKinematicTranslation(h.p);
      b.setNextKinematicRotation(h.q);
      if (
        h.p.distanceToSquared(target) > 1e-5 ||
        h.v.lengthSq() > 1e-4 ||
        Math.abs(h.q.dot(restQ)) < 0.9999
      ) {
        needMore = true;
      }
    });
    const focus = p.current.focus.current;
    focus.valid = true;
    if (w.values && w.thrown) {
      if (rest && rest[0].onTable && rest[1].onTable) {
        focus.point.set((rest[0].x + rest[1].x) * 0.5, HALF, (rest[0].z + rest[1].z) * 0.5);
        focus.spread = Math.hypot(rest[0].x - rest[1].x, rest[0].z - rest[1].z);
      } else {
        focus.point.set(cx, HALF, cz);
        focus.spread = 0.6;
      }
    } else {
      const [fx, fz] = clampToTable(p.current.table, w.focus.x * 0.6, w.focus.z * 0.6);
      focus.point.set(fx, HALF, fz);
      focus.spread = 1.8;
    }
    if (needMore) invalidate();
  };

  const onLiquid = (i: 0 | 1, payload: IntersectionEnterPayload) => {
    const b = bodies[i].current;
    const other = payload.other.rigidBodyObject?.userData as { kind?: string; seatId?: string } | undefined;
    if (!b || modes.current[i] !== 'flying' || other?.kind !== 'glass') return;
    const glass = glassesRef.current.find((g) => g.seatId === other.seatId);
    if (glass) plunge(i, b, glass);
  };

  const onHit = (i: 0 | 1, payload: CollisionEnterPayload) => {
    if (modes.current[i] !== 'flying') return;
    const b = bodies[i].current;
    if (!b) return;
    const v = b.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    const otherData = payload.other.rigidBodyObject?.userData as { kind?: string } | undefined;
    const isGlass = otherData?.kind === 'glass';
    if (p.current.sound) {
      if (isGlass) glassClink(speed / 14);
      else clack(speed / 18);
    }
    if (p.current.onTableLive) {
      const nowMs = performance.now();
      if (nowMs - liveLastCueAt.current >= 90) {
        liveLastCueAt.current = nowMs;
        p.current.onTableLive({ mode: 'rolling', cue: isGlass ? 'glassClink' : 'clack' });
      }
    }
  };

  return (
    <>
      {([0, 1] as const).map((i) => (
        <RigidBody
          key={i}
          ref={bodies[i]}
          type="kinematicPosition"
          colliders={false}
          ccd
          linearDamping={DRY_LINEAR_DAMPING}
          angularDamping={DRY_ANGULAR_DAMPING}
          position={[(i === 0 ? -1 : 1) * 0.3, 4, 6]}
          onCollisionEnter={(payload) => onHit(i, payload)}
          onIntersectionEnter={(payload) => onLiquid(i, payload)}
        >
          <RoundCuboidCollider args={[HALF - 0.03, HALF - 0.03, HALF - 0.03, 0.03]} friction={0.45} restitution={0.35} density={2} />
          <Die
            style={props.style}
            pips={props.pips}
            quality={props.quality}
            selected={
              props.phase === 'settled'
                ? props.selected[i]
                : props.phase === 'watch'
                  ? !!props.watchSelected?.[i]
                  : false
            }
            onTap={props.phase === 'settled' ? () => props.onDieTap(i) : undefined}
          />
        </RigidBody>
      ))}
    </>
  );
}

function Die({
  style,
  pips,
  quality,
  selected,
  onTap,
}: {
  style: DiceStyle;
  pips: PipStyle;
  quality: Quality;
  selected: boolean;
  onTap: (() => void) | undefined;
}) {
  const shadows = quality === 'high';
  return (
    <group
      onClick={(e) => {
        if (!onTap) return;
        e.stopPropagation();
        onTap();
      }}
    >
      <mesh geometry={dieGeometry(style, quality)} material={bodyMaterial(style, quality)} castShadow={shadows} receiveShadow={shadows} />
      {FACES.map((f) => (
        <mesh key={f.value} position={f.pos} rotation={f.rot} geometry={decalGeometry} material={decalMaterial(f.value, style, pips)} renderOrder={1} />
      ))}
      <DieGlow light={quality === 'high'} visible={selected} />
    </group>
  );
}
