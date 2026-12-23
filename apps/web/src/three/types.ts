import type { Vector3 } from 'three';
import type { DieFace } from '@hexxen/engine';

export type ScenePhase = 'idle' | 'hand' | 'rolling' | 'settled' | 'watch';

export interface ThrowCommand {
  id: number;

  strength: number;

  aimX: number;

  swipe: { vx: number; vy: number } | null;

  targetValues?: [DieFace, DieFace] | undefined;
}

export interface RollResult {
  values: [DieFace, DieFace];
  thrown: [boolean, boolean];
  offTable: boolean;
  cocked: [boolean, boolean] | boolean;
  inGlass?: boolean;
}

export interface SeatInfo {
  id: string;
  name: string;
  color: string;
  t: number;
  isWitch: boolean;
  coasterId?: string | undefined;
  coasterShape?: 'circle' | 'roundedSquare' | undefined;
  coasterPhoto?: string | undefined;
}

export interface Finger {
  active: boolean;
  x: number;
  y: number;
}

export interface WorldSeat {
  x: number;
  z: number;
  nx: number;
  nz: number;
}

export interface Focus {
  point: Vector3;
  valid: boolean;
  spread: number;
  streaming: boolean;
}

export interface WatchInfo {
  playerId: string;
  seat: WorldSeat;
  values: [DieFace, DieFace] | null;
  key: number;
  focus: WorldSeat;
  thrown: boolean;
}
