import { useMemo } from 'react';
import * as THREE from 'three';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import type { Quality, TableConfig } from '../lib/types.ts';
import { seatWorld } from '../lib/table.ts';
import type { SeatInfo } from './types.ts';

export const TABLE_TOP_THICKNESS = 0.4;
export const FLOOR_Y = -7.5;

function woodTexture(): THREE.CanvasTexture {
  const W = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = W;
  const g = c.getContext('2d')!;
  const planks = 6;
  const ph = W / planks;
  for (let p = 0; p < planks; p++) {
    const tone = 0.82 + Math.random() * 0.22;
    const phase = Math.random() * 100;
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < W; x += 4) {
        const yy = p * ph + y;

        const wave = Math.sin(x * 0.004 + phase) * 9 + Math.sin(x * 0.011 + phase * 2) * 3;
        const line = Math.sin((y + wave) * 0.55) * 0.5 + 0.5;
        const ring = Math.pow(Math.sin((y + wave * 1.6) * 0.09 + phase) * 0.5 + 0.5, 3);
        const l = tone * (0.78 + line * 0.1 - ring * 0.12 + (Math.random() - 0.5) * 0.05);
        g.fillStyle = `rgb(${Math.round(104 * l)},${Math.round(66 * l)},${Math.round(40 * l)})`;
        g.fillRect(x, yy, 4, 1);
      }
    }

    g.fillStyle = 'rgba(20,10,4,0.55)';
    g.fillRect(0, p * ph, W, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function labelTexture(text: string, color: string, witch: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '700 64px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const label = witch ? `🧙 ${text}` : text;
  g.lineWidth = 12;
  g.strokeStyle = 'rgba(10,6,3,0.85)';
  g.strokeText(label, 256, 64);
  g.fillStyle = witch ? '#d9b8ff' : color;
  g.fillText(label, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function TableMesh({
  table,
  seats,
  quality,
  viewerId,
}: {
  table: TableConfig;
  seats: SeatInfo[];
  quality: Quality;
  viewerId: string;
}) {
  const wood = useMemo(() => woodTexture(), []);
  const woodMat = useMemo(() => new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55, metalness: 0.05 }), [wood]);
  const edgeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3b2414', roughness: 0.7 }), []);
  const shadows = quality === 'high';
  const T = TABLE_TOP_THICKNESS;

  const isRound = table.shape === 'round';
  const R = table.diameter / 20;
  const L = table.length / 10;
  const W = table.width / 10;

  return (
    <group>

      <RigidBody type="fixed" colliders={false} friction={0.7} restitution={0.3}>
        {isRound ? (
          <CylinderCollider args={[1, R]} position={[0, -1, 0]} friction={0.7} restitution={0.3} />
        ) : (
          <CuboidCollider args={[L / 2, 1, W / 2]} position={[0, -1, 0]} friction={0.7} restitution={0.3} />
        )}
      </RigidBody>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[80, 0.5, 80]} position={[0, FLOOR_Y - 0.5, 0]} friction={0.9} restitution={0.2} />
      </RigidBody>

      {isRound ? (
        <>
          <mesh position={[0, -T / 2, 0]} receiveShadow={shadows} castShadow={shadows} material={[edgeMat, woodMat, edgeMat]}>
            <cylinderGeometry args={[R, R * 0.985, T, 96]} />
          </mesh>
          <mesh position={[0, (FLOOR_Y - T) / 2, 0]} castShadow={shadows} material={edgeMat}>
            <cylinderGeometry args={[0.5, 0.65, -FLOOR_Y - T, 24]} />
          </mesh>
          <mesh position={[0, FLOOR_Y + 0.1, 0]} receiveShadow={shadows} material={edgeMat}>
            <cylinderGeometry args={[Math.min(R * 0.6, 3.5), Math.min(R * 0.65, 3.8), 0.2, 48]} />
          </mesh>
        </>
      ) : (
        <>
          <mesh position={[0, -T / 2, 0]} receiveShadow={shadows} castShadow={shadows} material={[edgeMat, edgeMat, woodMat, edgeMat, edgeMat, edgeMat]}>
            <boxGeometry args={[L, T, W]} />
          </mesh>
          {[
            [-1, -1],
            [1, -1],
            [-1, 1],
            [1, 1],
          ].map(([sx, sz], i) => (
            <mesh key={i} position={[sx! * (L / 2 - 0.5), (FLOOR_Y - T) / 2, sz! * (W / 2 - 0.5)]} castShadow={shadows} material={edgeMat}>
              <boxGeometry args={[0.45, -FLOOR_Y - T, 0.45]} />
            </mesh>
          ))}
        </>
      )}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y, 0]} receiveShadow={shadows}>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial color="#120c08" roughness={1} />
      </mesh>

      {seats.map((s) => (
        <SeatMarker key={s.id} table={table} seat={s} showLabel={s.id !== viewerId} />
      ))}
    </group>
  );
}

function SeatMarker({ table, seat, showLabel }: { table: TableConfig; seat: SeatInfo; showLabel: boolean }) {
  const w = seatWorld(table, seat.t);
  const tex = useMemo(() => labelTexture(seat.name, seat.color, seat.isWitch), [seat.name, seat.color, seat.isWitch]);
  const inset = 0.9;
  return (
    <group>

      <mesh position={[w.x - w.nx * inset, 0.012, w.z - w.nz * inset]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.3, 32]} />
        <meshStandardMaterial color={seat.color} roughness={0.8} transparent opacity={0.6} />
      </mesh>
      {seat.isWitch && (
        <mesh position={[w.x - w.nx * inset, 0.014, w.z - w.nz * inset]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.34, 0.42, 32]} />
          <meshBasicMaterial color="#9b6ae0" />
        </mesh>
      )}
      {showLabel && (
        <sprite position={[w.x + w.nx * 1.2, 1.1, w.z + w.nz * 1.2]} scale={[2.4, 0.6, 1]}>
          <spriteMaterial map={tex} transparent depthWrite={false} />
        </sprite>
      )}
    </group>
  );
}
