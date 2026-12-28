import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { DIE_SIZE } from './diceAssets.ts';

let haloTexture: THREE.CanvasTexture | null = null;

function halo(): THREE.CanvasTexture {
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

export function DieGlow({ light, visible }: { light: boolean; visible: boolean }) {
  const { invalidate } = useThree();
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

  useEffect(() => () => haloMat.dispose(), [haloMat]);

  useEffect(() => {
    if (visible) invalidate();
  }, [visible, invalidate]);

  useFrame((state) => {
    if (!visible) return;
    const pulse = 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 4);
    haloMat.opacity = 0.55 + 0.2 * pulse;
    sprite.current?.scale.setScalar(DIE_SIZE * (2.3 + 0.15 * pulse));
    if (lamp.current) lamp.current.intensity = 1.2 + 0.6 * pulse;
    state.invalidate();
  });

  return (
    <group>
      <sprite ref={sprite} material={haloMat} renderOrder={2} visible={visible} />
      {light && visible && <pointLight ref={lamp} color="#ffb347" intensity={1.2} distance={1.8} decay={2} />}
    </group>
  );
}
