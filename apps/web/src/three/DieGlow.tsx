import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DiceStyle } from '../lib/types.ts';
import { DIE_SIZE, STYLE } from './diceAssets.ts';

const GLOW_COLOR = '#ffd27a';
const TUBE_RADIUS = 0.0075;
const edgeCache = new Map<DiceStyle, THREE.BufferGeometry>();
let haloTexture: THREE.CanvasTexture | null = null;

function edgeGeometry(style: DiceStyle): THREE.BufferGeometry {
  const hit = edgeCache.get(style);
  if (hit) return hit;
  const h = DIE_SIZE / 2;
  const r = STYLE[style].radius;
  const c = h - r + r * Math.SQRT1_2 + 0.003;
  const len = DIE_SIZE - 2 * r + 0.01;
  const parts: THREE.BufferGeometry[] = [];
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      const x = new THREE.CylinderGeometry(TUBE_RADIUS, TUBE_RADIUS, len, 6);
      x.rotateZ(Math.PI / 2);
      x.translate(0, a * c, b * c);
      parts.push(x);
      const y = new THREE.CylinderGeometry(TUBE_RADIUS, TUBE_RADIUS, len, 6);
      y.translate(a * c, 0, b * c);
      parts.push(y);
      const z = new THREE.CylinderGeometry(TUBE_RADIUS, TUBE_RADIUS, len, 6);
      z.rotateX(Math.PI / 2);
      z.translate(a * c, b * c, 0);
      parts.push(z);
    }
  }
  const k = h - r + r / Math.sqrt(3) + 0.003;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const s = new THREE.SphereGeometry(TUBE_RADIUS * 1.25, 8, 6);
        s.translate(sx * k, sy * k, sz * k);
        parts.push(s);
      }
    }
  }
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  edgeCache.set(style, merged);
  return merged;
}

function halo(): THREE.CanvasTexture {
  if (haloTexture) return haloTexture;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,214,130,0.55)');
  grad.addColorStop(0.35, 'rgba(255,190,90,0.28)');
  grad.addColorStop(1, 'rgba(255,170,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  haloTexture = new THREE.CanvasTexture(c);
  haloTexture.colorSpace = THREE.SRGBColorSpace;
  return haloTexture;
}

export function DieGlow({ style, light, visible }: { style: DiceStyle; light: boolean; visible: boolean }) {
  const edgeMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: GLOW_COLOR,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const haloMat = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: halo(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );
  const sprite = useRef<THREE.Sprite>(null);
  const lamp = useRef<THREE.PointLight>(null);

  useFrame((state) => {
    const pulse = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 4);
    edgeMat.opacity = 0.75 + 0.25 * pulse;
    haloMat.opacity = 0.7 + 0.3 * pulse;
    sprite.current?.scale.setScalar(DIE_SIZE * (2.6 + 0.25 * pulse));
    if (lamp.current) lamp.current.intensity = visible ? 2.5 + 1.5 * pulse : 0;
  });

  return (
    <group>
      <mesh geometry={edgeGeometry(style)} material={edgeMat} renderOrder={2} visible={visible} />
      <sprite ref={sprite} material={haloMat} renderOrder={1} visible={visible} />
      {light && <pointLight ref={lamp} color="#ffb347" intensity={0} distance={1.8} decay={2} />}
    </group>
  );
}
