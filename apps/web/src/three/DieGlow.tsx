import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { DIE_SIZE } from './diceAssets.ts';

let haloTexture: THREE.CanvasTexture | null = null;
let haloUsers = 0;

function acquireHalo(): THREE.CanvasTexture {
  haloUsers += 1;
  if (haloTexture) return haloTexture;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(255,214,140,0.42)');
  grad.addColorStop(0.45, 'rgba(255,190,100,0.16)');
  grad.addColorStop(1, 'rgba(255,170,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  haloTexture = new THREE.CanvasTexture(c);
  haloTexture.colorSpace = THREE.SRGBColorSpace;
  return haloTexture;
}

function releaseHalo(): void {
  haloUsers = Math.max(0, haloUsers - 1);
  if (haloUsers === 0 && haloTexture) {
    haloTexture.dispose();
    haloTexture = null;
  }
}

export function disposeDieGlowTexture(): void {
  haloUsers = 0;
  haloTexture?.dispose();
  haloTexture = null;
}

function DieGlowActive({ light }: { light: boolean }) {
  const { invalidate } = useThree();
  const haloMat = useMemo(
    () =>
      new THREE.SpriteMaterial({
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useEffect(() => {
    haloMat.map = acquireHalo();
    haloMat.needsUpdate = true;
    invalidate();
    return () => {
      haloMat.map = null;
      releaseHalo();
      invalidate();
    };
  }, [haloMat, invalidate]);

  useEffect(() => () => haloMat.dispose(), [haloMat]);

  return (
    <group>
      <sprite scale={DIE_SIZE * 2.42} material={haloMat} renderOrder={2} />
      {light && <pointLight color="#ffb347" intensity={1.6} distance={1.8} decay={2} />}
    </group>
  );
}

export function DieGlow({ light, visible }: { light: boolean; visible: boolean }) {
  const { invalidate } = useThree();

  useEffect(() => {
    invalidate();
  }, [visible, light, invalidate]);

  if (!visible) return null;
  return <DieGlowActive light={light} />;
}
