import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { DieFace } from '@hexxen/engine';
import type { DiceStyle, PipStyle, Quality } from '../lib/types.ts';
import { PIP_LAYOUT } from '../components/ui.tsx';

export const DIE_SIZE = 0.32;

export const STYLE: Record<DiceStyle, { body: string; pip: string; radius: number }> = {
  standard: { body: '#f4f0e6', pip: '#16110c', radius: 0.045 },
  casino: { body: '#c21530', pip: '#ffffff', radius: 0.012 },
  stone: { body: '#8d877b', pip: '#231e1a', radius: 0.035 },
};

export const FACES: { axis: THREE.Vector3; value: DieFace; pos: [number, number, number]; rot: [number, number, number] }[] = (() => {
  const h = DIE_SIZE / 2 + 0.0025;
  const P = Math.PI;
  return [
    { axis: new THREE.Vector3(0, 1, 0), value: 1, pos: [0, h, 0], rot: [-P / 2, 0, 0] },
    { axis: new THREE.Vector3(0, -1, 0), value: 6, pos: [0, -h, 0], rot: [P / 2, 0, 0] },
    { axis: new THREE.Vector3(1, 0, 0), value: 2, pos: [h, 0, 0], rot: [0, P / 2, 0] },
    { axis: new THREE.Vector3(-1, 0, 0), value: 5, pos: [-h, 0, 0], rot: [0, -P / 2, 0] },
    { axis: new THREE.Vector3(0, 0, 1), value: 3, pos: [0, 0, h], rot: [0, 0, 0] },
    { axis: new THREE.Vector3(0, 0, -1), value: 4, pos: [0, 0, -h], rot: [0, P, 0] },
  ];
})();

const tmp = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const yawQ = new THREE.Quaternion();
const readQ = new THREE.Quaternion();

export function faceUp(value: DieFace, yaw: number, out: THREE.Quaternion): THREE.Quaternion {
  const face = FACES.find((f) => f.value === value) ?? FACES[0]!;
  out.setFromUnitVectors(face.axis, UP);
  return out.premultiply(yawQ.setFromAxisAngle(UP, yaw));
}

export function readTop(q: { x: number; y: number; z: number; w: number }): { value: DieFace; flatness: number } {
  readQ.set(q.x, q.y, q.z, q.w);
  let best = FACES[0]!;
  let bestY = -Infinity;
  for (const f of FACES) {
    const y = tmp.copy(f.axis).applyQuaternion(readQ).y;
    if (y > bestY) {
      bestY = y;
      best = f;
    }
  }
  return { value: best.value, flatness: bestY };
}

const faceCache = new Map<string, THREE.DataTexture>();

export function faceTexture(value: DieFace, style: DiceStyle, pips: PipStyle): THREE.DataTexture {
  const key = `${value}-${style}-${pips}`;
  const hit = faceCache.get(key);
  if (hit) return hit;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.clearRect(0, 0, S, S);
  const color = STYLE[style].pip;
  if (pips === 'pips') {
    for (const [x, y] of PIP_LAYOUT[value]) {
      const cx = x * S;
      const cy = y * S;
      const r = S * 0.085;
      if (style === 'stone') {
        g.fillStyle = 'rgba(255,255,255,0.25)';
        g.beginPath();
        g.arc(cx + 2, cy + 3, r, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = color;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
    }
  } else {
    g.fillStyle = color;
    g.font = `700 ${S * 0.62}px Georgia, 'Times New Roman', serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(value), S / 2, S / 2 + S * 0.03);
    if (value === 6) g.fillRect(S * 0.36, S * 0.8, S * 0.28, S * 0.035);
  }
  const pixels = new Uint8Array(g.getImageData(0, 0, S, S).data.buffer);
  c.width = c.height = 0;
  const tex = new THREE.DataTexture(pixels, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  faceCache.set(key, tex);
  return tex;
}

let stoneTex: THREE.DataTexture | null = null;
function stoneTexture(): THREE.DataTexture {
  if (stoneTex) return stoneTex;
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) {
    const n = 175 + Math.random() * 35 + (Math.random() < 0.02 ? -45 : 0);
    data[i * 4] = n;
    data[i * 4 + 1] = n * 0.97;
    data[i * 4 + 2] = n * 0.9;
    data[i * 4 + 3] = 255;
  }
  stoneTex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  stoneTex.colorSpace = THREE.SRGBColorSpace;
  stoneTex.wrapS = stoneTex.wrapT = THREE.RepeatWrapping;
  stoneTex.generateMipmaps = true;
  stoneTex.minFilter = THREE.LinearMipmapLinearFilter;
  stoneTex.magFilter = THREE.LinearFilter;
  stoneTex.needsUpdate = true;
  return stoneTex;
}

const bodyCache = new Map<string, THREE.Material>();

export function bodyMaterial(style: DiceStyle, quality: Quality): THREE.Material {
  const key = `${style}-${quality}`;
  const hit = bodyCache.get(key);
  if (hit) return hit;
  let m: THREE.Material;
  if (style === 'casino') {
    m =
      quality === 'high'
        ? new THREE.MeshPhysicalMaterial({
            color: STYLE.casino.body,
            roughness: 0.08,
            transparent: true,
            opacity: 0.86,
            clearcoat: 1,
            clearcoatRoughness: 0.05,
          })
        : new THREE.MeshStandardMaterial({ color: '#b5122b', roughness: 0.15, transparent: true, opacity: 0.92 });
  } else if (style === 'stone') {
    const tex = stoneTexture();
    m = new THREE.MeshStandardMaterial({ color: STYLE.stone.body, roughness: 0.95, map: tex, bumpMap: tex, bumpScale: 0.25 });
  } else {
    m = new THREE.MeshStandardMaterial({ color: STYLE.standard.body, roughness: 0.32 });
  }
  bodyCache.set(key, m);
  return m;
}

const decalCache = new Map<string, THREE.MeshStandardMaterial>();

export function decalMaterial(value: DieFace, style: DiceStyle, pips: PipStyle): THREE.MeshStandardMaterial {
  const key = `${value}-${style}-${pips}`;
  const hit = decalCache.get(key);
  if (hit) return hit;
  const m = new THREE.MeshStandardMaterial({
    map: faceTexture(value, style, pips),
    transparent: true,
    roughness: style === 'casino' ? 0.2 : 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    depthWrite: false,
  });
  decalCache.set(key, m);
  return m;
}

export const decalGeometry = new THREE.PlaneGeometry(DIE_SIZE * 0.9, DIE_SIZE * 0.9);

const boxCache = new Map<string, THREE.BufferGeometry>();

export function dieGeometry(style: DiceStyle, quality: Quality): THREE.BufferGeometry {
  const segments = quality === 'high' ? 4 : 2;
  const key = `${style}-${segments}`;
  const hit = boxCache.get(key);
  if (hit) return hit;
  const g = new RoundedBoxGeometry(DIE_SIZE, DIE_SIZE, DIE_SIZE, segments, STYLE[style].radius);
  boxCache.set(key, g);
  return g;
}

export function disposeDiceAssets(): void {
  for (const tex of faceCache.values()) tex.dispose();
  faceCache.clear();
  stoneTex?.dispose();
  stoneTex = null;
  for (const mat of decalCache.values()) mat.dispose();
  decalCache.clear();
  for (const mat of bodyCache.values()) mat.dispose();
  bodyCache.clear();
}
