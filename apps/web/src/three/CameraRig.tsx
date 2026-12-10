import { useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { ScenePhase, WorldSeat } from './types.ts';

const posT = new THREE.Vector3();
const lookT = new THREE.Vector3();
const upT = new THREE.Vector3();
const toward = new THREE.Vector3();

export function CameraRig({
  phase,
  mode,
  viewer,
  tableSize,
  focus,
}: {
  phase: ScenePhase;
  mode: 'seat' | 'top';
  viewer: WorldSeat;

  tableSize: number;
  focus: MutableRefObject<{ point: THREE.Vector3; valid: boolean }>;
}) {
  const { camera } = useThree();
  const look = useRef(new THREE.Vector3());
  const up = useRef(new THREE.Vector3(0, 1, 0));
  const first = useRef(true);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const top = mode === 'top';
    const back = 3 + tableSize * 0.12;

    if (top) {
      const h = tableSize * 1.15 + 3;
      posT.set(viewer.nx * 0.01, h, viewer.nz * 0.01);
      lookT.set(0, 0, 0);
      upT.set(-viewer.nx, 0, -viewer.nz);
    } else {
      posT.set(viewer.x + viewer.nx * back, 5 + tableSize * 0.18, viewer.z + viewer.nz * back);
      lookT.set(viewer.x * 0.2, 0, viewer.z * 0.2);
      upT.set(0, 1, 0);
    }

    const f = focus.current;
    if (f.valid && (phase === 'rolling' || phase === 'settled')) {
      lookT.copy(f.point);
      if (phase === 'settled') {
        if (top) {
          posT.set(f.point.x - viewer.nx * 0.01, f.point.y + 4.2, f.point.z - viewer.nz * 0.01);
          posT.addScaledVector(toward.set(viewer.nx, 0, viewer.nz), 0.4);
        } else {
          toward.set(viewer.x + viewer.nx * back - f.point.x, 0, viewer.z + viewer.nz * back - f.point.z).normalize();
          posT.copy(f.point).addScaledVector(toward, 2.2);
          posT.y = f.point.y + 2.4;
        }
      }
    }

    const k = first.current ? 1 : 1 - Math.exp(-dt * (phase === 'rolling' ? 4.5 : 3));
    first.current = false;
    camera.position.lerp(posT, k);
    look.current.lerp(lookT, k);
    up.current.lerp(upT, k).normalize();
    camera.up.copy(up.current);
    camera.lookAt(look.current);
  });

  return null;
}
