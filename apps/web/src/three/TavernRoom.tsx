import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { TableConfig } from '../lib/types.ts';
import { extent } from '../lib/table.ts';
import { FLOOR_Y } from './TableMesh.tsx';

let cachedWallTex: THREE.CanvasTexture | null = null;
let cachedTimberTex: THREE.CanvasTexture | null = null;

export function disposeTavernTextures(): void {
  cachedWallTex?.dispose();
  cachedWallTex = null;
  cachedTimberTex?.dispose();
  cachedTimberTex = null;
}

function wallTexture(): THREE.CanvasTexture {
  if (cachedWallTex) return cachedWallTex;
  const W = 512;
  const H = 512;
  const plasterH = Math.floor(H * 0.62);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!;

  const plaster = g.createLinearGradient(0, 0, 0, plasterH);
  plaster.addColorStop(0, '#20150e');
  plaster.addColorStop(1, '#312116');
  g.fillStyle = plaster;
  g.fillRect(0, 0, W, plasterH);

  const img = g.getImageData(0, 0, W, plasterH);
  const data = img.data;
  const a = 0.22;
  const invA = 1 - a;
  for (let i = 0; i < 1600; i++) {
    const x0 = (i * 197) % W;
    const y0 = (i * 89) % plasterH;
    const v = 32 + ((i * 53) % 22);
    const sr = (v + 16) * a;
    const sg = (v + 6) * a;
    const sb = v * a;
    for (let dy = 0; dy < 4; dy++) {
      const py = y0 + dy;
      if (py >= plasterH) continue;
      for (let dx = 0; dx < 6; dx++) {
        const px = x0 + dx;
        if (px >= W) continue;
        const off = (py * W + px) * 4;
        data[off] = Math.min(255, Math.round((data[off] ?? 0) * invA + sr));
        data[off + 1] = Math.min(255, Math.round((data[off + 1] ?? 0) * invA + sg));
        data[off + 2] = Math.min(255, Math.round((data[off + 2] ?? 0) * invA + sb));
      }
    }
  }
  g.putImageData(img, 0, 0);

  g.fillStyle = '#1d120b';
  g.fillRect(0, H * 0.62, W, H * 0.38);

  const panels = 6;
  const pw = W / panels;
  for (let p = 0; p < panels; p++) {
    const x0 = p * pw;
    g.fillStyle = '#25170e';
    g.fillRect(x0 + 6, H * 0.65, pw - 12, H * 0.31);
    g.strokeStyle = '#120b06';
    g.lineWidth = 4;
    g.strokeRect(x0 + 6, H * 0.65, pw - 12, H * 0.31);
    g.strokeStyle = 'rgba(176,141,87,0.12)';
    g.lineWidth = 2;
    g.strokeRect(x0 + 10, H * 0.66, pw - 20, H * 0.29);
  }

  g.fillStyle = '#342014';
  g.fillRect(0, H * 0.61, W, 14);
  g.fillStyle = '#120b06';
  g.fillRect(0, H * 0.61 + 14, W, 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  cachedWallTex = tex;
  return tex;
}

function timberTexture(): THREE.CanvasTexture {
  if (cachedTimberTex) return cachedTimberTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#24160d';
  g.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 3) {
    const shade = 24 + Math.round(Math.sin(x * 0.21) * 7 + Math.cos(x * 0.09) * 5);
    g.fillStyle = `rgb(${shade + 12},${shade + 2},${Math.max(6, shade - 6)})`;
    g.fillRect(x, 0, 3, S);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  cachedTimberTex = tex;
  return tex;
}

export function WarmLanternEnvironment({ enabled }: { enabled: boolean }) {
  const { gl, scene } = useThree();

  useEffect(() => {
    if (!enabled) {
      scene.environment = null;
      return;
    }
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#140c07');

    const boxGeo = new THREE.BoxGeometry(20, 14, 20);
    const roomMat = new THREE.MeshBasicMaterial({ color: '#1b110a', side: THREE.BackSide });
    envScene.add(new THREE.Mesh(boxGeo, roomMat));

    const lanternGeo = new THREE.SphereGeometry(2.6, 16, 12);
    const lanternMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.05, 1.05) });
    const lantern = new THREE.Mesh(lanternGeo, lanternMat);
    lantern.position.set(0, 5.4, 0);
    envScene.add(lantern);

    const bounceGeo = new THREE.PlaneGeometry(14, 14);
    const bounceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 0.52, 0.28), side: THREE.DoubleSide });
    const bounce = new THREE.Mesh(bounceGeo, bounceMat);
    bounce.rotation.x = -Math.PI / 2;
    bounce.position.set(0, -5.8, 0);
    envScene.add(bounce);

    const sconceGeo = new THREE.SphereGeometry(1.1, 10, 8);
    const sconceMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.6, 0.78) });
    const s1 = new THREE.Mesh(sconceGeo, sconceMat);
    s1.position.set(-7.5, 1.8, -6.5);
    envScene.add(s1);
    const s2 = new THREE.Mesh(sconceGeo, sconceMat);
    s2.position.set(7.5, 1.8, 6.5);
    envScene.add(s2);

    const rt = pmrem.fromScene(envScene, 0.045);
    scene.environment = rt.texture;

    boxGeo.dispose();
    roomMat.dispose();
    lanternGeo.dispose();
    lanternMat.dispose();
    bounceGeo.dispose();
    bounceMat.dispose();
    sconceGeo.dispose();
    sconceMat.dispose();
    pmrem.dispose();

    return () => {
      if (scene.environment === rt.texture) scene.environment = null;
      rt.dispose();
    };
  }, [enabled, gl, scene]);

  return null;
}

const barrelGeo = new THREE.CylinderGeometry(1.05, 0.95, 2.5, 12);
const hoopGeo = new THREE.TorusGeometry(1.04, 0.045, 6, 16);
const stoolTopGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.14, 10);
const stoolLegGeo = new THREE.CylinderGeometry(0.08, 0.11, 2.35, 6);
const bottleGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.72, 8);
const sconceHousingGeo = new THREE.BoxGeometry(0.45, 0.85, 0.38);
const sconceGlowGeo = new THREE.BoxGeometry(0.28, 0.52, 0.24);
const emberGeo = new THREE.SphereGeometry(0.055, 5, 4);
const EMBER_COUNT = 18;
const EMBER_BURST_MS = 4000;
const emberDummy = new THREE.Object3D();

const BOTTLE_XS = [-4.2, -2.8, -1.2, 0.4, 2.1, 3.8];
const propDummy = new THREE.Object3D();

function HearthEmbers({ active, halfW, halfD }: { active: boolean; halfW: number; halfD: number }) {
  const { invalidate } = useThree();
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const startRef = useRef<number | null>(null);
  const doneRef = useRef(false);
  const reduced = useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  );
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: '#ff9a3c', transparent: true, opacity: 0.78, depthWrite: false }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  const seeds = useMemo(
    () =>
      Array.from({ length: EMBER_COUNT }, (_, i) => {
        const angle = (i / EMBER_COUNT) * Math.PI * 2;
        const spread = 0.62 + ((i * 37) % 10) * 0.032;
        return {
          x: Math.cos(angle) * halfW * spread * 0.55,
          z: Math.sin(angle) * halfD * spread * 0.55,
          phase: (i * 0.19) % 1,
          speed: 0.55 + ((i * 17) % 7) * 0.08,
          drift: 0.35 + ((i * 11) % 5) * 0.12,
        };
      }),
    [halfW, halfD],
  );

  useEffect(() => {
    if (active && !reduced) {
      startRef.current = performance.now();
      doneRef.current = false;
      invalidate();
    } else {
      startRef.current = null;
      doneRef.current = true;
    }
  }, [active, reduced, invalidate]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh || !active || reduced || doneRef.current || startRef.current === null) return;
    const elapsed = performance.now() - startRef.current;
    const progress = Math.min(1, elapsed / EMBER_BURST_MS);
    const fade = progress > 0.7 ? (1 - progress) / 0.3 : Math.min(1, progress / 0.15);
    for (let i = 0; i < EMBER_COUNT; i++) {
      const s = seeds[i]!;
      const life = ((elapsed / 1000) * s.speed + s.phase) % 1;
      const y = FLOOR_Y + 2 + life * 12;
      const sway = Math.sin(elapsed * 0.002 + i * 1.3) * s.drift;
      const scale = Math.max(0.001, (1 - life * 0.6) * fade);
      emberDummy.position.set(s.x + sway, y, s.z + sway * 0.6);
      emberDummy.scale.setScalar(scale);
      emberDummy.updateMatrix();
      mesh.setMatrixAt(i, emberDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (elapsed < EMBER_BURST_MS) {
      invalidate();
    } else {
      for (let i = 0; i < EMBER_COUNT; i++) {
        emberDummy.scale.setScalar(0);
        emberDummy.updateMatrix();
        mesh.setMatrixAt(i, emberDummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      doneRef.current = true;
    }
  });

  if (!active || reduced) return null;
  return <instancedMesh ref={meshRef} args={[emberGeo, mat, EMBER_COUNT]} frustumCulled={false} />;
}

export function TavernRoom({ table, milestone = 0 }: { table: TableConfig; milestone?: 0 | 50 | 100 | undefined }) {
  const { w, h } = extent(table);
  const halfW = Math.max(22, w / 20 + 14);
  const halfD = Math.max(22, h / 20 + 14);
  const wallH = 26;
  const wallCenterY = FLOOR_Y + wallH / 2;
  const bottlesRef = useRef<THREE.InstancedMesh>(null);
  const hoopsRef = useRef<THREE.InstancedMesh>(null);

  const wallBundleX = useMemo(() => {
    const tex = wallTexture().clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(2, Math.round((halfW * 2) / 10)), 1);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.02 });
    return { mat, tex };
  }, [halfW]);

  const wallBundleZ = useMemo(() => {
    const tex = wallTexture().clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(2, Math.round((halfD * 2) / 10)), 1);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92, metalness: 0.02 });
    return { mat, tex };
  }, [halfD]);

  useEffect(() => () => {
    wallBundleX.mat.dispose();
    wallBundleX.tex.dispose();
  }, [wallBundleX]);

  useEffect(() => () => {
    wallBundleZ.mat.dispose();
    wallBundleZ.tex.dispose();
  }, [wallBundleZ]);

  const timberMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: timberTexture(), roughness: 0.86, metalness: 0.04 }),
    [],
  );
  const ironMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3d352e', roughness: 0.62, metalness: 0.58 }), []);
  const brassMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b08d57', roughness: 0.38, metalness: 0.78 }), []);
  const bottleMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2b3a24', roughness: 0.25, metalness: 0.1 }), []);
  const glowMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#e9a84c',
        emissive: '#d4882a',
        emissiveIntensity: 2.2,
        roughness: 0.3,
      }),
    [],
  );

  useEffect(() => {
    glowMat.emissiveIntensity = milestone === 100 ? 2.8 : milestone === 50 ? 2.5 : 2.2;
  }, [glowMat, milestone]);

  useEffect(
    () => () => {
      timberMat.dispose();
      cachedTimberTex?.dispose();
      cachedTimberTex = null;
      ironMat.dispose();
      brassMat.dispose();
      bottleMat.dispose();
      glowMat.dispose();
    },
    [timberMat, ironMat, brassMat, bottleMat, glowMat],
  );

  const barrelCoords: [number, number][] = useMemo(
    () => [
      [-halfW + 2.6, -halfD + 3.2],
      [-halfW + 4.9, -halfD + 2.4],
      [halfW - 2.6, halfD - 3.2],
    ],
    [halfW, halfD],
  );

  useLayoutEffect(() => {
    const bm = bottlesRef.current;
    if (bm) {
      BOTTLE_XS.forEach((bx, i) => {
        propDummy.position.set(bx, 5.85, -1.55);
        propDummy.rotation.set(0, 0, 0);
        propDummy.scale.set(1, 1, 1);
        propDummy.updateMatrix();
        bm.setMatrixAt(i, propDummy.matrix);
      });
      bm.instanceMatrix.needsUpdate = true;
    }
    const hm = hoopsRef.current;
    if (hm) {
      let idx = 0;
      for (const [bx, bz] of barrelCoords) {
        for (const hy of [0.72, -0.72]) {
          propDummy.position.set(bx, FLOOR_Y + 1.25 + hy, bz);
          propDummy.rotation.set(Math.PI / 2, 0, 0);
          propDummy.scale.set(1, 1, 1);
          propDummy.updateMatrix();
          hm.setMatrixAt(idx++, propDummy.matrix);
        }
      }
      hm.instanceMatrix.needsUpdate = true;
    }
  }, [barrelCoords]);

  const beamOffsetsX = [-halfW * 0.55, 0, halfW * 0.55];
  const beamOffsetsZ = [-halfD * 0.55, 0, halfD * 0.55];

  return (
    <group>
      <mesh position={[0, wallCenterY, -halfD]} material={wallBundleX.mat}>
        <planeGeometry args={[halfW * 2, wallH]} />
      </mesh>
      <mesh position={[0, wallCenterY, halfD]} rotation={[0, Math.PI, 0]} material={wallBundleX.mat}>
        <planeGeometry args={[halfW * 2, wallH]} />
      </mesh>
      <mesh position={[-halfW, wallCenterY, 0]} rotation={[0, Math.PI / 2, 0]} material={wallBundleZ.mat}>
        <planeGeometry args={[halfD * 2, wallH]} />
      </mesh>
      <mesh position={[halfW, wallCenterY, 0]} rotation={[0, -Math.PI / 2, 0]} material={wallBundleZ.mat}>
        <planeGeometry args={[halfD * 2, wallH]} />
      </mesh>

      {beamOffsetsX.map((bx, i) => (
        <group key={`bx-${i}`}>
          <mesh position={[bx, wallCenterY, -halfD + 0.3]} material={timberMat}>
            <boxGeometry args={[0.7, wallH, 0.6]} />
          </mesh>
          <mesh position={[bx, wallCenterY, halfD - 0.3]} material={timberMat}>
            <boxGeometry args={[0.7, wallH, 0.6]} />
          </mesh>
        </group>
      ))}
      {beamOffsetsZ.map((bz, i) => (
        <group key={`bz-${i}`}>
          <mesh position={[-halfW + 0.3, wallCenterY, bz]} material={timberMat}>
            <boxGeometry args={[0.6, wallH, 0.7]} />
          </mesh>
          <mesh position={[halfW - 0.3, wallCenterY, bz]} material={timberMat}>
            <boxGeometry args={[0.6, wallH, 0.7]} />
          </mesh>
        </group>
      ))}

      {[
        [-halfW * 0.45, 4.2, -halfD + 0.28, 0],
        [halfW * 0.45, 4.2, -halfD + 0.28, 0],
        [-halfW + 0.28, 4.2, 0, Math.PI / 2],
        [halfW - 0.28, 4.2, 0, -Math.PI / 2],
      ].map(([x, y, z, ry], i) => (
        <group key={`sc-${i}`} position={[x!, y!, z!]} rotation={[0, ry!, 0]}>
          <mesh geometry={sconceHousingGeo} material={brassMat} />
          <mesh position={[0, 0.04, 0.12]} geometry={sconceGlowGeo} material={glowMat} />
        </group>
      ))}

      <group position={[0, FLOOR_Y, -halfD + 2.4]}>
        <mesh position={[0, 1.85, 0]} material={timberMat}>
          <boxGeometry args={[12.5, 3.7, 2.2]} />
        </mesh>
        <mesh position={[0, 3.78, 0.12]} material={timberMat}>
          <boxGeometry args={[13.2, 0.22, 2.6]} />
        </mesh>
        <mesh position={[0, 5.4, -1.6]} material={timberMat}>
          <boxGeometry args={[11.4, 0.18, 0.9]} />
        </mesh>
        <mesh position={[0, 7.1, -1.6]} material={timberMat}>
          <boxGeometry args={[11.4, 0.18, 0.9]} />
        </mesh>
        <instancedMesh ref={bottlesRef} args={[bottleGeo, bottleMat, BOTTLE_XS.length]} />
        {[-3.2, 0, 3.2].map((sx, i) => (
          <group key={`st-${i}`} position={[sx, 0, 2.3]}>
            <mesh position={[0, 2.42, 0]} geometry={stoolTopGeo} material={timberMat} />
            <mesh position={[0, 1.18, 0]} geometry={stoolLegGeo} material={ironMat} />
          </group>
        ))}
      </group>

      {barrelCoords.map(([bx, bz], i) => (
        <mesh key={`bar-${i}`} position={[bx, FLOOR_Y + 1.25, bz]} geometry={barrelGeo} material={timberMat} />
      ))}
      <instancedMesh ref={hoopsRef} args={[hoopGeo, ironMat, barrelCoords.length * 2]} />
      <HearthEmbers active={milestone === 100} halfW={halfW} halfD={halfD} />
    </group>
  );
}
