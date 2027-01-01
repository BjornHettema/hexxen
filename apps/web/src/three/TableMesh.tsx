import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import type { Quality, TableConfig } from '../lib/types.ts';
import { RECT_MAT_HEIGHT, SEAT_MARKER_INSET, seatWorld, tableSurfaceY } from '../lib/table.ts';
import { roundDecalUrl } from '../lib/artCatalog.ts';
import type { SeatInfo } from './types.ts';

const TABLE_TOP_THICKNESS = 0.4;
const OUTDOOR_TOP_THICKNESS = 0.14;
const MAT_HEIGHT = RECT_MAT_HEIGHT;
export const FLOOR_Y = -7.5;

const textureLoader = new THREE.TextureLoader();
let cachedOakAlbedo: THREE.Texture | null = null;
let cachedCenterInlay: THREE.Texture | null = null;
let cachedOakRelief: THREE.CanvasTexture | null = null;
let cachedOakRough: THREE.CanvasTexture | null = null;
let cachedOutdoorTop: THREE.CanvasTexture | null = null;
const decalCache = new Map<string, THREE.Texture>();
const milestoneRingCache = new Map<number, THREE.CanvasTexture>();

export function disposeTableTextures(): void {
  cachedOakAlbedo?.dispose();
  cachedOakAlbedo = null;
  cachedCenterInlay?.dispose();
  cachedCenterInlay = null;
  cachedOakRelief?.dispose();
  cachedOakRelief = null;
  cachedOakRough?.dispose();
  cachedOakRough = null;
  cachedOutdoorTop?.dispose();
  cachedOutdoorTop = null;
  for (const tex of decalCache.values()) tex.dispose();
  decalCache.clear();
  for (const tex of milestoneRingCache.values()) tex.dispose();
  milestoneRingCache.clear();
}

function milestoneRingTexture(tier: 50 | 100): THREE.CanvasTexture {
  const hit = milestoneRingCache.get(tier);
  if (hit) return hit;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const cx = S / 2;
  const cy = S / 2;
  const outer = S * 0.455;
  const inner = S * 0.415;

  g.strokeStyle = tier === 100 ? '#e9a84c' : '#b08d57';
  g.lineWidth = tier === 100 ? 7 : 5;
  g.beginPath();
  g.arc(cx, cy, outer, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = tier === 100 ? '#ffd980' : '#d2b077';
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(cx, cy, inner, 0, Math.PI * 2);
  g.stroke();

  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const x1 = cx + Math.cos(a) * (inner - 10);
    const y1 = cy + Math.sin(a) * (inner - 10);
    const x2 = cx + Math.cos(a) * (outer + 10);
    const y2 = cy + Math.sin(a) * (outer + 10);
    g.strokeStyle = tier === 100 ? '#ffd980' : '#b08d57';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }

  const label = tier === 100 ? 'C · 100' : 'L · 50';
  g.font = '700 28px "Fraunces", Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = tier === 100 ? '#ffd980' : '#e0c082';
  g.fillText(label, cx, cy - outer + 42);
  g.save();
  g.translate(cx, cy + outer - 42);
  g.rotate(Math.PI);
  g.fillText(label, 0, 0);
  g.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  milestoneRingCache.set(tier, tex);
  return tex;
}

function decalTexture(url: string, onLoad?: () => void): THREE.Texture {
  const hit = decalCache.get(url);
  if (hit) return hit;
  const tex = textureLoader.load(url, () => onLoad?.());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  decalCache.set(url, tex);
  return tex;
}

function outdoorTopTexture(): THREE.CanvasTexture {
  if (cachedOutdoorTop) return cachedOutdoorTop;
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 58;
    d[i + 1] = 64;
    d[i + 2] = 63;
    d[i + 3] = 255;
  }
  for (let i = 0; i < 4200; i++) {
    const x = (i * 97) % S;
    const y = (i * 193) % S;
    const v = 54 + ((i * 13) % 18);
    for (let dy = 0; dy < 2; dy++) {
      const py = y + dy;
      if (py >= S) continue;
      for (let dx = 0; dx < 2; dx++) {
        const px = x + dx;
        if (px >= S) continue;
        const off = (py * S + px) * 4;
        d[off] = v;
        d[off + 1] = v + 4;
        d[off + 2] = v + 3;
      }
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  cachedOutdoorTop = tex;
  return tex;
}

function oakAlbedoTexture(onLoad?: () => void): THREE.Texture {
  if (cachedOakAlbedo) return cachedOakAlbedo;
  const tex = textureLoader.load('/art/table-oak-albedo.webp', () => onLoad?.());
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  cachedOakAlbedo = tex;
  return tex;
}

function centerInlayTexture(onLoad?: () => void): THREE.Texture {
  if (cachedCenterInlay) return cachedCenterInlay;
  const tex = textureLoader.load('/art/table-center-inlay.webp', () => onLoad?.());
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
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = 156;
    d[i + 1] = 156;
    d[i + 2] = 156;
    d[i + 3] = 255;
  }
  for (let p = 0; p < planks; p++) {
    const phase = p * 1.7 + 0.5;
    const knotX = ((p * 173 + 90) % (S - 120)) + 60;
    const knotY = p * ph + ph * 0.52;
    const seamStart = Math.floor(p * ph);
    for (let y = 0; y < ph; y += 2) {
      const yy = seamStart + y;
      for (let x = 0; x < S; x += 3) {
        const dx = (x - knotX) * 0.035;
        const dy = (yy - knotY) * 0.09;
        const knot = Math.exp(-(dx * dx + dy * dy)) * 16;
        const wave = Math.sin(x * 0.008 + phase) * 5 + Math.sin(x * 0.022 + phase * 1.9) * 2.4 + knot;
        const grain = Math.sin((y + wave) * 0.78) * 0.5 + 0.5;
        const pore = ((x * 31 + yy * 17) % 29 === 0) ? -22 : 0;
        const v = Math.max(24, Math.min(245, Math.round(118 + grain * 86 + pore)));
        for (let dy2 = 0; dy2 < 2; dy2++) {
          const py = yy + dy2;
          if (py >= S) continue;
          for (let dx2 = 0; dx2 < 3; dx2++) {
            const px = x + dx2;
            if (px >= S) continue;
            const off = (py * S + px) * 4;
            d[off] = v;
            d[off + 1] = v;
            d[off + 2] = v;
          }
        }
      }
    }
    const paintRow = (rowY: number, height: number, shade: number) => {
      for (let ry = rowY; ry < rowY + height; ry++) {
        if (ry < 0 || ry >= S) continue;
        for (let x = 0; x < S; x++) {
          const off = (ry * S + x) * 4;
          d[off] = shade;
          d[off + 1] = shade;
          d[off + 2] = shade;
        }
      }
    };
    paintRow(seamStart, 2, 0x52);
    paintRow(seamStart + 2, 3, 0x1a);
    paintRow(seamStart + 5, 2, 0x6c);
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  cachedOakRelief = tex;
  return tex;
}

function oakRoughnessTexture(): THREE.CanvasTexture {
  if (cachedOakRough) return cachedOakRough;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const planks = 6;
  const ph = S / planks;
  for (let p = 0; p < planks; p++) {
    const base = 148 + (p % 3) * 18;
    g.fillStyle = `rgb(${base},${base},${base})`;
    g.fillRect(0, p * ph, S, ph);
    g.fillStyle = 'rgb(214,214,214)';
    g.fillRect(0, p * ph, S, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  cachedOakRough = tex;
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
const seatDotGeo = new THREE.CircleGeometry(0.3, 32);
const witchSeatRingGeo = new THREE.RingGeometry(0.34, 0.42, 32);
const rivetDummy = new THREE.Object3D();

const CORNERS: [number, number][] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];

export function TableMesh({
  table,
  seats,
  quality,
  viewerId,
  milestone = 0,
}: {
  table: TableConfig;
  seats: SeatInfo[];
  quality: Quality;
  viewerId: string;
  milestone?: 0 | 50 | 100 | undefined;
}) {
  const { invalidate } = useThree();
  const high = quality === 'high';
  const T = TABLE_TOP_THICKNESS;
  const isRound = table.shape === 'round';
  const R = table.diameter / 20;
  const L = table.length / 10;
  const W = table.width / 10;
  const inlaySize = (isRound ? table.diameter / 10 : Math.min(L, W)) * 0.72;
  const rivetsRef = useRef<THREE.InstancedMesh>(null);

  const woodBundle = useMemo(() => {
    if (isRound) return null;
    const map = oakAlbedoTexture(() => invalidate()).clone();
    map.needsUpdate = true;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const rx = Math.max(1.5, L / 5.2);
    const ry = Math.max(1.5, W / 5.2);
    map.repeat.set(rx, ry);

    const relief = high ? oakReliefTexture().clone() : null;
    if (relief) {
      relief.needsUpdate = true;
      relief.wrapS = relief.wrapT = THREE.RepeatWrapping;
      relief.repeat.set(rx, ry);
    }

    const rough = high ? oakRoughnessTexture().clone() : null;
    if (rough) {
      rough.needsUpdate = true;
      rough.wrapS = rough.wrapT = THREE.RepeatWrapping;
      rough.repeat.set(rx, ry);
    }

    const mat = new THREE.MeshStandardMaterial({
      map,
      roughnessMap: rough,
      bumpMap: relief,
      bumpScale: high ? 0.068 : 0,
      roughness: high ? 0.68 : 0.74,
      metalness: 0.05,
    });
    return { mat, map, relief, rough };
  }, [isRound, high, L, W, invalidate]);

  useEffect(() => {
    if (!woodBundle) return;
    return () => {
      woodBundle.mat.dispose();
      woodBundle.map.dispose();
      woodBundle.relief?.dispose();
      woodBundle.rough?.dispose();
    };
  }, [woodBundle]);

  const outdoorMat = useMemo(
    () =>
      isRound
        ? new THREE.MeshStandardMaterial({
            map: outdoorTopTexture(),
            roughness: 0.76,
            metalness: 0.08,
          })
        : null,
    [isRound],
  );
  const rimSteelMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5c6163', roughness: 0.42, metalness: 0.72 }), []);
  const edgeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b1b11', roughness: 0.76, metalness: 0.04 }), []);
  const matEdgeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1b1410', roughness: 0.92, metalness: 0.02 }), []);
  const brassMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b08d57', roughness: 0.34, metalness: 0.8 }), []);
  const ironMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3d352e', roughness: 0.56, metalness: 0.65 }), []);
  const inlayMat = useMemo(
    () =>
      isRound
        ? null
        : new THREE.MeshStandardMaterial({
            map: centerInlayTexture(() => invalidate()),
            transparent: true,
            depthWrite: true,
            roughness: 0.64,
            metalness: 0.18,
          }),
    [isRound, invalidate],
  );

  useEffect(() => () => outdoorMat?.dispose(), [outdoorMat]);
  useEffect(() => () => inlayMat?.dispose(), [inlayMat]);

  useEffect(
    () => () => {
      rimSteelMat.dispose();
      edgeMat.dispose();
      matEdgeMat.dispose();
      brassMat.dispose();
      ironMat.dispose();
    },
    [rimSteelMat, edgeMat, matEdgeMat, brassMat, ironMat],
  );

  const chosenDecalUrl = isRound ? roundDecalUrl(table.decalId) : null;
  const roundDecalMat = useMemo(
    () =>
      chosenDecalUrl
        ? new THREE.MeshStandardMaterial({
            map: decalTexture(chosenDecalUrl, () => invalidate()),
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            opacity: 0.56,
            roughness: 0.58,
            metalness: 0.08,
          })
        : null,
    [chosenDecalUrl, invalidate],
  );

  useEffect(() => () => roundDecalMat?.dispose(), [roundDecalMat]);

  const milestoneMat = useMemo(
    () =>
      high && (milestone === 50 || milestone === 100)
        ? new THREE.MeshStandardMaterial({
            map: milestoneRingTexture(milestone),
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            roughness: 0.36,
            metalness: 0.75,
          })
        : null,
    [high, milestone],
  );

  useEffect(() => () => milestoneMat?.dispose(), [milestoneMat]);

  useLayoutEffect(() => {
    const mesh = rivetsRef.current;
    if (!mesh || isRound || !high) return;
    let idx = 0;
    for (const [sx, sz] of CORNERS) {
      const cx = sx * (L / 2);
      const cz = sz * (W / 2);
      const offsets: [number, number][] = [
        [-sx * 0.07, -sz * 0.07],
        [-sx * 0.34, -sz * 0.07],
        [-sx * 0.07, -sz * 0.34],
      ];
      for (const [ox, oz] of offsets) {
        rivetDummy.position.set(cx + ox, -MAT_HEIGHT + 0.024, cz + oz);
        rivetDummy.rotation.set(0, 0, 0);
        rivetDummy.scale.set(1, 1, 1);
        rivetDummy.updateMatrix();
        mesh.setMatrixAt(idx++, rivetDummy.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [isRound, high, L, W]);

  const brassInset = 0.2;
  const brassWidth = 0.05;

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
          {outdoorMat && (
            <mesh position={[0, -OUTDOOR_TOP_THICKNESS / 2, 0]} receiveShadow={high} castShadow={high} material={[rimSteelMat, outdoorMat, rimSteelMat]}>
              <cylinderGeometry args={[R, R, OUTDOOR_TOP_THICKNESS, high ? 96 : 48]} />
            </mesh>
          )}
          <mesh position={[0, -OUTDOOR_TOP_THICKNESS * 0.45, 0]} rotation={[Math.PI / 2, 0, 0]} material={rimSteelMat}>
            <torusGeometry args={[R, 0.042, 10, high ? 96 : 48]} />
          </mesh>
          <mesh position={[0, (FLOOR_Y - OUTDOOR_TOP_THICKNESS) / 2, 0]} castShadow={high} material={ironMat}>
            <cylinderGeometry args={[0.16, 0.18, -FLOOR_Y - OUTDOOR_TOP_THICKNESS, 16]} />
          </mesh>
          {[0, Math.PI / 2].map((rot, idx) => (
            <group key={idx} rotation={[0, rot, 0]}>
              <mesh position={[0, FLOOR_Y + 0.12, 0]} castShadow={high} material={ironMat}>
                <boxGeometry args={[Math.min(R * 1.15, 3.8), 0.16, 0.16]} />
              </mesh>
            </group>
          ))}
          {roundDecalMat && (
            <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]} material={roundDecalMat} receiveShadow={high}>
              <circleGeometry args={[R * 0.68, high ? 72 : 40]} />
            </mesh>
          )}
        </>
      ) : (
        <>
          {woodBundle && (
            <mesh position={[0, -T / 2 - MAT_HEIGHT, 0]} receiveShadow={high} castShadow={high} material={[edgeMat, edgeMat, woodBundle.mat, edgeMat, edgeMat, edgeMat]}>
              <boxGeometry args={[L, T, W]} />
            </mesh>
          )}
          {inlayMat && (
            <mesh position={[0, -MAT_HEIGHT / 2, 0]} receiveShadow={high} castShadow={high} material={[matEdgeMat, inlayMat, matEdgeMat]}>
              <cylinderGeometry args={[inlaySize * 0.5, inlaySize * 0.508, MAT_HEIGHT, high ? 64 : 32]} />
            </mesh>
          )}
          {CORNERS.map(([sx, sz], i) => (
            <mesh key={i} position={[sx * (L / 2 - 0.5), (FLOOR_Y - T - MAT_HEIGHT) / 2, sz * (W / 2 - 0.5)]} castShadow={high} material={edgeMat}>
              <boxGeometry args={[0.45, -FLOOR_Y - T - MAT_HEIGHT, 0.45]} />
            </mesh>
          ))}
          {high && (
            <group>
              <mesh position={[0, -MAT_HEIGHT + 0.003, W / 2 - brassInset]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
                <planeGeometry args={[L - brassInset * 2, brassWidth]} />
              </mesh>
              <mesh position={[0, -MAT_HEIGHT + 0.003, -(W / 2 - brassInset)]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
                <planeGeometry args={[L - brassInset * 2, brassWidth]} />
              </mesh>
              <mesh position={[L / 2 - brassInset, -MAT_HEIGHT + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
                <planeGeometry args={[brassWidth, W - brassInset * 2]} />
              </mesh>
              <mesh position={[-(L / 2 - brassInset), -MAT_HEIGHT + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]} material={brassMat}>
                <planeGeometry args={[brassWidth, W - brassInset * 2]} />
              </mesh>
              {CORNERS.map(([sx, sz], i) => (
                <group key={i} position={[sx * (L / 2), -MAT_HEIGHT, sz * (W / 2)]}>
                  <mesh position={[-sx * 0.22, 0.008, -sz * 0.06]} geometry={cornerPlateGeo} material={ironMat} />
                  <mesh position={[-sx * 0.06, 0.008, -sz * 0.22]} geometry={cornerSideGeo} material={ironMat} />
                  <mesh position={[-sx * 0.22, -T / 2, sz * 0.015]} geometry={cornerCapGeo} material={ironMat} />
                  <mesh position={[sx * 0.015, -T / 2, -sz * 0.22]} geometry={cornerCapSideGeo} material={ironMat} />
                </group>
              ))}
              <instancedMesh ref={rivetsRef} args={[rivetGeo, brassMat, 12]} />
            </group>
          )}
        </>
      )}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FLOOR_Y, 0]} receiveShadow={high}>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial color="#120d0a" roughness={1} />
      </mesh>

      {milestoneMat && (
        <mesh position={[0, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} material={milestoneMat}>
          <planeGeometry args={[inlaySize * 0.96, inlaySize * 0.96]} />
        </mesh>
      )}

      {seats.map((s) => (
        <SeatMarker key={s.id} table={table} seat={s} showLabel={s.id !== viewerId} />
      ))}
    </group>
  );
}

const HUD_EDGE = 0.72;
const labelPoint = new THREE.Vector3();

function hideBehindHud(
  this: THREE.Object3D,
  _renderer: THREE.WebGLRenderer,
  _scene: THREE.Scene,
  camera: THREE.Camera,
  _geometry: THREE.BufferGeometry,
  material: THREE.Material,
): void {
  material.opacity = labelPoint.setFromMatrixPosition(this.matrixWorld).project(camera).y > HUD_EDGE ? 0 : 1;
}

function SeatMarker({ table, seat, showLabel }: { table: TableConfig; seat: SeatInfo; showLabel: boolean }) {
  const w = seatWorld(table, seat.t);
  const tex = useMemo(
    () => (showLabel ? labelTexture(seat.name, seat.color, seat.isWitch) : null),
    [showLabel, seat.name, seat.color, seat.isWitch],
  );
  useEffect(() => () => tex?.dispose(), [tex]);
  const inset = SEAT_MARKER_INSET;
  const mx = w.x - w.nx * inset;
  const mz = w.z - w.nz * inset;
  const sy = tableSurfaceY(table, mx, mz);
  return (
    <group>
      <mesh position={[mx, sy + 0.012, mz]} rotation={[-Math.PI / 2, 0, 0]} geometry={seatDotGeo}>
        <meshStandardMaterial color={seat.color} roughness={0.8} transparent opacity={0.62} />
      </mesh>
      {seat.isWitch && (
        <mesh position={[mx, sy + 0.014, mz]} rotation={[-Math.PI / 2, 0, 0]} geometry={witchSeatRingGeo}>
          <meshBasicMaterial color="#7d4e8c" />
        </mesh>
      )}
      {showLabel && tex && (
        <sprite
          position={[w.x + w.nx * 1.2, 0.48, w.z + w.nz * 1.2]}
          scale={[2, 0.5, 1]}
          onBeforeRender={hideBehindHud}
        >
          <spriteMaterial map={tex} transparent depthWrite={false} />
        </sprite>
      )}
    </group>
  );
}
