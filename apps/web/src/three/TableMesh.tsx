import { useMemo } from 'react';
import * as THREE from 'three';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import type { Quality, TableConfig } from '../lib/types.ts';
import { SEAT_MARKER_INSET, seatWorld } from '../lib/table.ts';
import type { SeatInfo } from './types.ts';

export const TABLE_TOP_THICKNESS = 0.4;
export const FLOOR_Y = -7.5;

const textureLoader = new THREE.TextureLoader();
let cachedOakAlbedo: THREE.Texture | null = null;
let cachedCenterInlay: THREE.Texture | null = null;
let cachedOakRelief: THREE.CanvasTexture | null = null;

function oakAlbedoTexture(): THREE.Texture {
  if (cachedOakAlbedo) return cachedOakAlbedo;
  const tex = textureLoader.load('/art/table-oak-albedo.webp');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  cachedOakAlbedo = tex;
  return tex;
}

function centerInlayTexture(): THREE.Texture {
  if (cachedCenterInlay) return cachedCenterInlay;
  const tex = textureLoader.load('/art/table-center-inlay.webp');
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cachedCenterInlay = tex;
  return tex;
}

function oakReliefTexture(): THREE.CanvasTexture {
  if (cachedOakRelief) return cachedOakRelief;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const planks = 6;
  const ph = S / planks;
  g.fillStyle = '#a8a8a8';
  g.fillRect(0, 0, S, S);
  for (let p = 0; p < planks; p++) {
    const phase = p * 1.7 + 0.5;
    for (let y = 0; y < ph; y += 2) {
      const yy = p * ph + y;
      for (let x = 0; x < S; x += 4) {
        const wave = Math.sin(x * 0.008 + phase) * 5 + Math.sin(x * 0.022 + phase * 1.9) * 2;
        const grain = Math.sin((y + wave) * 0.7) * 0.5 + 0.5;
        const v = Math.round(142 + grain * 44);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(x, yy, 4, 2);
      }
    }
    g.fillStyle = '#383838';
    g.fillRect(0, p * ph, S, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  cachedOakRelief = tex;
  return tex;
}

function drawBrassWitchSigil(g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  g.save();
  g.translate(cx, cy);
  g.lineCap = 'round';
  g.lineJoin = 'round';

  g.fillStyle = '#291e15';
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#b08d57';
  g.lineWidth = 3.5;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();

  g.fillStyle = '#7d4e8c';
  g.beginPath();
  g.arc(0, 0, r * 0.78, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#efe3cd';
  g.lineWidth = 2.6;
  g.beginPath();
  g.arc(r * 0.12, 0, r * 0.44, Math.PI * 0.3, Math.PI * 1.7);
  g.stroke();

  g.fillStyle = '#e9a84c';
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r * 0.34 : r * 0.13;
    const px = r * 0.22 + Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fill();
  g.restore();
}

function labelTexture(text: string, color: string, witch: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.font = witch ? '700 56px "Fraunces", serif' : '700 54px "Plus Jakarta Sans", sans-serif';
  g.textBaseline = 'middle';
  const metrics = g.measureText(text);
  const textW = Math.min(metrics.width, 390);
  const sigilR = 24;
  const gap = 14;
  const totalW = witch ? sigilR * 2 + gap + textW : textW;
  const startX = 256 - totalW / 2;
  const textX = witch ? startX + sigilR * 2 + gap + textW / 2 : 256;

  if (witch) {
    drawBrassWitchSigil(g, startX + sigilR, 64, sigilR);
  }

  g.textAlign = 'center';
  g.lineWidth = 11;
  g.strokeStyle = 'rgba(18,13,10,0.92)';
  g.strokeText(text, textX, 64, 390);
  g.fillStyle = witch ? '#efe3cd' : color;
  g.fillText(text, textX, 64, 390);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const cornerPlateGeo = new THREE.BoxGeometry(0.46, 0.03, 0.14);
const cornerSideGeo = new THREE.BoxGeometry(0.14, 0.03, 0.46);
const cornerCapGeo = new THREE.BoxGeometry(0.48, TABLE_TOP_THICKNESS + 0.02, 0.05);
const cornerCapSideGeo = new THREE.BoxGeometry(0.05, TABLE_TOP_THICKNESS + 0.02, 0.48);
const rivetGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.022, 8);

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
  const high = quality === 'high';
  const T = TABLE_TOP_THICKNESS;
  const isRound = table.shape === 'round';
  const R = table.diameter / 20;
  const L = table.length / 10;
  const W = table.width / 10;
  const inlaySize = (isRound ? table.diameter / 10 : Math.min(L, W)) * 0.72;

  const woodMat = useMemo(() => {
    const map = oakAlbedoTexture().clone();
    map.needsUpdate = true;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const rx = isRound ? Math.max(1.5, R / 2.6) : Math.max(1.5, L / 5.2);
    const ry = isRound ? Math.max(1.5, R / 2.6) : Math.max(1.5, W / 5.2);
    map.repeat.set(rx, ry);

    const relief = oakReliefTexture().clone();
    relief.needsUpdate = true;
    relief.wrapS = relief.wrapT = THREE.RepeatWrapping;
    relief.repeat.set(rx, ry);

    return new THREE.MeshStandardMaterial({
      map,
      roughnessMap: high ? relief : null,
      bumpMap: high ? relief : null,
      bumpScale: high ? 0.028 : 0,
      roughness: high ? 0.62 : 0.72,
      metalness: 0.05,
    });
  }, [high, isRound, R, L, W]);

  const edgeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b1b11', roughness: 0.76, metalness: 0.04 }), []);
  const brassMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b08d57', roughness: 0.34, metalness: 0.8 }), []);
  const ironMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3d352e', roughness: 0.56, metalness: 0.65 }), []);
  const inlayMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: centerInlayTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        roughness: 0.48,
        metalness: 0.32,
      }),
    [],
  );

  const brassInset = 0.2;
  const brassWidth = 0.05;
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];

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
          <mesh position={[0, -T / 2, 0]} receiveShadow={high} castShadow={high} material={[edgeMat, woodMat, edgeMat]}>
            <cylinderGeometry args={[R, R * 0.985, T, high ? 96 : 48]} />
          </mesh>
          <mesh position={[0, (FLOOR_Y - T) / 2, 0]} castShadow={high} material={edgeMat}>
            <cylinderGeometry args={[0.5, 0.65, -FLOOR_Y - T, 24]} />
          </mesh>
          <mesh position={[0, FLOOR_Y + 0.1, 0]} receiveShadow={high} material={edgeMat}>
            <cylinderGeometry args={[Math.min(R * 0.6, 3.5), Math.min(R * 0.65, 3.8), 0.2, 48]} />
          </mesh>
          {high && (
            <mesh position={[0, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
              <ringGeometry args={[Math.max(0.5, R - 0.16), Math.max(0.56, R - 0.1), 96]} />
            </mesh>
          )}
        </>
      ) : (
        <>
          <mesh position={[0, -T / 2, 0]} receiveShadow={high} castShadow={high} material={[edgeMat, edgeMat, woodMat, edgeMat, edgeMat, edgeMat]}>
            <boxGeometry args={[L, T, W]} />
          </mesh>
          {corners.map(([sx, sz], i) => (
            <mesh key={i} position={[sx * (L / 2 - 0.5), (FLOOR_Y - T) / 2, sz * (W / 2 - 0.5)]} castShadow={high} material={edgeMat}>
              <boxGeometry args={[0.45, -FLOOR_Y - T, 0.45]} />
            </mesh>
          ))}
          {high && (
            <group>
              <mesh position={[0, 0.003, W / 2 - brassInset]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
                <planeGeometry args={[L - brassInset * 2, brassWidth]} />
              </mesh>
              <mesh position={[0, 0.003, -(W / 2 - brassInset)]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
                <planeGeometry args={[L - brassInset * 2, brassWidth]} />
              </mesh>
              <mesh position={[L / 2 - brassInset, 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
                <planeGeometry args={[brassWidth, W - brassInset * 2]} />
              </mesh>
              <mesh position={[-(L / 2 - brassInset), 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
                <planeGeometry args={[brassWidth, W - brassInset * 2]} />
              </mesh>
              {corners.map(([sx, sz], i) => (
                <group key={i} position={[sx * (L / 2), 0, sz * (W / 2)]}>
                  <mesh position={[-sx * 0.22, 0.008, -sz * 0.06]} geometry={cornerPlateGeo} material={ironMat} />
                  <mesh position={[-sx * 0.06, 0.008, -sz * 0.22]} geometry={cornerSideGeo} material={ironMat} />
                  <mesh position={[-sx * 0.22, -T / 2, sz * 0.015]} geometry={cornerCapGeo} material={ironMat} />
                  <mesh position={[sx * 0.015, -T / 2, -sz * 0.22]} geometry={cornerCapSideGeo} material={ironMat} />
                  <mesh position={[-sx * 0.07, 0.024, -sz * 0.07]} geometry={rivetGeo} material={brassMat} />
                  <mesh position={[-sx * 0.34, 0.024, -sz * 0.07]} geometry={rivetGeo} material={brassMat} />
                  <mesh position={[-sx * 0.07, 0.024, -sz * 0.34]} geometry={rivetGeo} material={brassMat} />
                </group>
              ))}
            </group>
          )}
        </>
      )}

      <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} material={inlayMat} receiveShadow={high}>
        <planeGeometry args={[inlaySize, inlaySize]} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y, 0]} receiveShadow={high}>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial color="#120d0a" roughness={1} />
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
  const inset = SEAT_MARKER_INSET;
  return (
    <group>
      <mesh position={[w.x - w.nx * inset, 0.012, w.z - w.nz * inset]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.3, 32]} />
        <meshStandardMaterial color={seat.color} roughness={0.8} transparent opacity={0.62} />
      </mesh>
      {seat.isWitch && (
        <mesh position={[w.x - w.nx * inset, 0.014, w.z - w.nz * inset]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.34, 0.42, 32]} />
          <meshBasicMaterial color="#7d4e8c" />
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
