import { useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, RoundCuboidCollider, type RapierRigidBody } from '@react-three/rapier';
import { RigidBodyType } from '@dimforge/rapier3d-compat';
import type { DiceStyle, PipStyle, Quality, TableConfig } from '../lib/types.ts';
import { DIE_SIZE, FACES, bodyMaterial, decalGeometry, decalMaterial, dieGeometry, faceUp, readTop } from './diceAssets.ts';
import { DieGlow } from './DieGlow.tsx';
import type { Finger, Focus, RollResult, ScenePhase, ThrowCommand, WatchInfo, WorldSeat } from './types.ts';
import { clack } from '../lib/sound.ts';

const G = 98.1;
const HALF = DIE_SIZE / 2;
const HAND_DISTANCE = 2.5;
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
    const R = (table.diameter / 20) * 0.72;
    const r = Math.hypot(x, z);
    return r > R ? [(x * R) / r, (z * R) / r] : [x, z];
  }
  const hx = (table.length / 20) * 0.78;
  const hz = (table.width / 20) * 0.78;
  return [Math.max(-hx, Math.min(hx, x)), Math.max(-hz, Math.min(hz, z))];
}

function overTable(table: TableConfig, x: number, z: number): boolean {
  if (table.shape === 'round') return Math.hypot(x, z) < table.diameter / 20;
  return Math.abs(x) < table.length / 20 && Math.abs(z) < table.width / 20;
}

const STILL_LIN = 0.2;
const STILL_ANG = 0.5;
const LOOSE_AFTER = 1.8;
const LOOSE_LIN = 1.2;
const LOOSE_ANG = 4;
const MAX_ROLL = 3.5;

export function DiceRig(props: DiceRigProps) {
  const b0 = useRef<RapierRigidBody>(null);
  const b1 = useRef<RapierRigidBody>(null);
  const bodies = [b0, b1] as const;
  const modes = useRef<[Mode, Mode]>(['hand', 'hand']);
  const hands = useRef<[HandState, HandState]>([newHand(), newHand()]);
  const roll = useRef<{ t: number; still: number; loose: number; clip: number; thrown: [boolean, boolean] } | null>(null);
  const lastCmd = useRef(-1);
  const watchKey = useRef(-1);
  const yaws = useRef<[number, number]>([0.3, -0.5]);
  const p = useRef(props);
  p.current = props;
  const { camera, size } = useThree();

  const setMode = (i: 0 | 1, m: Mode) => {
    const b = bodies[i].current;
    if (!b || modes.current[i] === m) return;
    if (m === 'hand') {
      const t = b.translation();
      const r = b.rotation();
      const h = hands.current[i];
      h.p.set(t.x, t.y, t.z);
      h.v.set(0, 0, 0);
      h.q.set(r.x, r.y, r.z, r.w);
      h.w.set(0, 0, 0);
      h.ready = true;
      b.setBodyType(RigidBodyType.KinematicPositionBased, true);
    } else if (m === 'fixed') {
      b.setBodyType(RigidBodyType.Fixed, true);
    } else {
      b.setBodyType(RigidBodyType.Dynamic, true);
    }
    modes.current[i] = m;
  };

  const launch = (cmd: ThrowCommand) => {
    const { inHand, viewer, table } = p.current;
    const thrown: [boolean, boolean] = [inHand[0], inHand[1]];

    const rightH = horizontal(right);
    let fwdH = horizontal(fwd);
    if (Math.abs(fwd.y) > 0.9) fwdH = horizontal(camUp);

    const visibleH = 2 * HAND_DISTANCE * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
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
      if (!b || !thrown[i]) return;
      const handW = hands.current[i].w.clone();
      setMode(i, 'flying');
      const s = b.translation();
      const side = thrown[0] && thrown[1] ? (i === 0 ? -1 : 1) : 0;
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
      const overshoot = fromButton ? 0 : THREE.MathUtils.clamp((wildness - WILD_FROM) / WILD_SPAN, 0, 1);
      const tx = inX + (rawX - inX) * overshoot;
      const tz = inZ + (rawZ - inZ) * overshoot;
      const reined = Math.hypot(rawX - tx, rawZ - tz) > 0.2;
      const carry = reined ? 0.72 : 0.85;
      const T = fromButton ? 0.5 + Math.random() * 0.12 : 0.34 + 0.14 * strength;
      lin.set(((tx - s.x) / T) * carry, (HALF + 0.05 - s.y) / T + 0.5 * G * T, ((tz - s.z) / T) * carry);
      b.setLinvel({ x: lin.x, y: lin.y, z: lin.z }, true);

      const spinSpeed = fromButton ? 32 + Math.random() * 14 : 20 + 14 * strength + Math.random() * 6;
      const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
        .normalize()
        .multiplyScalar(spinSpeed)
        .add(handW.clampLength(0, 25).multiplyScalar(1.4));
      b.setAngvel({ x: spin.x, y: spin.y, z: spin.z }, true);
    });
    roll.current = { t: 0, still: 0, loose: 0, clip: 0, thrown };
  };

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 30);
    const P = p.current;

    camera.getWorldDirection(fwd);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    anchor.copy(camera.position).addScaledVector(fwd, HAND_DISTANCE + 0.1).addScaledVector(camUp, -0.75);
    const f = P.finger.current;
    const aiming = P.phase === 'hand' && f.active;
    if (aiming) {
      ndc.set(f.x, f.y);
      raycaster.setFromCamera(ndc, camera);
      raycaster.ray.at(HAND_DISTANCE, anchor);
    }

    if (P.phase === 'rolling' && P.throwCmd && P.throwCmd.id !== lastCmd.current) {
      lastCmd.current = P.throwCmd.id;
      launch(P.throwCmd);
    }

    const time = state.clock.elapsedTime;
    if (P.phase === 'watch' && P.watch) {
      watchFrame(P.watch, dt, time);
      return;
    }
    const onlyOne = P.phase === 'hand' && P.inHand[0] !== P.inHand[1];
    ([0, 1] as const).forEach((i) => {
      const b = bodies[i].current;
      if (!b) return;
      const toHand = P.phase === 'idle' || (P.phase === 'hand' && P.inHand[i]);
      if (!toHand) {
        if (P.phase === 'hand' && !P.inHand[i]) setMode(i, 'fixed');
        return;
      }
      setMode(i, 'hand');
      const h = hands.current[i];
      if (!h.ready) {
        const t = b.translation();
        h.p.set(t.x, t.y, t.z);
        h.ready = true;
      }
      const spacing = aiming ? 0.27 : 0.26;
      target
        .copy(anchor)
        .addScaledVector(right, onlyOne ? 0 : (i === 0 ? -1 : 1) * spacing)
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
    });

    const focus = P.focus.current;
    const pts: THREE.Vector3[] = [];
    ([0, 1] as const).forEach((i) => {
      const b = bodies[i].current;
      if (!b || modes.current[i] === 'hand') return;
      const t = b.translation();
      if (t.y < -0.6) return;
      pts.push(new THREE.Vector3(t.x, t.y, t.z));
    });
    focus.valid = pts.length > 0;
    if (pts.length === 2) {
      focus.point.copy(pts[0]!).add(pts[1]!).multiplyScalar(0.5);
      focus.spread = pts[0]!.distanceTo(pts[1]!);
    } else if (pts.length === 1) {
      focus.point.copy(pts[0]!);
      focus.spread = 0;
    }

    const r = roll.current;
    if (r) {
      r.t += dt;
      let allStill = true;
      let allLoose = true;
      let clipped = false;
      ([0, 1] as const).forEach((i) => {
        const b = bodies[i].current;
        if (!b || !r.thrown[i]) return;
        const v = b.linvel();
        const w = b.angvel();
        const lv = Math.hypot(v.x, v.y, v.z);
        const av = Math.hypot(w.x, w.y, w.z);
        if (lv > STILL_LIN || av > STILL_ANG) allStill = false;
        if (lv > LOOSE_LIN || av > LOOSE_ANG) allLoose = false;
        const pos = b.translation();
        if (pos.y > -0.5 && pos.y < HALF * 0.55 && overTable(p.current.table, pos.x, pos.z)) clipped = true;
      });
      r.still = allStill && r.t > 0.4 ? r.still + dt : 0;
      r.loose = allLoose && r.t > LOOSE_AFTER ? r.loose + dt : 0;
      r.clip = clipped && r.t > 0.6 ? r.clip + dt : 0;
      if (r.still > 0.3 || r.loose > 0.35 || r.clip > 0.4 || r.t > MAX_ROLL) {
        roll.current = null;
        const values = [1, 1] as RollResult['values'];
        let offTable = false;
        let cocked = false;
        ([0, 1] as const).forEach((i) => {
          const b = bodies[i].current;
          if (!b) return;
          const top = readTop(b.rotation());
          values[i] = top.value;
          if (!r.thrown[i]) return;
          const pos = b.translation();
          if (pos.y > -0.5 && pos.y < HALF * 0.55 && overTable(p.current.table, pos.x, pos.z)) {
            b.setTranslation({ x: pos.x, y: HALF, z: pos.z }, true);
          }
          setMode(i, 'rest');
          if (b.translation().y < -0.6) offTable = true;
          else if (top.flatness < 0.86) cocked = true;
        });
        P.onRolled({ values, thrown: r.thrown, offTable, cocked });
      }
    }
  });

  const watchFrame = (w: WatchInfo, dt: number, time: number) => {
    roll.current = null;
    const hop = watchKey.current !== w.key;
    if (hop) {
      watchKey.current = w.key;
      yaws.current = [Math.random() * Math.PI * 2, Math.random() * Math.PI * 2];
    }
    const [cx, cz] = clampToTable(p.current.table, w.seat.x * 0.45, w.seat.z * 0.45);
    const px = -w.seat.nz;
    const pz = w.seat.nx;
    ([0, 1] as const).forEach((i) => {
      const b = bodies[i].current;
      if (!b) return;
      setMode(i, 'hand');
      const h = hands.current[i];
      const side = i === 0 ? -1 : 1;
      if (w.values) {
        target.set(cx + px * side * 0.3, HALF, cz + pz * side * 0.3);
        if (hop) h.v.y += 9 + i * 2;
      } else {
        target.set(w.seat.x * 0.82 + px * side * 0.32, 1.5 + Math.sin(time * 2 + i * 1.3) * 0.05, w.seat.z * 0.82 + pz * side * 0.32);
      }
      accel.copy(target).sub(h.p).multiplyScalar(SPRING_K * 0.6).addScaledVector(h.v, -SPRING_C * 1.2);
      h.v.addScaledVector(accel, dt);
      if (h.v.length() > 60) h.v.setLength(60);
      h.p.addScaledVector(h.v, dt);
      if (w.values) {
        h.q.slerp(faceUp(w.values[i], yaws.current[i], restQ), 1 - Math.exp(-dt * 7));
      } else {
        const angle = 1.2 * dt;
        h.q.premultiply(dq.setFromAxisAngle(IDLE_AXIS, angle)).normalize();
      }
      b.setNextKinematicTranslation(h.p);
      b.setNextKinematicRotation(h.q);
    });
    const focus = p.current.focus.current;
    focus.valid = true;
    if (w.values && w.thrown) {
      focus.point.set(cx, HALF, cz);
      focus.spread = 0.6;
    } else {
      const [fx, fz] = clampToTable(p.current.table, w.focus.x * 0.6, w.focus.z * 0.6);
      focus.point.set(fx, HALF, fz);
      focus.spread = 1.8;
    }
  };

  const onHit = (i: 0 | 1) => {
    if (modes.current[i] !== 'flying') return;
    const b = bodies[i].current;
    if (!b) return;
    const v = b.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    if (p.current.sound) clack(speed / 18);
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
          linearDamping={0.15}
          angularDamping={0.35}
          position={[(i === 0 ? -1 : 1) * 0.3, 4, 6]}
          onCollisionEnter={() => onHit(i)}
        >
          <RoundCuboidCollider args={[HALF - 0.03, HALF - 0.03, HALF - 0.03, 0.03]} friction={0.45} restitution={0.35} density={2} />
          <Die
            style={props.style}
            pips={props.pips}
            quality={props.quality}
            selected={props.phase === 'settled' && props.selected[i]}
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
        <mesh key={f.value} position={f.pos} rotation={f.rot} geometry={decalGeometry} material={decalMaterial(f.value, style, pips)} />
      ))}
      <DieGlow light={quality === 'high'} visible={selected} />
    </group>
  );
}
