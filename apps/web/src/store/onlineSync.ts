import { apply, replay, type Action, type GameEvent, type GameState } from '@hexxen/engine';
import type { RoomSnapshot, ServerMessage } from '@hexxen/room';

export type DeltaMessage = Extract<ServerMessage, { t: 'delta' }>;

export interface OnlineSyncState {
  version: number;
  undos: number;
  actions: Action[];
  pending: Action[];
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
    return { version: snapshot.version, undos: snapshot.undos, pending: [] };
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
      return { version: snapshot.version, undos: snapshot.undos, pending: [] };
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
      state: nextState,
      events: [...local.events, ...fresh],
      lastEvents: fresh,
      seq: local.seq + 1,
      quiet: isCatchUp,
    };
  }
  if (common === server.length) {
    return {
      version: snapshot.version,
      undos: snapshot.undos,
      pending: local.actions.slice(common),
    };
  }
  return buildHardSync(snapshot, local.seq, local.resync);
}
