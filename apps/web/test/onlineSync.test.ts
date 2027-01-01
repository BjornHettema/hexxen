import { describe, expect, it } from 'vitest';
import { replay, type Action } from '@hexxen/engine';
import { coasterTagOf, type RoomSnapshot } from '@hexxen/room';
import {
  applyDelta,
  coasterPhotoOf,
  hostClaimableAt,
  lightRosterEntry,
  missingPhotos,
  nearActionLimit,
  pruneSentPhotos,
  rosterPhotos,
  savedTokens,
  withSavedToken,
  buildHardSync,
  reconcileSnapshot,
  reconnectDelayMs,
  trimOutbox,
  type DeltaMessage,
  type OnlineSyncState,
  type OutboxEntry,
} from '../src/store/onlineSync.ts';

function makeSnapshot(actions: Action[], overrides: Partial<RoomSnapshot> = {}): RoomSnapshot {
  return {
    code: 'ABCD',
    hostId: 'p1',
    phase: actions.length ? 'playing' : 'lobby',
    players: [
      { id: 'p1', ownerId: 'p1', name: 'Anna', color: '#e05a47', diceStyle: 'standard', pipStyle: 'pips', guest: false, left: false },
      { id: 'p2', ownerId: 'p2', name: 'Bas', color: '#4fa3e0', diceStyle: 'standard', pipStyle: 'pips', guest: false, left: false },
    ],
    table: { shape: 'round', diameter: 100, length: 160, width: 90, seats: { p1: 0, p2: 0.5 }, direction: 'cw' },
    actions,
    pendingSeats: [],
    kicked: [],
    version: actions.length,
    undos: 0,
    createdAt: 1000,
    connected: ['p1', 'p2'],
    hostOfflineSince: null,
    serverNow: 0,
    ...overrides,
  };
}

function makeLocal(actions: Action[], overrides: Partial<OnlineSyncState> = {}): OnlineSyncState {
  const { state, events } = actions.length ? replay(actions) : { state: null, events: [] };
  return {
    version: actions.length,
    undos: 0,
    actions,
    pending: [],
    outbox: [],
    state,
    events,
    seq: 1,
    resync: 1,
    snapshot: makeSnapshot(actions),
    ...overrides,
  };
}

const baseActions: Action[] = [
  { type: 'addPlayer', id: 'p1', name: 'Anna' },
  { type: 'addPlayer', id: 'p2', name: 'Bas' },
  { type: 'setSeatOrder', seatOrder: ['p1', 'p2'] },
  { type: 'startRound', starterId: 'p1' },
];

describe('onlineSync', () => {
  it('applies sequential delta updates onto watcher state', () => {
    const local = makeLocal(baseActions, { version: 4 });
    const msg: DeltaMessage = {
      t: 'delta',
      version: 5,
      prevVersion: 4,
      undos: 0,
      actions: [{ type: 'throw', dice: [5, 3] }],
      events: [],
      connected: ['p1'],
      pendingSeats: [],
    };
    const res = applyDelta(local, msg, false);
    expect(res.kind).toBe('patch');
    if (res.kind !== 'patch') return;
    expect(res.patch.version).toBe(5);
    expect(res.patch.seq).toBe(2);
    expect(res.patch.quiet).toBe(false);
    expect(res.patch.actions).toHaveLength(5);
    expect(res.patch.state?.round?.turn.lastScore).toBe(53);
    expect(res.patch.lastEvents?.some((e) => e.type === 'thrown')).toBe(true);
    expect(res.snapshot?.version).toBe(5);
    expect(res.snapshot?.connected).toEqual(['p1']);
    expect(res.snapshot?.actions).toHaveLength(5);
  });

  it('confirms optimistic pending actions without re-applying or bumping seq', () => {
    const optimistic: Action = { type: 'throw', dice: [6, 4] };
    const applied = replay([...baseActions, optimistic]);
    const local = makeLocal(baseActions, {
      version: 4,
      actions: [...baseActions, optimistic],
      pending: [optimistic],
      state: applied.state,
      events: applied.events,
      seq: 2,
      snapshot: makeSnapshot(baseActions, { version: 4 }),
    });
    const msg: DeltaMessage = {
      t: 'delta',
      version: 5,
      prevVersion: 4,
      undos: 0,
      actions: [optimistic],
      events: [],
      connected: ['p1', 'p2'],
    };
    const res = applyDelta(local, msg, false);
    expect(res.kind).toBe('patch');
    if (res.kind !== 'patch') return;
    expect(res.patch.version).toBe(5);
    expect(res.patch.pending).toEqual([]);
    expect(res.patch.seq).toBeUndefined();
    expect(res.patch.lastEvents).toBeUndefined();
    expect(res.snapshot?.actions).toHaveLength(5);
  });

  it('confirms multi-action startRound batch in pending', () => {
    const round1: Action[] = [...baseActions, { type: 'throw', dice: [4, 1] }, { type: 'stop' }, { type: 'throw', dice: [5, 2] }, { type: 'stop' }];
    const batch: Action[] = [{ type: 'setSeatOrder', seatOrder: ['p2', 'p1'] }, { type: 'startRound' }];
    const full = replay([...round1, ...batch]);
    const local = makeLocal(round1, {
      version: 8,
      actions: [...round1, ...batch],
      pending: batch,
      state: full.state,
      events: full.events,
      snapshot: makeSnapshot(round1, { version: 8, pendingSeats: ['p1'] }),
    });
    const msg: DeltaMessage = {
      t: 'delta',
      version: 9,
      prevVersion: 8,
      undos: 0,
      actions: batch,
      events: [],
      connected: ['p1', 'p2'],
      pendingSeats: [],
    };
    const res = applyDelta(local, msg, false);
    expect(res.kind).toBe('patch');
    if (res.kind !== 'patch') return;
    expect(res.patch.pending).toEqual([]);
    expect(res.snapshot?.pendingSeats).toEqual([]);
  });

  it('requests resync when concurrent server delta does not match pending', () => {
    const optimistic: Action = { type: 'throw', dice: [4, 2] };
    const applied = replay([...baseActions, optimistic]);
    const local = makeLocal(baseActions, {
      version: 4,
      actions: [...baseActions, optimistic],
      pending: [optimistic],
      state: applied.state,
      events: applied.events,
    });
    const msg: DeltaMessage = {
      t: 'delta',
      version: 5,
      prevVersion: 4,
      undos: 0,
      actions: [{ type: 'skipTurn' }],
      events: [],
      connected: ['p1', 'p2'],
    };
    expect(applyDelta(local, msg, false)).toEqual({ kind: 'resync' });
  });

  it('requests resync on version gap or undo count mismatch', () => {
    const local = makeLocal(baseActions, { version: 4, undos: 0 });
    const gap: DeltaMessage = {
      t: 'delta',
      version: 6,
      prevVersion: 5,
      undos: 0,
      actions: [{ type: 'throw', dice: [3, 1] }],
      events: [],
      connected: ['p1', 'p2'],
    };
    const undoMismatch: DeltaMessage = {
      t: 'delta',
      version: 5,
      prevVersion: 4,
      undos: 1,
      actions: [{ type: 'throw', dice: [3, 1] }],
      events: [],
      connected: ['p1', 'p2'],
    };
    const jump: DeltaMessage = {
      t: 'delta',
      version: 6,
      prevVersion: 4,
      undos: 0,
      actions: [{ type: 'throw', dice: [3, 1] }],
      events: [],
      connected: ['p1', 'p2'],
    };
    expect(applyDelta(local, gap, false)).toEqual({ kind: 'resync' });
    expect(applyDelta(local, undoMismatch, false)).toEqual({ kind: 'resync' });
    expect(applyDelta(local, jump, false)).toEqual({ kind: 'resync' });
  });

  it('requests resync when delta action fails engine validation', () => {
    const local = makeLocal(baseActions, { version: 4 });
    const invalid: DeltaMessage = {
      t: 'delta',
      version: 5,
      prevVersion: 4,
      undos: 0,
      actions: [{ type: 'stop' }],
      events: [],
      connected: ['p1', 'p2'],
    };
    expect(applyDelta(local, invalid, false)).toEqual({ kind: 'resync' });
  });

  it('updates version and undos in lobby snapshot with zero actions', () => {
    const local = makeLocal([], { version: 0, undos: 0, pending: [{ type: 'stop' }] });
    const snap = makeSnapshot([], { version: 3, undos: 0 });
    const patch = reconcileSnapshot(local, snap, true);
    expect(patch).toEqual({ version: 3, undos: 0, pending: [], outbox: [] });
  });

  it('reconciles behind, optimistic, and diverged snapshots cleanly', () => {
    const local = makeLocal(baseActions, { version: 4 });
    const aheadSnap = makeSnapshot([...baseActions, { type: 'throw', dice: [5, 4] }], { version: 5 });
    const catchUpPatch = reconcileSnapshot(local, aheadSnap, true);
    expect(catchUpPatch.version).toBe(5);
    expect(catchUpPatch.pending).toEqual([]);
    expect(catchUpPatch.quiet).toBe(true);
    expect(catchUpPatch.state?.round?.turn.lastScore).toBe(54);

    const optAction: Action = { type: 'throw', dice: [6, 3] };
    const optLocal = makeLocal([...baseActions, optAction], { version: 4, pending: [optAction] });
    const behindSnap = makeSnapshot(baseActions, { version: 4 });
    const optPatch = reconcileSnapshot(optLocal, behindSnap, false);
    expect(optPatch.version).toBe(4);
    expect(optPatch.pending).toEqual([optAction]);
    expect(optPatch.resync).toBeUndefined();

    const divergedSnap = makeSnapshot([...baseActions, { type: 'skipTurn' }], { version: 5, undos: 1 });
    const hardPatch = reconcileSnapshot(optLocal, divergedSnap, false);
    expect(hardPatch.version).toBe(5);
    expect(hardPatch.undos).toBe(1);
    expect(hardPatch.pending).toEqual([]);
    expect(hardPatch.resync).toBe(2);
    expect(hardPatch.dismissed).toEqual([]);

    const built = buildHardSync(divergedSnap, 4, 9);
    expect(built.seq).toBe(5);
    expect(built.resync).toBe(10);
    expect(built.pending).toEqual([]);
    expect(built.outbox).toEqual([]);
  });

  it('requests resync on duplicate or skipped deltas and missing local state', () => {
    const local = makeLocal(baseActions, { version: 4, undos: 0 });
    const duplicate: DeltaMessage = {
      t: 'delta',
      version: 4,
      prevVersion: 3,
      undos: 0,
      actions: [{ type: 'throw', dice: [3, 1] }],
      events: [],
      connected: ['p1', 'p2'],
    };
    const skipped: DeltaMessage = {
      t: 'delta',
      version: 6,
      prevVersion: 5,
      undos: 0,
      actions: [{ type: 'throw', dice: [3, 1] }],
      events: [],
      connected: ['p1', 'p2'],
    };
    const noState = makeLocal([], { version: 0, undos: 0 });
    const firstDelta: DeltaMessage = {
      t: 'delta',
      version: 1,
      prevVersion: 0,
      undos: 0,
      actions: [{ type: 'throw', dice: [3, 1] }],
      events: [],
      connected: ['p1', 'p2'],
    };
    expect(applyDelta(local, duplicate, false)).toEqual({ kind: 'resync' });
    expect(applyDelta(local, skipped, false)).toEqual({ kind: 'resync' });
    expect(applyDelta(noState, firstDelta, false)).toEqual({ kind: 'resync' });
  });

  it('handles partial multi-pending confirmation and snapshot version bump ahead of pending', () => {
    const round1: Action[] = [...baseActions, { type: 'throw', dice: [4, 1] }, { type: 'stop' }, { type: 'throw', dice: [5, 2] }, { type: 'stop' }];
    const batch: Action[] = [{ type: 'setSeatOrder', seatOrder: ['p2', 'p1'] }, { type: 'startRound' }];
    const extraThrow: Action = { type: 'throw', dice: [6, 1] };
    const full = replay([...round1, ...batch, extraThrow]);
    const local = makeLocal(round1, {
      version: 8,
      actions: [...round1, ...batch, extraThrow],
      pending: [...batch, extraThrow],
      state: full.state,
      events: full.events,
      snapshot: makeSnapshot(round1, { version: 8, pendingSeats: ['p1'] }),
    });

    const bumpedSnap = makeSnapshot(round1, { version: 9, connected: ['p1'] });
    const snapPatch = reconcileSnapshot(local, bumpedSnap, false);
    expect(snapPatch).toEqual({ version: 9, undos: 0, pending: [...batch, extraThrow], outbox: [] });

    const afterSnap: OnlineSyncState = { ...local, version: 9, snapshot: bumpedSnap };
    const delta1: DeltaMessage = {
      t: 'delta',
      version: 10,
      prevVersion: 9,
      undos: 0,
      actions: batch,
      events: [],
      connected: ['p1', 'p2'],
      pendingSeats: [],
    };
    const res1 = applyDelta(afterSnap, delta1, false);
    expect(res1.kind).toBe('patch');
    if (res1.kind !== 'patch') return;
    expect(res1.patch.pending).toEqual([extraThrow]);
    expect(res1.snapshot?.pendingSeats).toEqual([]);

    const afterDelta1: OnlineSyncState = {
      ...afterSnap,
      version: 10,
      pending: res1.patch.pending!,
      snapshot: res1.snapshot,
    };
    const delta2: DeltaMessage = {
      t: 'delta',
      version: 11,
      prevVersion: 10,
      undos: 0,
      actions: [extraThrow],
      events: [],
      connected: ['p1', 'p2'],
    };
    const res2 = applyDelta(afterDelta1, delta2, false);
    expect(res2.kind).toBe('patch');
    if (res2.kind !== 'patch') return;
    expect(res2.patch.pending).toEqual([]);
    expect(res2.patch.version).toBe(11);
  });

  it('tracks, trims, replays, and clears outbox entries across delta and snapshot sync', () => {
    const round1: Action[] = [...baseActions, { type: 'throw', dice: [4, 1] }, { type: 'stop' }, { type: 'throw', dice: [5, 2] }, { type: 'stop' }];
    const startBatch: Action[] = [{ type: 'setSeatOrder', seatOrder: ['p2', 'p1'] }, { type: 'startRound' }];
    const extraThrow: Action = { type: 'throw', dice: [6, 1] };
    const outbox: OutboxEntry[] = [
      { actionId: 'id-start', action: { type: 'startRound' }, batchLen: 2 },
      { actionId: 'id-throw', action: extraThrow, batchLen: 1 },
    ];
    expect(trimOutbox(outbox, 1)).toEqual([
      { actionId: 'id-start', action: { type: 'startRound' }, batchLen: 1 },
      { actionId: 'id-throw', action: extraThrow, batchLen: 1 },
    ]);
    expect(trimOutbox(outbox, 2)).toEqual([{ actionId: 'id-throw', action: extraThrow, batchLen: 1 }]);
    expect(trimOutbox(outbox, 3)).toEqual([]);

    const full = replay([...round1, ...startBatch, extraThrow]);
    const local = makeLocal(round1, {
      version: 8,
      actions: [...round1, ...startBatch, extraThrow],
      pending: [...startBatch, extraThrow],
      outbox,
      state: full.state,
      events: full.events,
      snapshot: makeSnapshot(round1, { version: 8 }),
    });

    const behindSnap = makeSnapshot(round1, { version: 8 });
    const retained = reconcileSnapshot(local, behindSnap, true);
    expect(retained.outbox).toEqual(outbox);

    const partialSnap = makeSnapshot([...round1, ...startBatch], { version: 9 });
    const partial = reconcileSnapshot(local, partialSnap, true);
    expect(partial.pending).toEqual([extraThrow]);
    expect(partial.outbox).toEqual([{ actionId: 'id-throw', action: extraThrow, batchLen: 1 }]);

    const deltaStart: DeltaMessage = {
      t: 'delta',
      version: 9,
      prevVersion: 8,
      undos: 0,
      actions: startBatch,
      events: [],
      connected: ['p1', 'p2'],
    };
    const res = applyDelta(local, deltaStart, false);
    expect(res.kind).toBe('patch');
    if (res.kind !== 'patch') return;
    expect(res.patch.outbox).toEqual([{ actionId: 'id-throw', action: extraThrow, batchLen: 1 }]);

    const caughtUpSnap = makeSnapshot([...round1, ...startBatch, extraThrow], { version: 10 });
    expect(reconcileSnapshot(local, caughtUpSnap, true).outbox).toEqual([]);
  });

  it('computes full-jitter reconnect backoff bounded between 250ms and 8000ms', () => {
    expect(reconnectDelayMs(1, 0)).toBe(250);
    expect(reconnectDelayMs(1, 0.5)).toBe(400);
    expect(reconnectDelayMs(1, 1)).toBe(800);
    expect(reconnectDelayMs(2, 1)).toBe(1600);
    expect(reconnectDelayMs(3, 1)).toBe(3200);
    expect(reconnectDelayMs(4, 1)).toBe(6400);
    expect(reconnectDelayMs(5, 1)).toBe(8000);
    expect(reconnectDelayMs(12, 1)).toBe(8000);
    expect(reconnectDelayMs(12, 0)).toBe(250);
    expect(reconnectDelayMs(12, 0.25)).toBe(2000);
  });
});

describe('room notices helpers', () => {
  it('computes the takeover moment on the local clock, also when that clock is wrong', () => {
    expect(hostClaimableAt({ hostOfflineSince: null, serverNow: 5_000 }, 1_000)).toBeNull();
    expect(hostClaimableAt({ hostOfflineSince: 5_000, serverNow: 5_000 }, 900_000)).toBe(930_000);
    expect(hostClaimableAt({ hostOfflineSince: 5_000, serverNow: 30_000 }, 900_000)).toBe(905_000);
    expect(hostClaimableAt({ hostOfflineSince: 5_000, serverNow: 90_000 }, 900_000)).toBeLessThan(900_000);
  });

  it('warns from 3800 actions, or at once when the limit was hit', () => {
    const many = (n: number) => makeSnapshot([], { phase: 'playing', actions: Array.from({ length: n }, () => ({ type: 'stop' }) as Action) });
    expect(nearActionLimit(many(3799), false)).toBe(false);
    expect(nearActionLimit(many(3800), false)).toBe(true);
    expect(nearActionLimit(many(10), true)).toBe(true);
    expect(nearActionLimit(makeSnapshot([], { phase: 'ended' }), true)).toBe(false);
    expect(nearActionLimit(null, true)).toBe(false);
  });

  it('merges coaster photos only for players whose snapshot carries a tag', () => {
    const [anna, bas] = makeSnapshot([]).players;
    const photos = { p1: 'photo-1', p2: 'photo-2' };
    expect(coasterPhotoOf({ ...anna!, coasterTag: 'x-1' }, photos)).toBe('photo-1');
    expect(coasterPhotoOf(bas!, photos)).toBeUndefined();
    expect(coasterPhotoOf({ ...anna!, id: 'toString', coasterTag: 'x-1' }, photos)).toBeUndefined();
  });
});

describe('coaster uploads and room tokens', () => {
  const look = { name: 'Anna', color: '#e05a47', diceStyle: 'standard', pipStyle: 'pips' } as const;

  it('keeps the roster message far below the 64 KB limit with photos on every seat', () => {
    const roster = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, profile: { ...look, coasterPhoto: 'x'.repeat(37_400) } }));
    expect(JSON.stringify(roster.map(lightRosterEntry)).length).toBeLessThan(4_096);
    expect(Object.keys(rosterPhotos(roster))).toHaveLength(12);
  });

  it('uploads only own photos that the room does not have yet', () => {
    const snapshot = makeSnapshot([]);
    const photos = { p1: 'one', p2: 'two' };
    const tag = coasterTagOf('one');
    expect(missingPhotos(snapshot, 'p1', photos, new Map())).toEqual([{ playerId: 'p1', photo: 'one', tag }]);
    expect(missingPhotos(snapshot, 'p1', photos, new Map([['p1', tag]]))).toEqual([]);
    snapshot.players[0]!.coasterTag = tag;
    expect(missingPhotos(snapshot, 'p1', photos, new Map())).toEqual([]);
  });

  it('prunes removed photo tags so re-adding the same photo re-uploads it', () => {
    const snapshot = makeSnapshot([]);
    const tag = coasterTagOf('photo-a');
    const sent = new Map<string, string>([['p1', tag]]);
    pruneSentPhotos(sent, {});
    expect(sent.size).toBe(0);
    expect(missingPhotos(snapshot, 'p1', { p1: 'photo-a' }, sent)).toEqual([
      { playerId: 'p1', photo: 'photo-a', tag },
    ]);
    snapshot.players[0]!.coasterTag = tag;
    expect(missingPhotos(snapshot, 'p1', { p1: 'photo-a' }, sent)).toEqual([]);
  });

  it('remembers the newest five room tokens and ignores damaged storage', () => {
    let saved: unknown = 'broken';
    for (const code of ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE', 'FFFF', 'BBBB']) saved = withSavedToken(saved, { code, token: `t-${code}` });
    expect(savedTokens(saved).map((x) => x.code)).toEqual(['BBBB', 'FFFF', 'EEEE', 'DDDD', 'CCCC']);
    expect(savedTokens([null, { code: 1 }, 'x'])).toEqual([]);
  });
});
