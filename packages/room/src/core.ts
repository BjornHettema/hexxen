import { BADGE_IDS, EngineError, apply, isBadgeId, nextRoundStarter, replay, type Action, type BadgeId, type DieFace, type GameEvent, type GameState } from '@hexxen/engine';
import {
  MAX_PLAYERS,
  ROOM_PROTOCOL_VERSION,
  type ClientMessage,
  type DiePose,
  type ProfileSpec,
  type RoomData,
  type RoomErrorCode,
  type RoomPlayer,
  type RoomSnapshot,
  type TableLive,
  type TableLiveCue,
  type TableLiveMode,
  type TableSpec,
  type ThrowFrame,
} from './protocol.ts';

export const MAX_ROOM_PLAYERS = 32;
export const MAX_ROOM_ACTIONS = 4000;
const MAX_RECENT_ACTION_IDS = 64;

export interface HandleResult {
  changed: boolean;
  welcome?: boolean;
  token?: string;
  resync?: boolean;
  delta?: { prevVersion: number; actions: Action[]; pendingSeats?: string[] };
  error?: { code: RoomErrorCode; message: string; takenColors?: string[] };
  events?: GameEvent[];
  kick?: string[];
  relay?:
    | { t: 'dismiss'; key: string }
    | { t: 'throwFrame'; playerId: string; frame: ThrowFrame }
    | { t: 'tableLive'; playerId: string; live: TableLive };
}

export interface RoomDeps {
  now: () => number;
  random: (maxExclusive: number) => number;
  newId: () => string;
  newToken: () => string;
}

const DICE_STYLES = new Set(['standard', 'casino', 'stone']);
const PIP_STYLES = new Set(['pips', 'numbers']);
const TURN_ACTIONS = new Set<Action['type']>(['throw', 'invalidThrow', 'cockedThrow', 'stop']);
const UNDOABLE = new Set<Action['type']>(['throw', 'invalidThrow', 'cockedThrow', 'stop', 'skipTurn', 'startRound']);

function generateToken(): string {
  const bytes = new Uint8Array(32);
  const c = (globalThis as { crypto?: { getRandomValues?: (arr: Uint8Array) => Uint8Array } }).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
    return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

const defaultDeps: RoomDeps = {
  now: () => Date.now(),
  random: (n) => Math.floor(Math.random() * n),
  newId: () => Math.random().toString(36).slice(2, 10),
  newToken: generateToken,
};

function fail(code: RoomErrorCode, message: string, takenColors?: string[]): HandleResult {
  return { changed: false, error: takenColors ? { code, message, takenColors } : { code, message } };
}

function ownGet<T>(map: Record<string, T> | undefined, key: string): T | undefined {
  return map && Object.hasOwn(map, key) ? map[key] : undefined;
}

function ownSet<T>(map: Record<string, T>, key: string, value: T): void {
  if (key === '__proto__') {
    Object.defineProperty(map, key, { value, writable: true, enumerable: true, configurable: true });
    return;
  }
  map[key] = value;
}

function ownDelete(map: Record<string, unknown> | undefined, key: string): void {
  if (map && Object.hasOwn(map, key)) delete map[key];
}

function clamp(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return Math.min(max, Math.max(min, n));
}

function isDieInt(v: unknown): v is DieFace {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 6;
}

export function parseTurnAction(raw: unknown): Action | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  if (a.type === 'stop') return { type: 'stop' };
  if (a.type === 'invalidThrow') return { type: 'invalidThrow' };
  if (a.type === 'cockedThrow') {
    if (!Array.isArray(a.cocked) || a.cocked.length !== 2) return null;
    if (typeof a.cocked[0] !== 'boolean' || typeof a.cocked[1] !== 'boolean') return null;
    return { type: 'cockedThrow', cocked: [a.cocked[0], a.cocked[1]] };
  }
  if (a.type === 'throw') {
    if (!Array.isArray(a.dice) || a.dice.length !== 2) return null;
    if (!isDieInt(a.dice[0]) || !isDieInt(a.dice[1])) return null;
    if (a.heldValue !== undefined) {
      if (!isDieInt(a.heldValue)) return null;
      return { type: 'throw', dice: [a.dice[0], a.dice[1]], heldValue: a.heldValue };
    }
    return { type: 'throw', dice: [a.dice[0], a.dice[1]] };
  }
  return null;
}

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const PROMOTE_FALLBACK_COLORS = [
  '#d9a441',
  '#c4473a',
  '#4f8fd6',
  '#5bb37a',
  '#9c6bc2',
  '#e07a3d',
  '#48a9a6',
  '#d66a9a',
  '#9bc53d',
  '#efe3cd',
  '#7c8a96',
  '#e6c84a',
] as const;

export interface PromoteParticipantInput {
  id: string;
  profile: ProfileSpec;
}

export interface PromoteRoomInput {
  code: string;
  hostClientId: string;
  phase: 'lobby' | 'playing';
  host: PromoteParticipantInput;
  guests?: PromoteParticipantInput[];
  table: TableSpec;
  location?: string;
  actions?: Action[];
}

export function parseHistoryAction(raw: unknown): Action | null {
  const turn = parseTurnAction(raw);
  if (turn) return turn;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const a = raw as Record<string, unknown>;
  switch (a.type) {
    case 'addPlayer': {
      if (typeof a.id !== 'string' || !SAFE_ID_RE.test(a.id)) return null;
      if (typeof a.name !== 'string') return null;
      const name = a.name.trim().slice(0, 24);
      if (!name) return null;
      return { type: 'addPlayer', id: a.id, name };
    }
    case 'setSeatOrder': {
      if (!Array.isArray(a.seatOrder) || a.seatOrder.length > MAX_ROOM_PLAYERS) return null;
      const order: string[] = [];
      for (const id of a.seatOrder) {
        if (typeof id !== 'string' || !SAFE_ID_RE.test(id)) return null;
        order.push(id);
      }
      return { type: 'setSeatOrder', seatOrder: order };
    }
    case 'startRound': {
      if (a.starterId !== undefined) {
        if (typeof a.starterId !== 'string' || !SAFE_ID_RE.test(a.starterId)) return null;
        return { type: 'startRound', starterId: a.starterId };
      }
      return { type: 'startRound' };
    }
    case 'skipTurn':
      return { type: 'skipTurn' };
    case 'leave':
    case 'rejoin':
    case 'quit':
      if (typeof a.playerId !== 'string' || !SAFE_ID_RE.test(a.playerId)) return null;
      return { type: a.type, playerId: a.playerId };
    default:
      return null;
  }
}

function sameBadges(a?: BadgeId[], b?: BadgeId[]): boolean {
  const la = a ?? [];
  const lb = b ?? [];
  if (la.length !== lb.length) return false;
  for (let i = 0; i < la.length; i++) {
    if (la[i] !== lb[i]) return false;
  }
  return true;
}

function sameProfile(a: ProfileSpec, b: ProfileSpec): boolean {
  return (
    a.name === b.name &&
    a.color === b.color &&
    a.diceStyle === b.diceStyle &&
    a.pipStyle === b.pipStyle &&
    a.profileId === b.profileId &&
    a.coasterId === b.coasterId &&
    a.coasterShape === b.coasterShape &&
    a.coasterPhoto === b.coasterPhoto &&
    sameBadges(a.badges, b.badges)
  );
}

export function parseProfile(raw: unknown): ProfileSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const name = typeof p.name === 'string' ? p.name.trim().slice(0, 16) : '';
  const color = typeof p.color === 'string' && /^#[0-9a-f]{6}$/i.test(p.color) ? p.color.toLowerCase() : null;
  if (!color || typeof p.diceStyle !== 'string' || !DICE_STYLES.has(p.diceStyle)) return null;
  if (typeof p.pipStyle !== 'string' || !PIP_STYLES.has(p.pipStyle)) return null;
  const rawProfileId = typeof p.profileId === 'string' ? p.profileId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) : '';
  const coasterId = typeof p.coasterId === 'string' && /^[a-z0-9-]{1,32}$/.test(p.coasterId) ? p.coasterId : undefined;
  const coasterShape = p.coasterShape === 'roundedSquare' || p.coasterShape === 'circle' ? p.coasterShape : undefined;
  const coasterPhoto =
    typeof p.coasterPhoto === 'string' &&
    p.coasterPhoto.length <= 38_000 &&
    /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(p.coasterPhoto)
      ? p.coasterPhoto
      : undefined;
  let badges: BadgeId[] | undefined;
  if (Array.isArray(p.badges)) {
    const valid = new Set<BadgeId>();
    for (const item of p.badges) {
      if (isBadgeId(item)) valid.add(item);
    }
    if (valid.size > 0) {
      badges = BADGE_IDS.filter((id) => valid.has(id));
    }
  }
  return {
    name,
    color,
    diceStyle: p.diceStyle as ProfileSpec['diceStyle'],
    pipStyle: p.pipStyle as ProfileSpec['pipStyle'],
    ...(rawProfileId ? { profileId: rawProfileId } : {}),
    ...(coasterId ? { coasterId } : {}),
    ...(coasterShape ? { coasterShape } : {}),
    ...(coasterPhoto ? { coasterPhoto } : {}),
    ...(badges ? { badges } : {}),
  };
}

export function parseTable(raw: unknown): TableSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  if (t.shape !== 'round' && t.shape !== 'rect') return null;
  const seats: Record<string, number> = {};
  if (t.seats && typeof t.seats === 'object') {
    for (const [id, v] of Object.entries(t.seats as Record<string, unknown>)) {
      if (id === '__proto__') continue;
      if (typeof v === 'number' && Number.isFinite(v)) ownSet(seats, id, ((v % 1) + 1) % 1);
    }
  }
  const decalId = typeof t.decalId === 'string' && /^[a-z0-9-]{1,32}$/.test(t.decalId) ? t.decalId : undefined;
  return {
    shape: t.shape,
    diameter: clamp(t.diameter, 60, 220, 100),
    length: clamp(t.length, 80, 360, 160),
    width: clamp(t.width, 60, 160, 90),
    seats,
    direction: t.direction === 'ccw' ? 'ccw' : 'cw',
    ...(decalId ? { decalId } : {}),
  };
}

function parseDiePose(raw: unknown): DiePose | null {
  if (!Array.isArray(raw) || raw.length !== 7) return null;
  for (let i = 0; i < 7; i++) {
    const v = raw[i];
    if (typeof v !== 'number' || !Number.isInteger(v)) return null;
    const limit = i < 3 ? 100000 : 1000;
    if (v < -limit || v > limit) return null;
  }
  return [raw[0]!, raw[1]!, raw[2]!, raw[3]!, raw[4]!, raw[5]!, raw[6]!] as DiePose;
}

export function parseThrowFrame(raw: unknown): ThrowFrame | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const f = raw as Record<string, unknown>;
  if (typeof f.throwId !== 'number' || !Number.isInteger(f.throwId) || f.throwId < 1 || f.throwId > 0x7fffffff) return null;
  if (typeof f.at !== 'number' || !Number.isInteger(f.at) || f.at < 0 || f.at > 10000) return null;
  if (f.end !== undefined && typeof f.end !== 'boolean') return null;
  if (!Array.isArray(f.dice) || f.dice.length !== 2) return null;
  const d0 = f.dice[0] === null ? null : parseDiePose(f.dice[0]);
  if (f.dice[0] !== null && !d0) return null;
  const d1 = f.dice[1] === null ? null : parseDiePose(f.dice[1]);
  if (f.dice[1] !== null && !d1) return null;
  if (f.end !== true && d0 === null && d1 === null) return null;
  return {
    throwId: f.throwId,
    at: f.at,
    dice: [d0, d1],
    ...(typeof f.end === 'boolean' ? { end: f.end } : {}),
  };
}

const TABLE_LIVE_MODES = new Set<string>(['hand', 'rolling', 'settled']);
const TABLE_LIVE_CUES = new Set<string>(['clack', 'glassClink', 'splash']);

export function parseTableLive(raw: unknown): TableLive | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const f = raw as Record<string, unknown>;
  if (typeof f.mode !== 'string' || !TABLE_LIVE_MODES.has(f.mode)) return null;
  const out: TableLive = { mode: f.mode as TableLiveMode };
  if (f.dice !== undefined) {
    if (!Array.isArray(f.dice) || f.dice.length !== 2) return null;
    const d0 = f.dice[0] === null ? null : parseDiePose(f.dice[0]);
    if (f.dice[0] !== null && !d0) return null;
    const d1 = f.dice[1] === null ? null : parseDiePose(f.dice[1]);
    if (f.dice[1] !== null && !d1) return null;
    out.dice = [d0, d1];
  }
  if (f.inHand !== undefined) {
    if (!Array.isArray(f.inHand) || f.inHand.length !== 2 || typeof f.inHand[0] !== 'boolean' || typeof f.inHand[1] !== 'boolean') return null;
    out.inHand = [f.inHand[0], f.inHand[1]];
  }
  if (f.selected !== undefined) {
    if (!Array.isArray(f.selected) || f.selected.length !== 2 || typeof f.selected[0] !== 'boolean' || typeof f.selected[1] !== 'boolean') return null;
    out.selected = [f.selected[0], f.selected[1]];
  }
  if (f.aiming !== undefined) {
    if (typeof f.aiming !== 'boolean') return null;
    out.aiming = f.aiming;
  }
  if (f.cue !== undefined) {
    if (typeof f.cue !== 'string' || !TABLE_LIVE_CUES.has(f.cue)) return null;
    out.cue = f.cue as TableLiveCue;
  }
  if (f.splashPos !== undefined) {
    if (
      !Array.isArray(f.splashPos) ||
      f.splashPos.length !== 3 ||
      f.splashPos.some((v) => typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 100)
    ) {
      return null;
    }
    out.splashPos = [f.splashPos[0]!, f.splashPos[1]!, f.splashPos[2]!];
  }
  return out;
}

export function seatOrderOf(table: TableSpec, ids: string[]): string[] {
  const sorted = [...ids].sort((a, b) => (ownGet(table.seats, a) ?? 2) - (ownGet(table.seats, b) ?? 2));
  return table.direction === 'cw' ? sorted : sorted.reverse();
}

export function freeSeat(seats: Record<string, number>, ids: string[]): number {
  const taken = ids
    .map((id) => ownGet(seats, id))
    .filter((v): v is number => v !== undefined)
    .sort((a, b) => a - b);
  if (taken.length === 0) return 0;
  let bestStart = taken[taken.length - 1]!;
  let bestGap = taken[0]! + 1 - bestStart;
  for (let i = 0; i < taken.length - 1; i++) {
    const gap = taken[i + 1]! - taken[i]!;
    if (gap > bestGap) {
      bestGap = gap;
      bestStart = taken[i]!;
    }
  }
  return (((bestStart + bestGap / 2) % 1) + 1) % 1;
}

export class RoomCore {
  data: RoomData;
  private engine: GameState;
  private readonly deps: RoomDeps;

  constructor(data: RoomData, deps: Partial<RoomDeps> = {}) {
    this.data = data;
    this.data.undos ??= 0;
    this.data.tokens ??= {};
    this.deps = { ...defaultDeps, ...deps };
    this.engine = replay(data.actions).state;
  }

  static create(code: string, now = Date.now(), hostId: string | null = null): RoomData {
    const cleanHost = typeof hostId === 'string' && hostId.length >= 8 && hostId.length <= 64 ? hostId : null;
    return {
      code,
      hostId: cleanHost,
      phase: 'lobby',
      players: [],
      table: { shape: 'round', diameter: 100, length: 160, width: 90, seats: {}, direction: 'cw' },
      actions: [],
      pendingSeats: [],
      kicked: [],
      version: 0,
      undos: 0,
      createdAt: now,
      updatedAt: now,
      tokens: {},
    };
  }

  static promote(
    rawInput: PromoteRoomInput,
    deps: Partial<RoomDeps> = {},
  ): { data: RoomData; hostToken: string } | { error: string } {
    if (!rawInput || typeof rawInput !== 'object') return { error: 'Invalid promote payload' };
    const code = typeof rawInput.code === 'string' ? rawInput.code.trim().toUpperCase() : '';
    const hostClientId = typeof rawInput.hostClientId === 'string' ? rawInput.hostClientId.trim() : '';
    if (!code || hostClientId.length < 8 || hostClientId.length > 64) {
      return { error: 'Invalid host client id' };
    }
    const phase = rawInput.phase;
    if (phase !== 'lobby' && phase !== 'playing') {
      return { error: 'Invalid room phase' };
    }
    if (!rawInput.host || typeof rawInput.host !== 'object') {
      return { error: 'Missing host player' };
    }
    const hostId = typeof rawInput.host.id === 'string' ? rawInput.host.id.trim() : '';
    const hostProfile = parseProfile(rawInput.host.profile);
    if (!SAFE_ID_RE.test(hostId) || !hostProfile || !hostProfile.name) {
      return { error: 'Invalid host profile' };
    }
    const rawGuests = Array.isArray(rawInput.guests) ? rawInput.guests : [];
    if (1 + rawGuests.length > MAX_PLAYERS) {
      return { error: 'Too many players' };
    }
    const table = parseTable(rawInput.table);
    if (!table) {
      return { error: 'Invalid table configuration' };
    }

    const usedIds = new Set<string>([hostId]);
    const usedColors = new Set<string>([hostProfile.color]);
    const pickColor = (preferred: string): string => {
      if (!usedColors.has(preferred)) {
        usedColors.add(preferred);
        return preferred;
      }
      const next = PROMOTE_FALLBACK_COLORS.find((c) => !usedColors.has(c)) ?? preferred;
      usedColors.add(next);
      return next;
    };

    const players: RoomPlayer[] = [
      { ...hostProfile, id: hostId, ownerId: hostClientId, guest: false, left: false },
    ];
    for (const g of rawGuests) {
      if (!g || typeof g !== 'object') return { error: 'Invalid guest entry' };
      const gId = typeof g.id === 'string' ? g.id.trim() : '';
      const gProfile = parseProfile(g.profile);
      if (!SAFE_ID_RE.test(gId) || usedIds.has(gId) || !gProfile || !gProfile.name) {
        return { error: 'Invalid guest profile' };
      }
      usedIds.add(gId);
      const color = pickColor(gProfile.color);
      players.push({ ...gProfile, color, id: gId, ownerId: hostClientId, guest: true, left: false });
    }

    const cleanActions: Action[] = [];
    if (phase === 'lobby') {
      if (Array.isArray(rawInput.actions) && rawInput.actions.length > 0) {
        return { error: 'Lobby rooms cannot include actions' };
      }
    } else {
      if (players.length < 2) return { error: 'At least 2 players are needed' };
      const rawActions = Array.isArray(rawInput.actions) ? rawInput.actions : [];
      if (rawActions.length === 0 || rawActions.length > MAX_ROOM_ACTIONS) {
        return { error: 'Invalid actions list' };
      }
      for (const rawAct of rawActions) {
        const parsed = parseHistoryAction(rawAct);
        if (!parsed) return { error: 'Unsupported action in game history' };
        if (parsed.type === 'addPlayer' && !usedIds.has(parsed.id)) {
          return { error: 'Action references unknown player' };
        }
        cleanActions.push(parsed);
      }
      let replayed: GameState;
      try {
        replayed = replay(cleanActions).state;
      } catch {
        return { error: 'Game history failed replay validation' };
      }
      if (!replayed.round && replayed.completedRounds === 0) {
        return { error: 'Game has not started yet' };
      }
      for (const p of players) {
        p.left = ownGet(replayed.players, p.id)?.status === 'absent';
      }
    }

    const seats: Record<string, number> = {};
    for (const [id, v] of Object.entries(table.seats)) {
      if (usedIds.has(id)) ownSet(seats, id, v);
    }
    const seatedIds: string[] = Object.keys(seats);
    for (const p of players) {
      if (ownGet(seats, p.id) === undefined) {
        ownSet(seats, p.id, freeSeat(seats, seatedIds));
        seatedIds.push(p.id);
      }
    }

    const resolvedDeps = { ...defaultDeps, ...deps };
    const now = resolvedDeps.now();
    const hostToken = resolvedDeps.newToken();
    const location =
      typeof rawInput.location === 'string'
        ? rawInput.location.replace(/\s+/g, ' ').trim().slice(0, 48)
        : '';

    const tokens: Record<string, string> = {};
    ownSet(tokens, hostClientId, hostToken);

    const data: RoomData = {
      code,
      hostId: hostClientId,
      phase,
      players,
      table: { ...table, seats },
      ...(location ? { location } : {}),
      actions: cleanActions,
      pendingSeats: [],
      kicked: [],
      version: 1,
      undos: 0,
      createdAt: now,
      updatedAt: now,
      tokens,
    };
    return { data, hostToken };
  }

  get game(): GameState {
    return this.engine;
  }

  snapshot(connected: string[]): RoomSnapshot {
    const { updatedAt: _u, tokens: _t, recentActionIds: _r, ...rest } = this.data;
    return { ...(JSON.parse(JSON.stringify(rest)) as Omit<RoomData, 'updatedAt' | 'tokens' | 'recentActionIds'>), connected };
  }

  handle(clientId: string | null, raw: unknown): HandleResult {
    if (!raw || typeof raw !== 'object' || typeof (raw as { t?: unknown }).t !== 'string') {
      return fail('BAD_MESSAGE', 'Message must be an object with a type');
    }
    const msg = raw as ClientMessage;
    if (msg.t === 'hello') {
      if (typeof msg.protocol === 'number' && msg.protocol !== ROOM_PROTOCOL_VERSION) {
        return fail('VERSION_MISMATCH', 'App version mismatch');
      }
      return this.hello(msg.clientId, msg.profile, msg.token, msg.claimSeatId);
    }
    if (msg.t === 'syncHostRoster') {
      if (typeof msg.protocol === 'number' && msg.protocol !== ROOM_PROTOCOL_VERSION) {
        return fail('VERSION_MISMATCH', 'App version mismatch');
      }
      return this.syncHostRoster(msg.clientId, msg.host, msg.guests, msg.token);
    }
    if (!clientId) return fail('NOT_JOINED', 'Say hello first');
    const isHost = this.data.hostId === clientId;
    const me = this.memberForClient(clientId);
    if (!me && !isHost) return fail('NOT_JOINED', 'You are not in this room');
    const hostOnly = () => fail('NOT_HOST', 'Only the host can do this');

    switch (msg.t) {
      case 'addGuest':
        return this.addGuest(clientId, msg.profile);
      case 'setTable':
        return isHost ? this.setTable(msg.table) : hostOnly();
      case 'setLocation':
        return isHost ? this.setLocation(msg.location) : hostOnly();
      case 'start':
        return isHost ? this.start(msg.starterId) : hostOnly();
      case 'action':
        return this.action(clientId, isHost, msg.action, msg.actionId);
      case 'skip':
        return isHost ? this.skip() : hostOnly();
      case 'undo':
        return isHost ? this.undo() : hostOnly();
      case 'removePlayer': {
        if (isHost) return this.remove(msg.playerId, true);
        const target = this.activePlayer(msg.playerId);
        return target?.guest && target.ownerId === clientId ? this.remove(msg.playerId, false) : hostOnly();
      }
      case 'quit':
        return isHost ? this.end() : me ? this.remove(me.id, false) : { changed: false };
      case 'end':
        return isHost ? this.end() : hostOnly();
      case 'dismiss':
        return typeof msg.key === 'string' && msg.key.length > 0 && msg.key.length <= 64
          ? { changed: false, relay: { t: 'dismiss', key: msg.key } }
          : fail('BAD_MESSAGE', 'Invalid dismiss key');
      case 'throwFrame':
        return this.throwFrame(clientId, msg.frame);
      case 'tableLive':
        return this.tableLive(clientId, msg.live);
      case 'resync':
        return { changed: false, resync: true };
      default:
        return fail('BAD_MESSAGE', 'Unknown message type');
    }
  }

  private memberForClient(clientId: string): RoomPlayer | undefined {
    return this.data.players.find((p) => !p.left && !p.guest && (p.ownerId === clientId || p.id === clientId));
  }

  private activePlayer(id: string): RoomPlayer | undefined {
    return this.data.players.find((p) => p.id === id && !p.left);
  }

  private takenColors(exceptId?: string): string[] {
    return this.data.players.filter((p) => !p.left && p.id !== exceptId).map((p) => p.color);
  }

  private touch(events: GameEvent[] = []): HandleResult {
    this.data.version += 1;
    this.data.updatedAt = this.deps.now();
    return { changed: true, events };
  }

  private candidatePlayers(): RoomPlayer[] | null {
    if (this.data.players.length < MAX_ROOM_PLAYERS) return this.data.players;
    const pruned = this.data.players.filter((p) => !p.left || !!ownGet(this.engine.players, p.id));
    return pruned.length < MAX_ROOM_PLAYERS ? pruned : null;
  }

  private runEngine(actions: Action[]): GameEvent[] | HandleResult {
    if (this.data.actions.length + actions.length > MAX_ROOM_ACTIONS) {
      return fail('ENGINE', 'Room action limit reached');
    }
    let state = this.engine;
    const events: GameEvent[] = [];
    try {
      for (const a of actions) {
        const r = apply(state, a);
        state = r.state;
        events.push(...r.events);
      }
    } catch (e) {
      if (e instanceof EngineError) return fail('ENGINE', `${e.code}: ${e.message}`);
      throw e;
    }
    this.engine = state;
    this.data.actions.push(...actions);
    return events;
  }

  private seatNewPlayer(id: string): void {
    const ids = this.data.players.filter((p) => !p.left && p.id !== id).map((p) => p.id);
    if (ownGet(this.data.table.seats, id) === undefined) {
      ownSet(this.data.table.seats, id, freeSeat(this.data.table.seats, ids));
    }
  }

  private applyProfile(target: RoomPlayer, profile: ProfileSpec): void {
    if (profile.profileId === undefined) delete target.profileId;
    if (profile.coasterPhoto === undefined) delete target.coasterPhoto;
    if (profile.coasterId === undefined) delete target.coasterId;
    if (profile.coasterShape === undefined) delete target.coasterShape;
    if (profile.badges === undefined) delete target.badges;
    Object.assign(target, profile);
  }

  private hello(clientId: unknown, rawProfile: unknown, rawToken?: unknown, rawClaimSeatId?: unknown): HandleResult {
    if (typeof clientId !== 'string' || clientId.length < 8 || clientId.length > 64) {
      return fail('BAD_MESSAGE', 'Invalid client id');
    }
    const profile = parseProfile(rawProfile);
    if (!profile) return fail('BAD_MESSAGE', 'Invalid profile');
    if (!profile.name) return fail('NAME_REQUIRED', 'Name is required');
    if (this.data.kicked.includes(clientId)) return fail('KICKED', 'You were removed from this room');

    this.data.tokens ??= {};
    const existing = this.data.players.find((p) => !p.guest && (p.ownerId === clientId || p.id === clientId));
    const expectedToken = ownGet(this.data.tokens, clientId);
    if (existing && expectedToken) {
      if (typeof rawToken !== 'string' || rawToken !== expectedToken) {
        return fail('AUTH_FAILED', 'Invalid session token');
      }
    }

    const taken = this.takenColors(existing?.id);
    if (existing && !existing.left) {
      const colorFree = !taken.includes(profile.color);
      const nextProfile: ProfileSpec = { ...profile, color: colorFree ? profile.color : existing.color };
      const existingToken = ownGet(this.data.tokens, clientId);
      const hasToken = !!existingToken;
      const profileChanged = !sameProfile(existing, nextProfile);
      if (!profileChanged && hasToken) {
        return { changed: false, welcome: true, token: existingToken };
      }
      this.applyProfile(existing, nextProfile);
      const token = existingToken ?? this.deps.newToken();
      ownSet(this.data.tokens, clientId, token);
      const result = this.touch();
      return { ...result, welcome: true, token };
    }
    if (this.data.phase === 'ended') return fail('ROOM_ENDED', 'This game has ended');

    if (!existing && typeof rawClaimSeatId === 'string' && rawClaimSeatId.length > 0) {
      const claimTarget = this.data.players.find(
        (p) => p.id === rawClaimSeatId && !p.left && p.guest && p.ownerId === this.data.hostId,
      );
      if (!claimTarget) return fail('SEAT_TAKEN', 'That seat is no longer available');
      const seatTaken = this.takenColors(claimTarget.id);
      const colorFree = !seatTaken.includes(profile.color);
      const nextProfile: ProfileSpec = { ...profile, color: colorFree ? profile.color : claimTarget.color };
      this.applyProfile(claimTarget, nextProfile);
      claimTarget.ownerId = clientId;
      claimTarget.guest = false;
      const token = ownGet(this.data.tokens, clientId) ?? this.deps.newToken();
      ownSet(this.data.tokens, clientId, token);
      return { ...this.touch(), welcome: true, token };
    }

    if (taken.includes(profile.color)) {
      if (this.data.hostId === clientId) {
        const fallback = PROMOTE_FALLBACK_COLORS.find((c) => !taken.includes(c));
        if (fallback) profile.color = fallback;
        else return fail('COLOR_TAKEN', 'That colour is already taken', taken);
      } else {
        return fail('COLOR_TAKEN', 'That colour is already taken', taken);
      }
    }
    if (this.data.players.filter((p) => !p.left).length >= MAX_PLAYERS) return fail('ROOM_FULL', 'The room is full');

    let events: GameEvent[] = [];
    const seatId = existing ? existing.id : clientId;
    if (existing) {
      if (this.data.phase === 'playing' && ownGet(this.engine.players, existing.id)) {
        const r = this.runEngine([{ type: 'rejoin', playerId: existing.id }]);
        if (!Array.isArray(r)) return r;
        events = r;
      }
      this.applyProfile(existing, profile);
      existing.left = false;
    } else {
      const basePlayers = this.candidatePlayers();
      if (!basePlayers) return fail('ROOM_FULL', 'The room is full');
      if (this.data.phase === 'playing') {
        const r = this.runEngine([{ type: 'addPlayer', id: clientId, name: profile.name }]);
        if (!Array.isArray(r)) return r;
        events = r;
      }
      const nextPlayer: RoomPlayer = { ...profile, id: clientId, ownerId: clientId, guest: false, left: false };
      this.data.players = basePlayers === this.data.players ? [...basePlayers, nextPlayer] : [...basePlayers, nextPlayer];
      this.data.hostId ??= clientId;
    }
    const token = ownGet(this.data.tokens, clientId) ?? this.deps.newToken();
    ownSet(this.data.tokens, clientId, token);
    this.seatNewPlayer(seatId);
    if (this.data.phase === 'playing' && !this.data.pendingSeats.includes(seatId)) this.data.pendingSeats.push(seatId);
    return { ...this.touch(events), welcome: true, token };
  }

  private syncHostRoster(rawClientId: unknown, rawHost: unknown, rawGuests: unknown, rawToken?: unknown): HandleResult {
    if (typeof rawClientId !== 'string' || rawClientId.length < 8 || rawClientId.length > 64) {
      return fail('BAD_MESSAGE', 'Invalid client id');
    }
    const clientId = rawClientId;
    if (this.data.phase !== 'lobby') return fail('WRONG_PHASE', 'The game has already started');
    if (this.data.hostId !== null && this.data.hostId !== clientId) {
      return fail('NOT_HOST', 'Only the host can do this');
    }
    this.data.tokens ??= {};
    const expectedToken = ownGet(this.data.tokens, clientId);
    if (expectedToken && (typeof rawToken !== 'string' || rawToken !== expectedToken)) {
      return fail('AUTH_FAILED', 'Invalid session token');
    }

    const remotePlayers = this.data.players.filter((p) => !p.left && p.ownerId !== clientId);
    const remoteIds = new Set(remotePlayers.map((p) => p.id));
    const usedIds = new Set<string>(remoteIds);
    const usedColors = new Set<string>(remotePlayers.map((p) => p.color));
    const pickColor = (preferred: string): string => {
      if (!usedColors.has(preferred)) {
        usedColors.add(preferred);
        return preferred;
      }
      const next = PROMOTE_FALLBACK_COLORS.find((c) => !usedColors.has(c)) ?? preferred;
      usedColors.add(next);
      return next;
    };

    const nextHostOwned: RoomPlayer[] = [];
    if (rawHost !== null && rawHost !== undefined) {
      if (typeof rawHost !== 'object') return fail('BAD_MESSAGE', 'Invalid host entry');
      const hostEntry = rawHost as { id?: unknown; profile?: unknown };
      const hostId = typeof hostEntry.id === 'string' ? hostEntry.id.trim() : '';
      const hostProfile = parseProfile(hostEntry.profile);
      if (!SAFE_ID_RE.test(hostId) || !hostProfile || !hostProfile.name) {
        return fail('BAD_MESSAGE', 'Invalid host profile');
      }
      if (!remoteIds.has(hostId)) {
        usedIds.add(hostId);
        nextHostOwned.push({
          ...hostProfile,
          color: pickColor(hostProfile.color),
          id: hostId,
          ownerId: clientId,
          guest: false,
          left: false,
        });
      }
    }

    const guestsList = Array.isArray(rawGuests) ? rawGuests : [];
    for (const rawGuest of guestsList) {
      if (!rawGuest || typeof rawGuest !== 'object') return fail('BAD_MESSAGE', 'Invalid guest entry');
      const g = rawGuest as { id?: unknown; profile?: unknown };
      const gId = typeof g.id === 'string' ? g.id.trim() : '';
      const gProfile = parseProfile(g.profile);
      if (!SAFE_ID_RE.test(gId) || !gProfile || !gProfile.name) {
        return fail('BAD_MESSAGE', 'Invalid guest profile');
      }
      if (remoteIds.has(gId) || usedIds.has(gId)) continue;
      usedIds.add(gId);
      nextHostOwned.push({
        ...gProfile,
        color: pickColor(gProfile.color),
        id: gId,
        ownerId: clientId,
        guest: true,
        left: false,
      });
    }

    if (remotePlayers.length + nextHostOwned.length > MAX_PLAYERS) {
      return fail('ROOM_FULL', 'The room is full');
    }
    if (nextHostOwned.length > 0 && !nextHostOwned.some((p) => !p.guest)) {
      nextHostOwned[0]!.guest = false;
    }

    const nextPlayers = [...nextHostOwned, ...remotePlayers];
    const keptIds = new Set(nextPlayers.map((p) => p.id));
    const seats: Record<string, number> = {};
    for (const [id, v] of Object.entries(this.data.table.seats)) {
      if (keptIds.has(id)) ownSet(seats, id, v);
    }
    const prevPlayersJson = JSON.stringify(this.data.players);
    const prevSeatsJson = JSON.stringify(this.data.table.seats);
    const existingToken = ownGet(this.data.tokens, clientId);
    const hadToken = !!existingToken;
    const hostChanged = this.data.hostId !== clientId;
    this.data.players = nextPlayers;
    this.data.table = { ...this.data.table, seats };
    for (const p of nextPlayers) this.seatNewPlayer(p.id);
    this.data.hostId = clientId;
    const token = existingToken ?? this.deps.newToken();
    ownSet(this.data.tokens, clientId, token);

    const changed =
      !hadToken ||
      hostChanged ||
      JSON.stringify(this.data.players) !== prevPlayersJson ||
      JSON.stringify(this.data.table.seats) !== prevSeatsJson;

    if (!changed) {
      return { changed: false, welcome: true, token };
    }
    return { ...this.touch(), welcome: true, token };
  }

  private addGuest(ownerId: string, rawProfile: unknown): HandleResult {
    const profile = parseProfile(rawProfile);
    if (!profile) return fail('BAD_MESSAGE', 'Invalid profile');
    if (!profile.name) return fail('NAME_REQUIRED', 'Name is required');
    if (this.data.phase === 'ended') return fail('ROOM_ENDED', 'This game has ended');
    const taken = this.takenColors();
    if (taken.includes(profile.color)) return fail('COLOR_TAKEN', 'That colour is already taken', taken);
    if (this.data.players.filter((p) => !p.left).length >= MAX_PLAYERS) return fail('ROOM_FULL', 'The room is full');
    const basePlayers = this.candidatePlayers();
    if (!basePlayers) return fail('ROOM_FULL', 'The room is full');
    const id = `guest-${this.deps.newId()}`;
    let events: GameEvent[] = [];
    if (this.data.phase === 'playing') {
      const r = this.runEngine([{ type: 'addPlayer', id, name: profile.name }]);
      if (!Array.isArray(r)) return r;
      events = r;
    }
    const nextGuest: RoomPlayer = { ...profile, id, ownerId, guest: true, left: false };
    this.data.players = [...basePlayers, nextGuest];
    if (this.data.phase === 'playing') this.data.pendingSeats.push(id);
    this.seatNewPlayer(id);
    return this.touch(events);
  }

  private setTable(raw: unknown): HandleResult {
    const table = parseTable(raw);
    if (!table) return fail('BAD_MESSAGE', 'Invalid table');
    const known = new Set(this.data.players.map((p) => p.id));
    const seats: Record<string, number> = {};
    for (const [id, v] of Object.entries(table.seats)) if (known.has(id)) ownSet(seats, id, v);
    for (const [id, v] of Object.entries(this.data.table.seats)) {
      if (ownGet(seats, id) === undefined && known.has(id)) ownSet(seats, id, v);
    }
    this.data.table = { ...table, seats };
    this.data.pendingSeats = [];
    return this.touch();
  }

  private setLocation(raw: unknown): HandleResult {
    if (typeof raw !== 'string') return fail('BAD_MESSAGE', 'Invalid location');
    const clean = raw.replace(/\s+/g, ' ').trim().slice(0, 48);
    if (clean) this.data.location = clean;
    else delete this.data.location;
    return this.touch();
  }

  private start(rawStarterId?: unknown): HandleResult {
    if (this.data.phase !== 'lobby') return fail('WRONG_PHASE', 'The game has already started');
    const active = this.data.players.filter((p) => !p.left);
    if (active.length < 2) return fail('NOT_ENOUGH_PLAYERS', 'At least 2 players are needed');
    const ids = active.map((p) => p.id);
    const order = seatOrderOf(this.data.table, ids);
    const starterId =
      typeof rawStarterId === 'string' && order.includes(rawStarterId)
        ? rawStarterId
        : order[this.deps.random(order.length)]!;
    const actions: Action[] = [
      ...active.map((p): Action => ({ type: 'addPlayer', id: p.id, name: p.name })),
      { type: 'setSeatOrder', seatOrder: order },
      { type: 'startRound', starterId },
    ];
    const r = this.runEngine(actions);
    if (!Array.isArray(r)) return r;
    this.data.phase = 'playing';
    this.data.pendingSeats = [];
    return this.touch(r);
  }

  private recordActionId(dedupKey: string | null): void {
    if (!dedupKey) return;
    const list = (this.data.recentActionIds ??= []);
    list.push(dedupKey);
    if (list.length > MAX_RECENT_ACTION_IDS) {
      list.splice(0, list.length - MAX_RECENT_ACTION_IDS);
    }
  }

  private action(clientId: string, isHost: boolean, rawAction: unknown, rawActionId?: unknown): HandleResult {
    if (this.data.phase !== 'playing') return fail('WRONG_PHASE', 'The game is not running');
    if (rawActionId !== undefined && (typeof rawActionId !== 'string' || !SAFE_ID_RE.test(rawActionId))) {
      return fail('BAD_MESSAGE', 'Invalid action id');
    }
    const dedupKey = typeof rawActionId === 'string' ? `${clientId}:${rawActionId}` : null;
    if (dedupKey && this.data.recentActionIds?.includes(dedupKey)) {
      return { changed: false };
    }
    if (!rawAction || typeof rawAction !== 'object' || typeof (rawAction as { type?: unknown }).type !== 'string') {
      return fail('BAD_MESSAGE', 'Invalid action');
    }
    const actionType = (rawAction as { type: string }).type as Action['type'];

    if (TURN_ACTIONS.has(actionType)) {
      const clean = parseTurnAction(rawAction);
      if (!clean) return fail('BAD_MESSAGE', 'Invalid action');
      const current = this.engine.round?.turn.playerId;
      const owner = current ? this.data.players.find((p) => p.id === current)?.ownerId : undefined;
      if (!current || owner !== clientId) return fail('NOT_YOUR_TURN', 'It is not your turn');
      const prevVersion = this.data.version;
      const r = this.runEngine([clean]);
      if (!Array.isArray(r)) return r;
      this.recordActionId(dedupKey);
      return { ...this.touch(r), delta: { prevVersion, actions: [clean] } };
    }

    if (actionType === 'startRound') {
      if (this.engine.round) return fail('WRONG_PHASE', 'A round is already running');
      const desired = seatOrderOf(this.data.table, this.engine.seatOrder);
      const starter = nextRoundStarter(this.engine, desired);
      const starterOwner = starter ? this.data.players.find((p) => p.id === starter && !p.left)?.ownerId : undefined;
      if (!isHost && starterOwner !== clientId) return fail('NOT_YOUR_TURN', 'The next starter starts the round');
      const actions: Action[] = [];
      if (desired.join('|') !== this.engine.seatOrder.join('|')) actions.push({ type: 'setSeatOrder', seatOrder: desired });
      actions.push({ type: 'startRound' });
      const prevVersion = this.data.version;
      const r = this.runEngine(actions);
      if (!Array.isArray(r)) return r;
      this.recordActionId(dedupKey);
      this.data.pendingSeats = [];
      return { ...this.touch(r), delta: { prevVersion, actions, pendingSeats: [] } };
    }

    return fail('BAD_MESSAGE', `Action ${actionType} is not allowed here`);
  }

  private skip(): HandleResult {
    if (this.data.phase !== 'playing' || !this.engine.round) return fail('WRONG_PHASE', 'No turn to skip');
    const prevVersion = this.data.version;
    const skipAction: Action = { type: 'skipTurn' };
    const r = this.runEngine([skipAction]);
    return Array.isArray(r) ? { ...this.touch(r), delta: { prevVersion, actions: [skipAction] } } : r;
  }

  private throwFrame(clientId: string, rawFrame: unknown): HandleResult {
    const frame = parseThrowFrame(rawFrame);
    if (!frame) return fail('BAD_MESSAGE', 'Invalid throw frame');
    if (this.data.phase !== 'playing' || !this.engine.round) return { changed: false };
    const current = this.engine.round.turn.playerId;
    const owner = this.data.players.find((p) => p.id === current && !p.left)?.ownerId;
    if (owner !== clientId) return { changed: false };
    return { changed: false, relay: { t: 'throwFrame', playerId: current, frame } };
  }

  private tableLive(clientId: string, rawLive: unknown): HandleResult {
    const live = parseTableLive(rawLive);
    if (!live) return fail('BAD_MESSAGE', 'Invalid table live update');
    if (this.data.phase !== 'playing' || !this.engine.round) return { changed: false };
    const current = this.engine.round.turn.playerId;
    const owner = this.data.players.find((p) => p.id === current && !p.left)?.ownerId;
    if (owner !== clientId) return { changed: false };
    return { changed: false, relay: { t: 'tableLive', playerId: current, live } };
  }

  private undo(): HandleResult {
    if (this.data.phase !== 'playing') return fail('WRONG_PHASE', 'The game is not running');
    const actions = this.data.actions;
    const last = actions[actions.length - 1];
    const firstStart = actions.findIndex((a) => a.type === 'startRound');
    if (!last || !UNDOABLE.has(last.type) || actions.length - 1 <= firstStart) {
      return fail('WRONG_PHASE', 'Nothing to undo');
    }
    let cut = actions.length - 1;
    if (last.type === 'startRound' && actions[cut - 1]?.type === 'setSeatOrder') cut -= 1;
    this.data.actions = actions.slice(0, cut);
    this.data.undos += 1;
    this.engine = replay(this.data.actions).state;
    return this.touch();
  }

  private remove(playerId: string, byHost: boolean): HandleResult {
    const target = this.activePlayer(playerId);
    if (!target) return fail('BAD_MESSAGE', 'Unknown player');
    if (byHost && (target.id === this.data.hostId || (!target.guest && target.ownerId === this.data.hostId))) {
      return fail('BAD_MESSAGE', 'The host cannot remove themselves');
    }
    const guests = target.guest
      ? []
      : this.data.players.filter((p) => p.guest && !p.left && p.ownerId === target.ownerId).map((p) => p.id);
    const ids = [playerId, ...guests];
    let events: GameEvent[] = [];
    if (this.data.phase !== 'lobby') {
      const quitActions: Action[] = ids
        .filter((id) => {
          const player = ownGet(this.engine.players, id);
          return player !== undefined && player.status !== 'absent';
        })
        .map((id) => ({ type: 'quit', playerId: id }));
      if (quitActions.length > 0) {
        const r = this.runEngine(quitActions);
        if (!Array.isArray(r)) return r;
        events = r;
      }
    }
    const idSet = new Set(ids);
    this.data.pendingSeats = this.data.pendingSeats.filter((x) => !idSet.has(x));
    if (this.data.phase === 'lobby') {
      this.data.players = this.data.players.filter((p) => !idSet.has(p.id));
      for (const id of ids) {
        ownDelete(this.data.table.seats, id);
      }
      if (!target.guest) ownDelete(this.data.tokens, target.ownerId);
    } else {
      for (const id of ids) {
        const player = this.activePlayer(id);
        if (player) {
          player.left = true;
          delete player.coasterPhoto;
        }
      }
    }
    const kick = byHost && !target.guest ? [target.ownerId] : [];
    if (kick.length) this.data.kicked.push(target.ownerId);
    return { ...this.touch(events), ...(kick.length ? { kick } : {}) };
  }

  private end(): HandleResult {
    if (this.data.phase === 'ended') return fail('ROOM_ENDED', 'This game has ended');
    this.data.phase = 'ended';
    return this.touch();
  }
}
