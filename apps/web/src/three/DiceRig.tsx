import { useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, RoundCuboidCollider, type RapierRigidBody } from '@react-three/rapier';
import { RigidBodyType } from '@dimforge/rapier3d-compat';
import type { DiceStyle, PipStyle, Quality, TableConfig } from '../lib/types.ts';
import { DIE_SIZE, FACES, bodyMaterial, decalGeometry, decalMaterial, dieGeometry, highlightMaterial, readTop } from './diceAssets.ts';
import type { Finger, RollResult, ScenePhase, ThrowCommand, WorldSeat } from './types.ts';
import { clack } from '../lib/sound.ts';

const G = 98.1;
const HALF = DIE_SIZE / 2;

type Mode = 'hand' | 'flying' | 'rest' | 'fixed';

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
  finger: MutableRefObject<Finger>;

  focus: MutableRefObject<{ point: THREE.Vector3; valid: boolean }>;
  sound: boolean;
  onRolled: (r: RollResult) => void;
  onDieTap: (i: 0 | 1) => void;
}

const fwd = new THREE.Vector3();
const camUp = new THREE.Vector3();
const right = new THREE.Vector3();
const anchor = new THREE.Vector3();
const target = new THREE.Vector3();
const cur = new THREE.Vector3();
const qCur = new THREE.Quaternion();
const qTarget = new THREE.Quaternion();
const euler = new THREE.Euler();
const ndc = new THREE.Vector2();
const raycaster = new THREE.Raycaster();

export function DiceRig(props: DiceRigProps) {
  const b0 = useRef<RapierRigidBody>(null);
  const b1 = useRef<RapierRigidBody>(null);
  const bodies = [b0, b1] as const;
  const modes = useRef<[Mode, Mode]>(['hand', 'hand']);
  const roll = useRef<{ t: number; still: number; thrown: [boolean, boolean] } | null>(null);
  const lastCmd = useRef(-1);
  const p = useRef(props);
  p.current = props;
  const { camera } = useThree();

  const setMode = (i: 0 | 1, m: Mode) => {
    const b = bodies[i].current;
    if (!b || modes.current[i] === m) return;
    if (m === 'hand') b.setBodyType(RigidBodyType.KinematicPositionBased, true);
    else if (m === 'fixed') b.setBodyType(RigidBodyType.Fixed, true);
    else b.setBodyType(RigidBodyType.Dynamic, true);
    modes.current[i] = m;
  };

  const launch = (cmd: ThrowCommand) => {
    const { inHand, viewer, table } = p.current;
    const thrown: [boolean, boolean] = [inHand[0], inHand[1]];
    const dirX = -viewer.nx;
    const dirZ = -viewer.nz;
    const rX = viewer.nz;
    const rZ = -viewer.nx;
    const D = Math.max(2, Math.hypot(viewer.x, viewer.z));
    ([0, 1] as const).forEach((i) => {
      const b = bodies[i].current;
      if (!b || !thrown[i]) return;
      setMode(i, 'flying');
      const s = b.translation();
      const spread = (i === 0 ? -1 : 1) * 0.35;
      const jitter = () => (Math.random() - 0.5) * 0.5;
      let vx: number;
      let vy: number;
      let vz: number;
      if (cmd.mode === 'physics' && cmd.swipe) {
        const push = -cmd.swipe.vy * 0.011;
        const side = cmd.swipe.vx * 0.006;
        vx = dirX * push + rX * side + jitter();
        vz = dirZ * push + rZ * side + jitter();
        vy = 2.5 + -cmd.swipe.vy * 0.0025;
      } else {
        let tx = viewer.x + dirX * D * (0.45 + 0.55 * cmd.strength) + rX * (cmd.aimX * D * 0.4 + spread) + jitter();
        let tz = viewer.z + dirZ * D * (0.45 + 0.55 * cmd.strength) + rZ * (cmd.aimX * D * 0.4 + spread) + jitter();
        if (table.shape === 'round') {
          const R = table.diameter / 20;
          const r = Math.hypot(tx, tz);
          if (r > R * 0.7) {
            tx *= (R * 0.7) / r;
            tz *= (R * 0.7) / r;
          }
        } else {
          const hx = (table.length / 20) * 0.75;
          const hz = (table.width / 20) * 0.75;
          tx = Math.max(-hx, Math.min(hx, tx));
          tz = Math.max(-hz, Math.min(hz, tz));
        }
        const T = 0.36 + 0.12 * cmd.strength;
        vx = (tx - s.x) / T;
        vz = (tz - s.z) / T;
        vy = (HALF + 0.05 - s.y) / T + 0.5 * G * T;

        vx *= 0.82;
        vz *= 0.82;
      }
      b.setLinvel({ x: vx, y: vy, z: vz }, true);
      const spin = 16 + 14 * cmd.strength;
      const a = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(spin);
      b.setAngvel({ x: a.x, y: a.y, z: a.z }, true);
    });
    roll.current = { t: 0, still: 0, thrown };
  };

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const P = p.current;

    camera.getWorldDirection(fwd);
    camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    anchor.copy(camera.position).addScaledVector(fwd, 2.6).addScaledVector(camUp, -0.75);
    const f = P.finger.current;
    if (P.phase === 'hand' && f.active) {
      ndc.set(f.x, f.y);
      raycaster.setFromCamera(ndc, camera);
      raycaster.ray.at(2.4, anchor);
    }

    if (P.phase === 'rolling' && P.throwCmd && P.throwCmd.id !== lastCmd.current) {
      lastCmd.current = P.throwCmd.id;
      launch(P.throwCmd);
    }

    const time = state.clock.elapsedTime;
    ([0, 1] as const).forEach((i) => {
      const b = bodies[i].current;
      if (!b) return;
      const toHand = P.phase === 'idle' || (P.phase === 'hand' && P.inHand[i]);
      if (toHand) {
        setMode(i, 'hand');
        const spacing = f.active && P.phase === 'hand' ? 0.2 : 0.3;
        const onlyOne = P.phase === 'hand' && P.inHand[0] !== P.inHand[1];
        target
          .copy(anchor)
          .addScaledVector(right, onlyOne ? 0 : (i === 0 ? -1 : 1) * spacing)
          .addScaledVector(camUp, Math.sin(time * 2 + i * 1.3) * 0.02);
        const t = b.translation();
        cur.set(t.x, t.y, t.z);
        const far = cur.distanceTo(target) > 6;
        cur.lerp(target, far ? 1 : 1 - Math.exp(-dt * (f.active ? 22 : 9)));
        b.setNextKinematicTranslation(cur);
        const r = b.rotation();
        qCur.set(r.x, r.y, r.z, r.w);
        euler.set(time * 0.6 + i, time * 0.8 + i * 2, time * 0.3);
        qTarget.setFromEuler(euler);
        qCur.slerp(qTarget, 1 - Math.exp(-dt * 4));
        b.setNextKinematicRotation(qCur);
      } else if (P.phase === 'hand' && !P.inHand[i]) {
        setMode(i, 'fixed');
      }
    });

    let n = 0;
    const fp = P.focus.current.point.set(0, 0, 0);
    ([0, 1] as const).forEach((i) => {
      const b = bodies[i].current;
      if (!b || modes.current[i] === 'hand') return;
      const t = b.translation();
      if (t.y < -0.6) return;
      fp.x += t.x;
      fp.y += t.y;
      fp.z += t.z;
      n++;
    });
    if (n > 0) fp.divideScalar(n);
    P.focus.current.valid = n > 0;

    const r = roll.current;
    if (r) {
      r.t += dt;
      let allStill = true;
      ([0, 1] as const).forEach((i) => {
        const b = bodies[i].current;
        if (!b || !r.thrown[i]) return;
        const lv = b.linvel();
        const av = b.angvel();
        if (Math.hypot(lv.x, lv.y, lv.z) > 0.2 || Math.hypot(av.x, av.y, av.z) > 0.5) allStill = false;
      });
      r.still = allStill && r.t > 0.4 ? r.still + dt : 0;
      if (r.still > 0.3 || r.t > 7) {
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
          setMode(i, 'rest');
          if (b.translation().y < -0.6) offTable = true;
          else if (top.flatness < 0.86) cocked = true;
        });
        P.onRolled({ values, thrown: r.thrown, offTable, cocked });
      }
    }
  });

  const onHit = (i: 0 | 1) => {
    if (!p.current.sound || modes.current[i] !== 'flying') return;
    const b = bodies[i].current;
    if (!b) return;
    const v = b.linvel();
    clack(Math.hypot(v.x, v.y, v.z) / 18);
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
          <RoundCuboidCollider
            args={[HALF - 0.03, HALF - 0.03, HALF - 0.03, 0.03]}
            friction={0.45}
            restitution={0.35}
            density={2}
          />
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
      <mesh
        geometry={dieGeometry(style, quality)}
        material={bodyMaterial(style, quality)}
        castShadow={shadows}
        receiveShadow={shadows}
      />
      {FACES.map((f) => (
        <mesh key={f.value} position={f.pos} rotation={f.rot} geometry={decalGeometry} material={decalMaterial(f.value, style, pips)} />
      ))}
      {selected && (
        <mesh scale={1.22} material={highlightMaterial}>
          <boxGeometry args={[DIE_SIZE, DIE_SIZE, DIE_SIZE]} />
        </mesh>
      )}
    </group>
  );
}
