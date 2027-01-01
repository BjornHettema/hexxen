import type { Action, BadgeId, GameEvent } from '@hexxen/engine';

export type DiceStyle = 'standard' | 'casino' | 'stone';
export type PipStyle = 'pips' | 'numbers';
export type CoasterShape = 'circle' | 'roundedSquare';

export interface TableSpec {
  shape: 'round' | 'rect';
  diameter: number;
  length: number;
  width: number;
  seats: Record<string, number>;
  direction: 'cw' | 'ccw';
  decalId?: string;
}

export interface ProfileSpec {
  name: string;
  color: string;
  diceStyle: DiceStyle;
  pipStyle: PipStyle;
  profileId?: string;
  coasterId?: string;
  coasterShape?: CoasterShape;
  coasterPhoto?: string;
  badges?: BadgeId[];
}

export interface RosterProfile extends ProfileSpec {
  coasterTag?: string;
}

export interface RoomPlayer extends ProfileSpec {
  id: string;
  ownerId: string;
  guest: boolean;
  left: boolean;
  coasterTag?: string;
}

export interface SeatClaim {
  previous: ProfileSpec;
  notified: boolean;
}

export type RoomPhase = 'lobby' | 'playing' | 'ended';

export interface RoomData {
  code: string;
  hostId: string | null;
  phase: RoomPhase;
  players: RoomPlayer[];
  table: TableSpec;
  location?: string;
  actions: Action[];
  pendingSeats: string[];
  kicked: string[];
  version: number;
  undos: number;
  createdAt: number;
  updatedAt: number;
  tokens?: Record<string, string>;
  recentActionIds?: string[];
  inviteKey?: string;
  invited?: string[];
  seatClaims?: Record<string, SeatClaim>;
}

export type RoomPrivateKey = 'updatedAt' | 'tokens' | 'recentActionIds' | 'invited' | 'seatClaims';

export interface HostPresence {
  hostOfflineSince: number | null;
  serverNow: number;
}

export interface RoomSnapshot extends Omit<RoomData, RoomPrivateKey>, HostPresence {
  connected: string[];
}

export type DiePose = [number, number, number, number, number, number, number];

export interface ThrowFrame {
  throwId: number;
  at: number;
  dice: [DiePose | null, DiePose | null];
  end?: boolean;
}

export type TableLiveMode = 'hand' | 'rolling' | 'settled';
export type TableLiveCue = 'clack' | 'glassClink' | 'splash';

export interface TableLive {
  mode: TableLiveMode;
  dice?: [DiePose | null, DiePose | null];
  inHand?: [boolean, boolean];
  selected?: [boolean, boolean];
  aiming?: boolean;
  cue?: TableLiveCue;
  splashPos?: [number, number, number];
}

export interface PushSubData {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface ClaimableSeat {
  id: string;
  name: string;
  color: string;
}

export interface RoomInfo {
  exists: boolean;
  phase?: RoomPhase;
  players?: number;
  hostName?: string;
  location?: string;
  takenColors?: string[];
  claimableSeats?: ClaimableSeat[];
  protocol: number;
  buildId?: string;
}

export type ClientMessage =
  | { t: 'hello'; clientId: string; profile: ProfileSpec; protocol?: number; token?: string; claimSeatId?: string; inviteKey?: string }
  | {
      t: 'syncHostRoster';
      clientId: string;
      protocol?: number;
      token?: string;
      host: { id: string; profile: RosterProfile } | null;
      guests: Array<{ id: string; profile: RosterProfile }>;
    }
  | { t: 'addGuest'; profile: ProfileSpec }
  | { t: 'setTable'; table: TableSpec }
  | { t: 'setLocation'; location: string }
  | { t: 'start'; starterId?: string }
  | { t: 'action'; action: Action; actionId?: string }
  | { t: 'skip' }
  | { t: 'undo' }
  | { t: 'removePlayer'; playerId: string }
  | { t: 'unclaimSeat'; playerId: string }
  | { t: 'setCoasterPhoto'; playerId: string; photo: string }
  | { t: 'claimHost' }
  | { t: 'quit' }
  | { t: 'end' }
  | { t: 'dismiss'; key: string }
  | { t: 'poke' }
  | { t: 'throwFrame'; frame: ThrowFrame }
  | { t: 'tableLive'; live: TableLive }
  | { t: 'visibility'; hidden: boolean }
  | { t: 'pushSubscribe'; subscription: PushSubData; lang: 'nl' | 'en' }
  | { t: 'pushUnsubscribe' }
  | { t: 'resync' };

export type RoomErrorCode =
  | 'BAD_MESSAGE'
  | 'NOT_JOINED'
  | 'NOT_HOST'
  | 'NOT_YOUR_TURN'
  | 'COLOR_TAKEN'
  | 'SEAT_TAKEN'
  | 'NAME_REQUIRED'
  | 'ROOM_FULL'
  | 'ROOM_ENDED'
  | 'KICKED'
  | 'WRONG_PHASE'
  | 'NOT_ENOUGH_PLAYERS'
  | 'VERSION_MISMATCH'
  | 'AUTH_FAILED'
  | 'HOST_ACTIVE'
  | 'ENGINE';

export type ServerMessage =
  | { t: 'welcome'; you: string; token?: string; snapshot: RoomSnapshot }
  | { t: 'snapshot'; snapshot: RoomSnapshot; events: GameEvent[] }
  | ({ t: 'presence'; connected: string[] } & HostPresence)
  | { t: 'coasters'; photos: Record<string, string> }
  | { t: 'seatClaimed'; seatId: string; name: string; previousName: string }
  | {
      t: 'delta';
      version: number;
      prevVersion: number;
      undos: number;
      actions: Action[];
      events: GameEvent[];
      connected: string[];
      pendingSeats?: string[];
    }
  | { t: 'dismiss'; key: string }
  | { t: 'poked'; playerId: string; byName: string; sent: boolean; cooldownMs: number }
  | { t: 'throwFrame'; playerId: string; frame: ThrowFrame }
  | { t: 'tableLive'; playerId: string; live: TableLive }
  | { t: 'error'; code: RoomErrorCode; message: string; takenColors?: string[] };

export const ROOM_PROTOCOL_VERSION = 4;
export const MAX_PLAYERS = 12;
export const MAX_ROOM_ACTIONS = 4000;
export const ACTION_LIMIT_MESSAGE = 'Room action limit reached';
export const ROOM_ACTIONS_WARN_AT = 3800;
export const HOST_TAKEOVER_MS = 30_000;
export const SILENT_MS = 32_000;
export const SILENT_HIDDEN_MS = 90_000;
export const INVITE_KEY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const INVITE_KEY_PATTERN = /^[2-9A-HJ-NP-Z]{8}$/;
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_PATTERN = /^[A-HJ-NP-Z]{4}$/;
