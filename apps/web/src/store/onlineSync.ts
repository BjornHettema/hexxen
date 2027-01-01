import { apply, replay, type Action, type GameEvent, type GameState } from '@hexxen/engine';
import {
  HOST_TAKEOVER_MS,
  ROOM_ACTIONS_WARN_AT,
  coasterTagOf,
  type HostPresence,
  type ProfileSpec,
  type RosterProfile,
  type RoomPlayer,
  type RoomSnapshot,
  type ServerMessage,
} from '@hexxen/room';

export type DeltaMessage = Extract<ServerMessage, { t: 'delta' }>;

export interface OutboxEntry {
  actionId: string;
  action: Action;
  batchLen: number;
}

export interface OnlineSyncState {
  version: number;
  undos: number;
  actions: Action[];
  pending: Action[];
  outbox?: OutboxEntry[];
  state: GameState | null;
  events: GameEvent[];
  seq: number;
  resync: number;
  snapshot: RoomSnapshot | null;
}

export interface SyncPatch {
  version?: number;
  undos?: number;
  actions?: Action[];
  pending?: Action[];
  outbox?: OutboxEntry[];
  state?: GameState | null;
  events?: GameEvent[];
  lastEvents?: GameEvent[];
  seq?: number;
  resync?: number;
  quiet?: boolean;
  dismissed?: string[];
  snapshot?: RoomSnapshot;
}

export type DeltaApplyResult =
  | { kind: 'resync' }
  | { kind: 'patch'; patch: SyncPatch; snapshot: RoomSnapshot | null };

export function sameValue(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function hostClaimableAt(presence: HostPresence, now = Date.now()): number | null {
  if (presence.hostOfflineSince === null) return null;
  return now + HOST_TAKEOVER_MS - (presence.serverNow - presence.hostOfflineSince);
}

export function nearActionLimit(snapshot: RoomSnapshot | null, limitHit: boolean): boolean {
  if (!snapshot || snapshot.phase !== 'playing') return false;
  return limitHit || snapshot.actions.length >= ROOM_ACTIONS_WARN_AT;
}

export function coasterPhotoOf(player: RoomPlayer, photos: Record<string, string>): string | undefined {
  return player.coasterTag && Object.hasOwn(photos, player.id) ? photos[player.id] : undefined;
}

export interface RosterEntry<P = ProfileSpec> {
  id: string;
  profile: P;
}

export function lightRosterEntry(entry: RosterEntry): RosterEntry<RosterProfile> {
  const { coasterPhoto, ...profile } = entry.profile;
  return { id: entry.id, profile: coasterPhoto ? { ...profile, coasterTag: coasterTagOf(coasterPhoto) } : profile };
}

export function rosterPhotos(entries: readonly RosterEntry[]): Record<string, string> {
  return Object.fromEntries(entries.flatMap((e) => (e.profile.coasterPhoto ? [[e.id, e.profile.coasterPhoto]] : [])));
}

export function missingPhotos(
  snapshot: RoomSnapshot,
  clientId: string | null,
  photos: Record<string, string>,
  sent: ReadonlyMap<string, string>,
): Array<{ playerId: string; photo: string; tag: string }> {
  return snapshot.players.flatMap((p) => {
    const photo = !p.left && p.ownerId === clientId && Object.hasOwn(photos, p.id) ? photos[p.id] : undefined;
    if (!photo) return [];
    const tag = coasterTagOf(photo);
    return p.coasterTag === tag || sent.get(p.id) === tag ? [] : [{ playerId: p.id, photo, tag }];
  });
}

export function pruneSentPhotos(
  sent: Map<string, string>,
  photos: Record<string, string>,
): void {
  for (const [id, tag] of sent) {
    if (!Object.hasOwn(photos, id) || coasterTagOf(photos[id]!) !== tag) sent.delete(id);
  }
}

export interface SavedToken {
  code: string;
  token: string;
}

const MAX_SAVED_TOKENS = 5;

export function withSavedToken(saved: unknown, entry: SavedToken): SavedToken[] {
  return [entry, ...savedTokens(saved).filter((x) => x.code !== entry.code)].slice(0, MAX_SAVED_TOKENS);
}

export function savedTokens(raw: unknown): SavedToken[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (x): x is SavedToken => !!x && typeof x === 'object' && typeof x.code === 'string' && typeof x.token === 'string',
  );
}

export function trimOutbox(outbox: OutboxEntry[], confirmedCount: number): OutboxEntry[] {
  let remaining = confirmedCount;
  let i = 0;
  while (i < outbox.length && remaining > 0) {
    const entry = outbox[i]!;
    if (remaining >= entry.batchLen) {
      remaining -= entry.batchLen;
      i += 1;
    } else {
      return [{ ...entry, batchLen: entry.batchLen - remaining }, ...outbox.slice(i + 1)];
    }
  }
  return outbox.slice(i);
}

export function reconnectDelayMs(retries: number, rand = Math.random()): number {
  const cap = Math.min(8000, 400 * 2 ** Math.min(Math.max(1, retries), 5));
  const clamped = Math.min(1, Math.max(0, rand));
  return Math.max(250, Math.floor(clamped * cap));
}

export function fullReplay(actions: Action[]): { state: GameState | null; events: GameEvent[] } {
  if (actions.length === 0) return { state: null, events: [] };
  return replay(actions);
}

export function buildHardSync(snapshot: RoomSnapshot, seq: number, resync: number): SyncPatch {
  const { state, events } = fullReplay(snapshot.actions);
  return {
    version: snapshot.version,
    undos: snapshot.undos,
    actions: snapshot.actions,
    pending: [],
    outbox: [],
    state,
    events,
    lastEvents: [],
    seq: seq + 1,
    resync: resync + 1,
    quiet: false,
    dismissed: [],
  };
}

export function applyDelta(local: OnlineSyncState, msg: DeltaMessage, isCatchUp: boolean): DeltaApplyResult {
  if (msg.undos !== local.undos || msg.prevVersion !== local.version || msg.version !== local.version + 1) {
    return { kind: 'resync' };
  }

  const nextSnapshot: RoomSnapshot | null = local.snapshot
    ? {
        ...local.snapshot,
        version: msg.version,
        undos: msg.undos,
        connected: msg.connected,
        actions: [...local.snapshot.actions, ...msg.actions],
        ...(msg.pendingSeats !== undefined ? { pendingSeats: msg.pendingSeats } : {}),
      }
    : null;

  if (local.pending.length > 0) {
    const matchesPending =
      msg.actions.length <= local.pending.length &&
      msg.actions.every((a, i) => sameValue(local.pending[i], a));
    if (!matchesPending) return { kind: 'resync' };
    const patch: SyncPatch = {
      version: msg.version,
      pending: local.pending.slice(msg.actions.length),
      outbox: trimOutbox(local.outbox ?? [], msg.actions.length),
      ...(nextSnapshot ? { snapshot: nextSnapshot } : {}),
    };
    return { kind: 'patch', patch, snapshot: nextSnapshot };
  }

  if (!local.state) return { kind: 'resync' };

  let nextState = local.state;
  const fresh: GameEvent[] = [];
  try {
    for (const a of msg.actions) {
      const r = apply(nextState, a);
      nextState = r.state;
      fresh.push(...r.events);
    }
  } catch {
    return { kind: 'resync' };
  }

  const patch: SyncPatch = {
    version: msg.version,
    actions: [...local.actions, ...msg.actions],
    state: nextState,
    events: [...local.events, ...fresh],
    lastEvents: fresh,
    seq: local.seq + 1,
    quiet: isCatchUp,
    ...(nextSnapshot ? { snapshot: nextSnapshot } : {}),
  };
  return { kind: 'patch', patch, snapshot: nextSnapshot };
}

export function reconcileSnapshot(local: OnlineSyncState, snapshot: RoomSnapshot, isCatchUp: boolean): SyncPatch {
  const server = snapshot.actions;
  if (local.actions.length === 0 || !local.state) {
    if (server.length > 0 || local.state) return buildHardSync(snapshot, local.seq, local.resync);
    return { version: snapshot.version, undos: snapshot.undos, pending: [], outbox: [] };
  }
  if (snapshot.undos !== local.undos) {
    return buildHardSync(snapshot, local.seq, local.resync);
  }
  let common = 0;
  while (common < local.actions.length && common < server.length && sameValue(local.actions[common], server[common])) {
    common++;
  }
  if (common === local.actions.length) {
    if (server.length === local.actions.length) {
      return { version: snapshot.version, undos: snapshot.undos, pending: [], outbox: [] };
    }
    let nextState = local.state;
    const fresh: GameEvent[] = [];
    try {
      for (const a of server.slice(common)) {
        const r = apply(nextState, a);
        nextState = r.state;
        fresh.push(...r.events);
      }
    } catch {
      return buildHardSync(snapshot, local.seq, local.resync);
    }
    return {
      version: snapshot.version,
      undos: snapshot.undos,
      actions: server,
      pending: [],
      outbox: [],
      state: nextState,
      events: [...local.events, ...fresh],
      lastEvents: fresh,
      seq: local.seq + 1,
      quiet: isCatchUp,
    };
  }
  if (common === server.length) {
    const remaining = local.actions.slice(common);
    const confirmedCount = Math.max(0, local.pending.length - remaining.length);
    return {
      version: snapshot.version,
      undos: snapshot.undos,
      pending: remaining,
      outbox: trimOutbox(local.outbox ?? [], confirmedCount),
    };
  }
  return buildHardSync(snapshot, local.seq, local.resync);
}
