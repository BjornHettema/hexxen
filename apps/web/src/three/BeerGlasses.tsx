import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import type { Quality, TableConfig } from '../lib/types.ts';
import { glassLayout, type GlassPlacement } from '../lib/table.ts';
import { coasterUrl as resolveCoasterUrl } from '../lib/artCatalog.ts';
import {
  BEER_TOP,
  COASTER_THICKNESS,
  FOAM_TOP,
  GLASS_BASE,
  GLASS_BASE_THICKNESS,
  GLASS_HEIGHT,
  GLASS_LIQUID,
  GLASS_WALL,
  glassRadiusAt,
  glassStaves,
} from './glassShape.ts';
import type { SeatInfo } from './types.ts';

const STAVES = glassStaves();

const MAX_COASTER_CACHE = 24;
let cachedCoasterTex: THREE.CanvasTexture | null = null;
let defaultCoasterMat: THREE.MeshStandardMaterial | null = null;
const coasterLoader = new THREE.TextureLoader();

interface CoasterCacheEntry {
  mat: THREE.MeshStandardMaterial;
  tex: THREE.Texture;
}
const coasterLru = new Map<string, CoasterCacheEntry>();

export function disposeCoasterTextures(): void {
  cachedCoasterTex?.dispose();
  cachedCoasterTex = null;
  defaultCoasterMat?.dispose();
  defaultCoasterMat = null;
  for (const entry of coasterLru.values()) {
    entry.mat.dispose();
    entry.tex.dispose();
  }
  coasterLru.clear();
}

function coasterCacheKey(url: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) {
    hash ^= url.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${url.length}:${(hash >>> 0).toString(36)}`;
}

function touchCoasterEntry(key: string, entry: CoasterCacheEntry): void {
  coasterLru.delete(key);
  coasterLru.set(key, entry);
}

function evictCoasterCache(): void {
  while (coasterLru.size >= MAX_COASTER_CACHE) {
    const oldestKey = coasterLru.keys().next().value;
    if (!oldestKey) break;
    const oldest = coasterLru.get(oldestKey);
    coasterLru.delete(oldestKey);
    oldest?.mat.dispose();
    oldest?.tex.dispose();
  }
}

function proceduralCoasterTexture(): THREE.CanvasTexture {
  if (cachedCoasterTex) return cachedCoasterTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const half = S / 2;

  g.fillStyle = '#291e15';
  g.beginPath();
  g.arc(half, half, half - 2, 0, Math.PI * 2);
  g.fill();

  g.strokeStyle = '#b08d57';
  g.lineWidth = 8;
  g.beginPath();
  g.arc(half, half, half - 14, 0, Math.PI * 2);
  g.stroke();

  g.strokeStyle = 'rgba(176,141,87,0.45)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(half, half, half - 32, 0, Math.PI * 2);
  g.stroke();

  g.fillStyle = '#b08d57';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const x = half + Math.cos(a) * (half - 23);
    const y = half + Math.sin(a) * (half - 23);
    g.beginPath();
    g.arc(x, y, 3, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedCoasterTex = tex;
  return tex;
}

const coasterEdgeMat = new THREE.MeshStandardMaterial({ color: '#bfa57a', roughness: 0.92, metalness: 0.02 });

function coasterMaterialFor(url?: string, onLoad?: () => void): THREE.MeshStandardMaterial {
  if (!url) {
    if (!defaultCoasterMat) {
      defaultCoasterMat = new THREE.MeshStandardMaterial({
        map: proceduralCoasterTexture(),
        roughness: 0.74,
        metalness: 0.08,
      });
    }
    return defaultCoasterMat;
  }
  const key = coasterCacheKey(url);
  const hit = coasterLru.get(key);
  if (hit) {
    touchCoasterEntry(key, hit);
    return hit.mat;
  }
  evictCoasterCache();
  const initialTex = coasterLoader.load(url, (loaded) => {
    const current = coasterLru.get(key);
    const img = loaded.image as HTMLImageElement | undefined;
    if (!current || current.tex !== initialTex) {
      loaded.dispose();
      return;
    }
    if (!img || !img.width || !img.height) return;
    const S = 256;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return;
    g.fillStyle = '#291e15';
    g.fillRect(0, 0, S, S);
    g.drawImage(img, 0, 0, S, S);
    const data = g.getImageData(0, 0, S, S).data;
    const pixels = new Uint8Array(data.buffer);
    c.width = c.height = 0;
    const next = new THREE.DataTexture(pixels, S, S, THREE.RGBAFormat);
    next.colorSpace = THREE.SRGBColorSpace;
    next.flipY = true;
    next.generateMipmaps = true;
    next.minFilter = THREE.LinearMipmapLinearFilter;
    next.magFilter = THREE.LinearFilter;
    next.needsUpdate = true;
    const latest = coasterLru.get(key);
    if (!latest) {
      next.dispose();
      loaded.dispose();
      return;
    }
    latest.mat.map = next;
    latest.mat.needsUpdate = true;
    latest.tex.dispose();
    latest.tex = next;
    onLoad?.();
  });
  initialTex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: initialTex, roughness: 0.74, metalness: 0.08 });
  coasterLru.set(key, { mat, tex: initialTex });
  return mat;
}

function buildRoundedSquareCoasterGeo(size: number, radius: number, thickness: number): THREE.ExtrudeGeometry {
  const h = size / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-h + radius, -h);
  shape.lineTo(h - radius, -h);
  shape.quadraticCurveTo(h, -h, h, -h + radius);
  shape.lineTo(h, h - radius);
  shape.quadraticCurveTo(h, h, h - radius, h);
  shape.lineTo(-h + radius, h);
  shape.quadraticCurveTo(-h, h, -h, h - radius);
  shape.lineTo(-h, -h + radius);
  shape.quadraticCurveTo(-h, -h, -h + radius, -h);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, curveSegments: 6 });
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) + h) / size;
    const v = (pos.getY(i) + h) / size;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -thickness / 2, 0);
  geo.computeVertexNormals();
  return geo;
}

const coasterHighGeo = new THREE.CylinderGeometry(0.56, 0.57, COASTER_THICKNESS, 16);
const coasterSquareHighGeo = buildRoundedSquareCoasterGeo(1.04, 0.17, COASTER_THICKNESS);
const coasterLowGeo = new THREE.CylinderGeometry(0.55, 0.55, COASTER_THICKNESS, 8);
const coasterSquareLowGeo = buildRoundedSquareCoasterGeo(1.02, 0.16, COASTER_THICKNESS);

function withAlpha(geo: THREE.BufferGeometry, alpha: number): THREE.BufferGeometry {
  const count = geo.attributes.position!.count;
  const colors = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) colors.set([1, 1, 1, alpha], i * 4);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  return geo;
}

function buildGlassGeo(segments: number): THREE.BufferGeometry {
  const makeWall = () => {
    const wall = new THREE.CylinderGeometry(glassRadiusAt(GLASS_HEIGHT), glassRadiusAt(0), GLASS_HEIGHT, segments, 1, true);
    return wall.translate(0, GLASS_HEIGHT / 2, 0);
  };
  const farWall = makeWall();
  const index = farWall.index!;
  for (let i = 0; i < index.count; i += 3) {
    const first = index.getX(i);
    index.setX(i, index.getX(i + 2));
    index.setX(i + 2, first);
  }
  const base = new THREE.CylinderGeometry(
    glassRadiusAt(GLASS_BASE_THICKNESS),
    glassRadiusAt(0),
    GLASS_BASE_THICKNESS,
    segments,
    1,
    true,
  );
  base.translate(0, GLASS_BASE_THICKNESS / 2, 0);
  const rim = new THREE.TorusGeometry(glassRadiusAt(GLASS_HEIGHT) - GLASS_WALL / 3, 0.013, 6, segments);
  rim.rotateX(Math.PI / 2);
  rim.translate(0, GLASS_HEIGHT, 0);
  return mergeGeometries([withAlpha(farWall, 0.1), withAlpha(base, 0.34), withAlpha(makeWall(), 0.13), withAlpha(rim, 0.6)]);
}

function buildBeerGeo(segments: number): THREE.BufferGeometry {
  const inset = GLASS_WALL * 0.6;
  const geo = new THREE.CylinderGeometry(
    glassRadiusAt(BEER_TOP) - inset,
    glassRadiusAt(GLASS_BASE_THICKNESS) - inset,
    BEER_TOP - GLASS_BASE_THICKNESS,
    segments,
  );
  geo.translate(0, (BEER_TOP + GLASS_BASE_THICKNESS) / 2, 0);
  return geo;
}

function buildFoamGeo(segments: number): THREE.BufferGeometry {
  const bottom = BEER_TOP - 0.06;
  const outerLow = glassRadiusAt(bottom) - GLASS_WALL * 0.45;
  const outerHigh = glassRadiusAt(FOAM_TOP) - GLASS_WALL * 0.45;
  const profile = [
    [outerLow - 0.02, bottom],
    [outerLow, bottom + 0.01],
    [outerHigh, FOAM_TOP - 0.015],
    [outerHigh - 0.03, FOAM_TOP],
    [outerHigh - 0.09, FOAM_TOP - 0.008],
    [outerHigh - 0.14, FOAM_TOP - 0.035],
    [outerHigh - 0.17, BEER_TOP + 0.004],
  ].map(([x, y]) => new THREE.Vector2(x!, y!));
  const geo = new THREE.LatheGeometry(profile, segments);
  const shade = [0.78, 0.82, 0.88, 0.9, 0.84, 0.74, 0.6];
  const count = geo.attributes.position!.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const s = shade[i % shade.length]!;
    colors.set([s, s * 0.97, s * 0.9], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const HIGH_SEGMENTS = 24;
const LOW_SEGMENTS = 12;
const glassGeos = {
  high: { glass: buildGlassGeo(HIGH_SEGMENTS), beer: buildBeerGeo(HIGH_SEGMENTS), foam: buildFoamGeo(HIGH_SEGMENTS) },
  low: { glass: buildGlassGeo(LOW_SEGMENTS), beer: buildBeerGeo(LOW_SEGMENTS), foam: buildFoamGeo(LOW_SEGMENTS) },
};

const candleBaseGeo = new THREE.CylinderGeometry(0.15, 0.18, 0.04, 12);
const candleWaxGeo = new THREE.CylinderGeometry(0.09, 0.1, 0.34, 10);
const candleFlameGeo = new THREE.ConeGeometry(0.04, 0.12, 8);
const witchRingGeo = new THREE.TorusGeometry(0.59, 0.022, 6, 20);
const dropletGeo = new THREE.SphereGeometry(0.055, 6, 5);
const instanceDummy = new THREE.Object3D();

interface CoasterBatch {
  key: string;
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  items: GlassPlacement[];
}

function CoasterBatchMesh({
  geometry,
  material,
  items,
  receiveShadow,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material | THREE.Material[];
  items: GlassPlacement[];
  receiveShadow: boolean;
}) {
  const { invalidate } = useThree();
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    for (let i = 0; i < items.length; i++) {
      const g = items[i]!;
      instanceDummy.position.set(g.x + g.coasterDx, g.surfaceY + COASTER_THICKNESS / 2, g.z + g.coasterDz);
      instanceDummy.rotation.set(0, g.coasterYaw, 0);
      instanceDummy.scale.set(1, 1, 1);
      instanceDummy.updateMatrix();
      mesh.setMatrixAt(i, instanceDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [items, invalidate]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material as THREE.Material, items.length]}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
}

interface DropletState {
  active: boolean;
  age: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
}

const FOAM_COLOR = '#e7d3ad';
const BEER_COLOR = '#c87218';
const DROPLET_COUNT = 8;
const DROPLET_LIFE = 0.55;

function FoamSplashBurst({
  triggerRef,
}: {
  triggerRef: MutableRefObject<((x: number, y: number, z: number) => void) | null>;
}) {
  const { invalidate } = useThree();
  const meshRefs = useRef<(THREE.Mesh | null)[]>(Array.from({ length: DROPLET_COUNT }, () => null));
  const pool = useRef<DropletState[]>(
    Array.from({ length: DROPLET_COUNT }, () => ({
      active: false,
      age: 0,
      px: 0,
      py: -10,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
    })),
  );
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: FOAM_COLOR, roughness: 0.7 }), []);

  useEffect(() => () => mat.dispose(), [mat]);

  useEffect(() => {
    triggerRef.current = (x: number, y: number, z: number) => {
      for (let i = 0; i < DROPLET_COUNT; i++) {
        const d = pool.current[i]!;
        const a = (i / DROPLET_COUNT) * Math.PI * 2 + (i % 2) * 0.22;
        const speed = 1.15 + (i % 3) * 0.38;
        d.active = true;
        d.age = 0;
        d.px = x + Math.cos(a) * 0.14;
        d.py = y + 0.04;
        d.pz = z + Math.sin(a) * 0.14;
        d.vx = Math.cos(a) * speed;
        d.vy = 2.6 + (i % 3) * 0.55;
        d.vz = Math.sin(a) * speed;
        const m = meshRefs.current[i];
        if (m) {
          m.visible = true;
          m.position.set(d.px, d.py, d.pz);
          m.scale.setScalar(1);
        }
      }
      invalidate();
    };
    return () => {
      triggerRef.current = null;
    };
  }, [triggerRef, invalidate]);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 30);
    let anyActive = false;
    for (let i = 0; i < DROPLET_COUNT; i++) {
      const d = pool.current[i]!;
      if (!d.active) continue;
      d.age += dt;
      const m = meshRefs.current[i];
      if (d.age >= DROPLET_LIFE) {
        d.active = false;
        if (m) m.visible = false;
        continue;
      }
      anyActive = true;
      d.vy -= 14 * dt;
      d.px += d.vx * dt;
      d.py += d.vy * dt;
      d.pz += d.vz * dt;
      if (m) {
        m.position.set(d.px, d.py, d.pz);
        const s = Math.max(0.01, 1 - d.age / DROPLET_LIFE);
        m.scale.setScalar(s);
      }
    }
    if (anyActive) state.invalidate();
  });

  return (
    <group>
      {Array.from({ length: DROPLET_COUNT }, (_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            meshRefs.current[i] = el;
          }}
          geometry={dropletGeo}
          material={mat}
          visible={false}
        />
      ))}
    </group>
  );
}

export function BeerGlasses({
  table,
  seats,
  quality,
  coasterUrl,
  splashRef,
}: {
  table: TableConfig;
  seats: SeatInfo[];
  quality: Exclude<Quality, 'off'>;
  coasterUrl?: string;
  splashRef: MutableRefObject<((x: number, y: number, z: number) => void) | null>;
}) {
  const { invalidate } = useThree();
  const high = quality === 'high';
  const placements = useMemo(() => glassLayout(table, seats), [table, seats]);
  const seatMap = useMemo(() => new Map(seats.map((s) => [s.id, s])), [seats]);
  const witchIds = useMemo(() => new Set(seats.filter((s) => s.isWitch).map((s) => s.id)), [seats]);
  const beerRef = useRef<THREE.InstancedMesh>(null);
  const foamRef = useRef<THREE.InstancedMesh>(null);
  const glassRef = useRef<THREE.InstancedMesh>(null);
  const geos = glassGeos[quality];

  const fallbackCoasterMat = useMemo(
    () => (high ? coasterMaterialFor(coasterUrl, () => invalidate()) : null),
    [high, coasterUrl, invalidate],
  );
  const coasterLowMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#291e15', roughness: 0.9 }), []);
  const glassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f0d2a0',
        vertexColors: true,
        transparent: true,
        roughness: 0.1,
        metalness: 0.12,
        depthWrite: false,
      }),
    [],
  );
  const beerMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: BEER_COLOR,
        emissive: BEER_COLOR,
        emissiveIntensity: 0.24,
        transparent: true,
        opacity: 0.82,
        roughness: 0.2,
        metalness: 0.04,
        depthWrite: false,
      }),
    [],
  );
  const foamMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: FOAM_COLOR, vertexColors: true, roughness: 0.96, side: THREE.DoubleSide }),
    [],
  );
  const brassMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b08d57', roughness: 0.36, metalness: 0.78 }), []);
  const waxMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7d4e8c', roughness: 0.52, metalness: 0.08 }), []);
  const flameMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#e9a84c',
        emissive: '#e9a84c',
        emissiveIntensity: 2.4,
        roughness: 0.2,
      }),
    [],
  );

  useEffect(
    () => () => {
      coasterLowMat.dispose();
      glassMat.dispose();
      beerMat.dispose();
      foamMat.dispose();
      brassMat.dispose();
      waxMat.dispose();
      flameMat.dispose();
    },
    [coasterLowMat, glassMat, beerMat, foamMat, brassMat, waxMat, flameMat],
  );

  useEffect(() => {
    if (!high) disposeCoasterTextures();
  }, [high]);

  const coasterBatches = useMemo<CoasterBatch[]>(() => {
    if (placements.length === 0) return [];
    const groups = new Map<string, CoasterBatch>();
    for (const g of placements) {
      const seat = seatMap.get(g.seatId);
      const isSquare = seat?.coasterShape === 'roundedSquare';
      if (high) {
        const seatCoasterUrl = seat?.coasterPhoto ?? (seat?.coasterId ? resolveCoasterUrl(seat.coasterId) : coasterUrl);
        const seatCoasterMat = seatCoasterUrl
          ? coasterMaterialFor(seatCoasterUrl, () => invalidate())
          : fallbackCoasterMat!;
        const groupKey = `h-${isSquare ? 'sq' : 'rd'}-${seatCoasterMat.uuid}`;
        let batch = groups.get(groupKey);
        if (!batch) {
          batch = {
            key: groupKey,
            geometry: isSquare ? coasterSquareHighGeo : coasterHighGeo,
            material: isSquare ? [seatCoasterMat, coasterEdgeMat] : [coasterEdgeMat, seatCoasterMat, coasterEdgeMat],
            items: [],
          };
          groups.set(groupKey, batch);
        }
        batch.items.push(g);
      } else {
        const groupKey = `l-${isSquare ? 'sq' : 'rd'}`;
        let batch = groups.get(groupKey);
        if (!batch) {
          batch = {
            key: groupKey,
            geometry: isSquare ? coasterSquareLowGeo : coasterLowGeo,
            material: coasterLowMat,
            items: [],
          };
          groups.set(groupKey, batch);
        }
        batch.items.push(g);
      }
    }
    return Array.from(groups.values(), (b) => ({ ...b, key: `${b.key}-${b.items.length}` }));
  }, [placements, seatMap, high, coasterUrl, fallbackCoasterMat, coasterLowMat, invalidate]);

  useLayoutEffect(() => {
    if (placements.length === 0) return;
    for (const mesh of [beerRef.current, foamRef.current, glassRef.current]) {
      if (!mesh) continue;
      for (let i = 0; i < placements.length; i++) {
        const g = placements[i]!;
        instanceDummy.position.set(g.x, g.surfaceY + COASTER_THICKNESS, g.z);
        instanceDummy.rotation.set(0, 0, 0);
        instanceDummy.scale.set(1, 1, 1);
        instanceDummy.updateMatrix();
        mesh.setMatrixAt(i, instanceDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    invalidate();
  }, [placements, high, invalidate]);

  return (
    <group>
      {placements.map((g) => {
        const isWitch = witchIds.has(g.seatId);
        const candleOffsetX = g.nz * 0.62;
        const candleOffsetZ = -g.nx * 0.62;
        return (
          <RigidBody
            key={g.seatId}
            type="fixed"
            colliders={false}
            position={[g.x, g.surfaceY, g.z]}
            userData={{ kind: 'glass', seatId: g.seatId }}
          >
            <CylinderCollider args={[GLASS_BASE.halfHeight, GLASS_BASE.radius]} position={[0, GLASS_BASE.y, 0]} friction={0.4} restitution={0.1} />
            {STAVES.map((stave, i) => (
              <CuboidCollider key={i} args={stave.halfExtents} position={stave.position} quaternion={stave.quaternion} friction={0.25} restitution={0.45} />
            ))}
            <CylinderCollider sensor args={[GLASS_LIQUID.halfHeight, GLASS_LIQUID.radius]} position={[0, GLASS_LIQUID.y, 0]} />
            {isWitch && (
              <group>
                <mesh position={[0, 0.024, 0]} rotation={[Math.PI / 2, 0, 0]} geometry={witchRingGeo} material={brassMat} />
                <group position={[candleOffsetX, 0, candleOffsetZ]}>
                  <mesh position={[0, 0.02, 0]} geometry={candleBaseGeo} material={brassMat} />
                  <mesh position={[0, 0.19, 0]} geometry={candleWaxGeo} material={waxMat} />
                  {high && <mesh position={[0, 0.41, 0]} geometry={candleFlameGeo} material={flameMat} />}
                </group>
              </group>
            )}
          </RigidBody>
        );
      })}
      {coasterBatches.map((batch) => (
        <CoasterBatchMesh
          key={batch.key}
          geometry={batch.geometry}
          material={batch.material}
          items={batch.items}
          receiveShadow={high}
        />
      ))}
      {placements.length > 0 && (
        <>
          <instancedMesh
            key={`beer-${quality}-${placements.length}`}
            ref={beerRef}
            args={[geos.beer, beerMat, placements.length]}
            castShadow={high}
            renderOrder={2}
            frustumCulled={false}
          />
          <instancedMesh
            key={`foam-${quality}-${placements.length}`}
            ref={foamRef}
            args={[geos.foam, foamMat, placements.length]}
            castShadow={high}
            frustumCulled={false}
          />
          <instancedMesh
            key={`glass-${quality}-${placements.length}`}
            ref={glassRef}
            args={[geos.glass, glassMat, placements.length]}
            renderOrder={3}
            frustumCulled={false}
          />
        </>
      )}
      <FoamSplashBurst triggerRef={splashRef} />
    </group>
  );
}
