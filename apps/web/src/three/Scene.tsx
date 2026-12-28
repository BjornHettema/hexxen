import { Suspense, useCallback, useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import type { TableLive, ThrowFrame } from '@hexxen/room';
import type { DiceStyle, PipStyle, Quality, TableConfig } from '../lib/types.ts';
import { extent, seatWorld } from '../lib/table.ts';
import { TableMesh } from './TableMesh.tsx';
import { TavernRoom, WarmLanternEnvironment } from './TavernRoom.tsx';
import { BeerGlasses } from './BeerGlasses.tsx';
import { DiceRig } from './DiceRig.tsx';
import { CameraRig } from './CameraRig.tsx';
import type { StreamPlayer } from './throwStream.ts';
import type { Finger, Focus, RollResult, ScenePhase, SeatInfo, ThrowCommand, WatchInfo } from './types.ts';

export interface SceneProps {
  table: TableConfig;
  seats: SeatInfo[];
  viewerId: string;
  camMode: 'seat' | 'top';
  phase: ScenePhase;
  inHand: [boolean, boolean];
  selected: [boolean, boolean];
  diceStyle: DiceStyle;
  pipStyle: PipStyle;
  quality: Exclude<Quality, 'off'>;
  throwCmd: ThrowCommand | null;
  watch?: { seatId: string; values: WatchInfo['values']; key: number; focusId: string; thrown: boolean } | null;
  finger: React.MutableRefObject<Finger>;
  sound: boolean;
  onRolled: (r: RollResult) => void;
  onDieTap: (i: 0 | 1) => void;
  onThrowFrame?: ((frame: ThrowFrame) => void) | undefined;
  throwStream?: MutableRefObject<StreamPlayer | null> | undefined;
  onTableLive?: ((live: TableLive) => void) | undefined;
  watchLive?: MutableRefObject<{ playerId: string; live: TableLive; at: number } | null> | undefined;
  watchSelected?: [boolean, boolean] | undefined;
  paused?: boolean | undefined;
  wakeRef?: MutableRefObject<(() => void) | null> | undefined;
  onContextLost?: (() => void) | undefined;
  onContextRestored?: (() => void) | undefined;
}

function SceneWakeBridge({
  wakeRef,
  props,
}: {
  wakeRef?: MutableRefObject<(() => void) | null> | undefined;
  props: SceneProps;
}) {
  const { invalidate } = useThree();
  useEffect(() => {
    if (!wakeRef) return;
    wakeRef.current = invalidate;
    return () => {
      if (wakeRef.current === invalidate) wakeRef.current = null;
    };
  }, [wakeRef, invalidate]);

  useEffect(() => {
    if (!props.paused) invalidate();
  }, [
    invalidate,
    props.paused,
    props.table,
    props.seats,
    props.viewerId,
    props.camMode,
    props.phase,
    props.inHand[0],
    props.inHand[1],
    props.selected[0],
    props.selected[1],
    props.watchSelected?.[0],
    props.watchSelected?.[1],
    props.diceStyle,
    props.pipStyle,
    props.quality,
    props.throwCmd?.id,
    props.watch?.key,
    props.watch?.focusId,
  ]);

  return null;
}

export default function Scene(props: SceneProps) {
  const { table, seats, viewerId, quality, paused = false, wakeRef, onContextLost, onContextRestored } = props;
  const high = quality === 'high';
  const focus = useRef<Focus>({ point: new THREE.Vector3(), valid: false, spread: 0, streaming: false });
  const splashRef = useRef<((x: number, y: number, z: number) => void) | null>(null);
  const glCleanupRef = useRef<(() => void) | null>(null);
  const lostRef = useRef(onContextLost);
  const restoredRef = useRef(onContextRestored);
  lostRef.current = onContextLost;
  restoredRef.current = onContextRestored;
  useEffect(() => () => {
    glCleanupRef.current?.();
    glCleanupRef.current = null;
  }, []);
  const viewerT = seats.find((s) => s.id === viewerId)?.t ?? 0;
  const viewer = useMemo(() => seatWorld(table, viewerT), [table, viewerT]);
  const watchProp = props.watch;
  const watchT = watchProp ? (seats.find((s) => s.id === watchProp.seatId)?.t ?? 0) : null;
  const watchSeat = useMemo(() => (watchT === null ? null : seatWorld(table, watchT)), [table, watchT]);
  const focusT = watchProp ? (seats.find((s) => s.id === watchProp.focusId)?.t ?? 0) : null;
  const focusSeat = useMemo(() => (focusT === null ? null : seatWorld(table, focusT)), [table, focusT]);
  const watch = useMemo<WatchInfo | null>(
    () =>
      watchProp && watchSeat && focusSeat
        ? {
            playerId: watchProp.focusId,
            seat: watchSeat,
            values: watchProp.values,
            key: watchProp.key,
            focus: focusSeat,
            thrown: watchProp.thrown,
          }
        : null,
    [watchProp, watchSeat, focusSeat],
  );
  const handleSplash = useCallback((x: number, y: number, z: number) => {
    splashRef.current?.(x, y, z);
  }, []);
  const { w, h } = extent(table);
  const tableSize = Math.max(w, h) / 10;
  const shadowHalf = Math.max(8, tableSize * 0.72 + 2.5);

  return (
    <Canvas
      frameloop={paused ? 'never' : 'demand'}
      shadows={high}
      dpr={high ? [1, 2] : 1}
      gl={{ antialias: high, powerPreference: 'high-performance' }}
      camera={{ fov: 50, near: 0.1, far: 250, position: [0, 8, 12] }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        glCleanupRef.current?.();
        const canvas = gl.domElement;
        const onLost = (e: Event) => {
          e.preventDefault();
          lostRef.current?.();
        };
        const onRestored = () => {
          restoredRef.current?.();
        };
        canvas.addEventListener('webglcontextlost', onLost);
        canvas.addEventListener('webglcontextrestored', onRestored);
        glCleanupRef.current = () => {
          canvas.removeEventListener('webglcontextlost', onLost);
          canvas.removeEventListener('webglcontextrestored', onRestored);
        };
      }}
    >
      <SceneWakeBridge wakeRef={wakeRef} props={props} />
      <color attach="background" args={[high ? '#120d0a' : '#0d0906']} />
      <fog attach="fog" args={['#120d0a', high ? 26 : 30, high ? 84 : 90]} />
      <WarmLanternEnvironment enabled={high} />
      <hemisphereLight args={['#ffe2b8', '#1a0f08', high ? 0.45 : 0.6]} />
      <directionalLight
        position={[5, 16, 7]}
        intensity={2}
        color="#fff1dc"
        castShadow={high}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-shadowHalf}
        shadow-camera-right={shadowHalf}
        shadow-camera-top={shadowHalf}
        shadow-camera-bottom={-shadowHalf}
        shadow-camera-near={1}
        shadow-camera-far={60}
        shadow-bias={-0.0002}
        shadow-normalBias={0.012}
      />
      <pointLight position={[0, 6.2, 0]} intensity={high ? 64 : 55} distance={42} decay={1.6} color="#ffb366" />
      {high && <pointLight position={[-6, 4.5, -8]} intensity={18} distance={32} decay={1.8} color="#d4882a" />}
      {high && <TavernRoom table={table} />}
      <Suspense fallback={null}>
        <Physics gravity={[0, -98.1, 0]} timeStep={1 / 90} paused={props.phase === 'settled'}>
          <TableMesh table={table} seats={seats} quality={quality} viewerId={viewerId} />
          <BeerGlasses table={table} seats={seats} quality={quality} splashRef={splashRef} />
          <DiceRig
            phase={props.phase}
            inHand={props.inHand}
            selected={props.selected}
            style={props.diceStyle}
            pips={props.pipStyle}
            quality={quality}
            table={table}
            viewer={viewer}
            throwCmd={props.throwCmd}
            watch={watch}
            finger={props.finger}
            focus={focus}
            sound={props.sound}
            onRolled={props.onRolled}
            onDieTap={props.onDieTap}
            onThrowFrame={props.onThrowFrame}
            throwStream={props.throwStream}
            onTableLive={props.onTableLive}
            watchLive={props.watchLive}
            watchSelected={props.watchSelected}
            seats={seats}
            onSplash={handleSplash}
          />
        </Physics>
      </Suspense>
      <CameraRig phase={props.phase} mode={props.camMode} viewer={viewer} tableSize={tableSize} focus={focus} />
    </Canvas>
  );
}
