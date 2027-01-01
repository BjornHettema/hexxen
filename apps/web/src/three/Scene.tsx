import { Suspense, useCallback, useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import type { TableLive, ThrowFrame } from '@hexxen/room';
import type { DiceStyle, PipStyle, Quality, TableConfig } from '../lib/types.ts';
import { extent, seatWorld } from '../lib/table.ts';
import { TableMesh, disposeTableTextures } from './TableMesh.tsx';
import { TavernRoom, WarmLanternEnvironment, disposeTavernTextures } from './TavernRoom.tsx';
import { BeerGlasses, disposeCoasterTextures } from './BeerGlasses.tsx';
import { disposeDieGlowTexture } from './DieGlow.tsx';
import { disposeDiceAssets } from './diceAssets.ts';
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
  round?: number | undefined;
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
  onPhysicsReady?: (() => void) | undefined;
  onContextLost?: (() => void) | undefined;
  onContextRestored?: (() => void) | undefined;
}

const wrappedRenderers = new WeakSet<THREE.WebGLRenderer>();

function disposeRendererEmptyTextures(gl: THREE.WebGLRenderer): void {
  const raw = gl?.getContext?.();
  if (!raw || raw.isContextLost?.() || !gl.state) return;
  try {
    gl.state.reset();
    const targets: Array<[number, number]> = [
      [raw.TEXTURE_2D, raw.TEXTURE_BINDING_2D],
      [raw.TEXTURE_CUBE_MAP, raw.TEXTURE_BINDING_CUBE_MAP],
    ];
    if ('TEXTURE_2D_ARRAY' in raw && 'TEXTURE_BINDING_2D_ARRAY' in raw) {
      targets.push([raw.TEXTURE_2D_ARRAY, raw.TEXTURE_BINDING_2D_ARRAY]);
    }
    if ('TEXTURE_3D' in raw && 'TEXTURE_BINDING_3D' in raw) {
      targets.push([raw.TEXTURE_3D, raw.TEXTURE_BINDING_3D]);
    }
    for (const [target, binding] of targets) {
      gl.state.bindTexture(target, null as unknown as WebGLTexture);
      const tex = raw.getParameter(binding) as WebGLTexture | null;
      raw.bindTexture(target, null);
      if (tex) raw.deleteTexture(tex);
    }
    gl.state.reset();
  } catch {
    return;
  }
}

function SceneWakeBridge({
  wakeRef,
  props,
  milestone,
}: {
  wakeRef?: MutableRefObject<(() => void) | null> | undefined;
  props: SceneProps;
  milestone: 0 | 50 | 100;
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
    milestone,
  ]);

  return null;
}

function PhysicsReadyWake({ onReady }: { onReady?: (() => void) | undefined }) {
  const { invalidate } = useThree();
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  useEffect(() => {
    invalidate();
    readyRef.current?.();
  }, [invalidate]);
  return null;
}

export default function Scene(props: SceneProps) {
  const { table, seats, viewerId, quality, paused = false, wakeRef, onContextLost, onContextRestored } = props;
  const high = quality === 'high';
  const milestone: 0 | 50 | 100 = (props.round ?? 0) >= 100 ? 100 : (props.round ?? 0) >= 50 ? 50 : 0;
  const focus = useRef<Focus>({ point: new THREE.Vector3(), valid: false, spread: 0, streaming: false });
  const splashRef = useRef<((x: number, y: number, z: number) => void) | null>(null);
  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const glCleanupRef = useRef<(() => void) | null>(null);
  const lostRef = useRef(onContextLost);
  const restoredRef = useRef(onContextRestored);
  lostRef.current = onContextLost;
  restoredRef.current = onContextRestored;
  useEffect(() => () => {
    glCleanupRef.current?.();
    glCleanupRef.current = null;
  }, []);
  useEffect(() => {
    if (!high && dirLightRef.current?.shadow.map) {
      dirLightRef.current.shadow.map.dispose();
      dirLightRef.current.shadow.map = null;
    }
  }, [high]);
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
  const overheadColor = milestone === 100 ? '#ff8f3a' : milestone === 50 ? '#ffa24c' : '#ffb366';
  const overheadIntensity = high
    ? milestone === 100
      ? 82
      : milestone === 50
        ? 74
        : 68
    : milestone > 0
      ? 60
      : 55;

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
        if (!wrappedRenderers.has(gl)) {
          wrappedRenderers.add(gl);
          const origDispose = gl.dispose.bind(gl);
          gl.dispose = () => {
            disposeTableTextures();
            disposeTavernTextures();
            disposeCoasterTextures();
            disposeDieGlowTexture();
            disposeDiceAssets();
            disposeRendererEmptyTextures(gl);
            origDispose();
          };
        }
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
      <SceneWakeBridge wakeRef={wakeRef} props={props} milestone={milestone} />
      <color attach="background" args={[high ? '#120d0a' : '#0d0906']} />
      <fog attach="fog" args={['#120d0a', high ? 26 : 30, high ? 84 : 90]} />
      <WarmLanternEnvironment enabled={high} />
      <hemisphereLight args={['#ffe6c4', high ? '#2c1b10' : '#1a0f08', high ? 0.72 : 0.6]} />
      <directionalLight
        ref={dirLightRef}
        position={[5, 16, 7]}
        intensity={high ? 2.25 : 2}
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
      <pointLight
        position={[0, high ? 6.8 : 6.2, 0]}
        intensity={overheadIntensity}
        distance={42}
        decay={high ? 1.45 : 1.6}
        color={overheadColor}
      />
      {high && <pointLight position={[-6, 4.5, -8]} intensity={26} distance={36} decay={1.6} color="#e09840" />}
      {high && milestone === 100 && <pointLight position={[7, 3.8, 8]} intensity={22} distance={34} decay={1.8} color="#e86f2c" />}
      {high && <TavernRoom table={table} milestone={milestone} />}
      <Suspense fallback={null}>
        <Physics gravity={[0, -98.1, 0]} timeStep={1 / 90} paused={props.phase === 'settled'}>
          <TableMesh table={table} seats={seats} quality={quality} viewerId={viewerId} milestone={milestone} />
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
          <PhysicsReadyWake onReady={props.onPhysicsReady} />
        </Physics>
      </Suspense>
      <CameraRig phase={props.phase} mode={props.camMode} viewer={viewer} tableSize={tableSize} focus={focus} />
    </Canvas>
  );
}
