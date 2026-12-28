import { useEffect, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { Focus, ScenePhase, WorldSeat } from './types.ts';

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
  focus: MutableRefObject<Focus>;
}) {
  const { camera, invalidate } = useThree();
  const look = useRef(new THREE.Vector3());
  const up = useRef(new THREE.Vector3(0, 1, 0));
  const first = useRef(true);

  useEffect(() => {
    invalidate();
  }, [invalidate, phase, mode, viewer, tableSize]);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const top = mode === 'top';
    const back = 1.8;

    if (top) {
      const h = tableSize * 1.15 + 3;
      posT.set(viewer.nx * 0.01, h, viewer.nz * 0.01);
      lookT.set(0, 0, 0);
      upT.set(-viewer.nx, 0, -viewer.nz);
    } else {
      const reach = Math.min(Math.hypot(viewer.x, viewer.z), 6);
      posT.set(viewer.x + viewer.nx * back, 4.6, viewer.z + viewer.nz * back);
      lookT.set(viewer.x - viewer.nx * reach, 0, viewer.z - viewer.nz * reach);
      upT.set(0, 1, 0);
    }

    const f = focus.current;
    if (f.valid && (phase === 'rolling' || phase === 'settled' || phase === 'watch')) {
      lookT.copy(f.point);
      if (phase === 'settled' || (phase === 'watch' && !f.streaming)) {
        const cam = camera as THREE.PerspectiveCamera;
        const vHalf = THREE.MathUtils.degToRad(cam.fov / 2);
        const hHalf = Math.atan(Math.tan(vHalf) * cam.aspect);
        const half = Math.min(hHalf, vHalf * 0.5);
        const radius = Math.min(f.spread, tableSize) / 2 + 0.45;
        const dist = Math.max(2.4, radius / Math.tan(half));
        toward.set(viewer.x + viewer.nx * back - f.point.x, 0, viewer.z + viewer.nz * back - f.point.z).normalize();
        if (top) {
          posT.copy(f.point).addScaledVector(toward, 0.05);
          posT.y = f.point.y + dist;
        } else {
          posT.copy(f.point).addScaledVector(toward, dist * 0.6);
          posT.y = f.point.y + dist * 0.8;
        }
        lookT.copy(f.point).addScaledVector(toward, dist * 0.14);
      }
    }

    const k = first.current ? 1 : 1 - Math.exp(-dt * (phase === 'rolling' || (phase === 'watch' && f.streaming) ? 4.5 : 3));
    first.current = false;
    camera.position.lerp(posT, k);
    look.current.lerp(lookT, k);
    up.current.lerp(upT, k).normalize();
    camera.up.copy(up.current);
    camera.lookAt(look.current);

    if (
      camera.position.distanceToSquared(posT) > 1e-5 ||
      look.current.distanceToSquared(lookT) > 1e-5 ||
      up.current.distanceToSquared(upT) > 1e-5
    ) {
      state.invalidate();
    }
  });

  return null;
}
