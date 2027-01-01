import { describe, expect, it } from 'vitest';
import {
  MAX_ROOM_ACTIONS,
  MAX_ROOM_PLAYERS,
  RoomCore,
  freeSeat,
  parseProfile,
  parseTurnAction,
  seatOrderOf,
  type DiePose,
  type ProfileSpec,
  type ThrowFrame,
} from '../src/index.ts';

const profile = (name: string, color: string): ProfileSpec => ({ name, color, diceStyle: 'standard', pipStyle: 'pips' });
const HOST = 'host-client-1';
const BAS = 'bas-client-22';
const CAS = 'cas-client-333';

function room() {
  let id = 0;
  let tok = 0;
  const core = new RoomCore(RoomCore.create('HXKB', 0), {
    now: () => 1,
    random: () => 0,
    newId: () => `g${++id}`,
    newToken: () => `tok-${++tok}`,
  });
  core.handle(null, { t: 'hello', clientId: HOST, profile: profile('Anna', '#d9a441') });
  core.handle(null, { t: 'hello', clientId: BAS, profile: profile('Bas', '#c4473a') });
  return core;
}

function started() {
  const core = room();
  core.handle(HOST, { t: 'setTable', table: { shape: 'round', diameter: 100, length: 160, width: 90, direction: 'cw', seats: { [HOST]: 0, [BAS]: 0.5 } } });
  core.handle(HOST, { t: 'start' });
  return core;
}

describe('joining', () => {
  it('first hello becomes host and everyone gets a seat', () => {
    const core = room();
    expect(core.data.hostId).toBe(HOST);
    expect(Object.keys(core.data.table.seats).sort()).toEqual([BAS, HOST].sort());
  });

  it('a taken colour cannot join and the free choices are reported', () => {
    const core = room();
    const r = core.handle(null, { t: 'hello', clientId: CAS, profile: profile('Cas', '#c4473a') });
    expect(r.error).toMatchObject({ code: 'COLOR_TAKEN', takenColors: ['#d9a441', '#c4473a'] });
    expect(core.data.players).toHaveLength(2);
  });

  it('reconnecting with the same client id and valid token keeps the player', () => {
    const core = room();
    const basToken = core.data.tokens?.[BAS];
    expect(typeof basToken).toBe('string');
    const r = core.handle(null, { t: 'hello', clientId: BAS, token: basToken, profile: profile('Bas', '#c4473a') });
    expect(r.welcome).toBe(true);
    expect(r.token).toBe(basToken);
    expect(core.data.players).toHaveLength(2);
  });

  it('rejects host hijacking or reconnect without valid session token and strips tokens from snapshots', () => {
    const core = room();
    expect(core.handle(null, { t: 'hello', clientId: HOST, profile: profile('Anna', '#d9a441') }).error?.code).toBe('AUTH_FAILED');
    expect(core.handle(null, { t: 'hello', clientId: HOST, token: 'wrong', profile: profile('Anna', '#d9a441') }).error?.code).toBe('AUTH_FAILED');
    const snap = core.snapshot([HOST, BAS]) as unknown as Record<string, unknown>;
    expect('tokens' in snap).toBe(false);
  });

  it('rejects messages from strangers', () => {
    expect(room().handle('someone-else-1', { t: 'start' }).error?.code).toBe('NOT_JOINED');
  });
});

describe('host powers', () => {
  it('only the host can start and set the table', () => {
    const core = room();
    expect(core.handle(BAS, { t: 'start' }).error?.code).toBe('NOT_HOST');
    expect(core.handle(BAS, { t: 'setTable', table: core.data.table }).error?.code).toBe('NOT_HOST');
  });

  it('any phone can add a guest, which belongs to that phone', () => {
    const core = room();
    core.handle(HOST, { t: 'addGuest', profile: profile('Gast', '#4f8fd6') });
    core.handle(BAS, { t: 'addGuest', profile: profile('Dirk', '#5bb37a') });
    expect(core.data.players.at(-2)).toMatchObject({ id: 'guest-g1', ownerId: HOST, guest: true });
    expect(core.data.players.at(-1)).toMatchObject({ id: 'guest-g2', ownerId: BAS, guest: true });
  });

  it('the owner can remove their own guest, others cannot', () => {
    const core = room();
    core.handle(BAS, { t: 'addGuest', profile: profile('Dirk', '#5bb37a') });
    core.handle(null, { t: 'hello', clientId: CAS, profile: profile('Cas', '#4f8fd6') });
    expect(core.handle(CAS, { t: 'removePlayer', playerId: 'guest-g1' }).error?.code).toBe('NOT_HOST');
    expect(core.handle(BAS, { t: 'removePlayer', playerId: 'guest-g1' }).changed).toBe(true);
    expect(core.data.players.some((p) => p.id === 'guest-g1')).toBe(false);
  });

  it('when a phone leaves, its guests leave too', () => {
    const core = room();
    core.handle(BAS, { t: 'addGuest', profile: profile('Dirk', '#5bb37a') });
    core.handle(HOST, { t: 'start' });
    core.handle(BAS, { t: 'quit' });
    expect(core.game.players['guest-g1']?.status).toBe('absent');
    expect(core.data.players.find((p) => p.id === 'guest-g1')?.left).toBe(true);
  });

  it('start builds the engine game from the seats', () => {
    const core = started();
    expect(core.data.phase).toBe('playing');
    expect(core.game.round?.order).toEqual([HOST, BAS]);
  });
});

describe('turns', () => {
  it('only the owner of the current player may throw', () => {
    const core = started();
    expect(core.handle(BAS, { t: 'action', action: { type: 'throw', dice: [4, 1] } }).error?.code).toBe('NOT_YOUR_TURN');
    const ok = core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [4, 1] } });
    expect(ok.changed).toBe(true);
    expect(ok.events?.some((e) => e.type === 'thrown')).toBe(true);
  });

  it('engine errors are reported, not thrown', () => {
    const core = started();
    expect(core.handle(HOST, { t: 'action', action: { type: 'stop' } }).error?.code).toBe('ENGINE');
  });

  it('the next starter starts the round, others may not', () => {
    const core = started();
    for (const id of [HOST, BAS]) {
      core.handle(id, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
      core.handle(id, { t: 'action', action: { type: 'throw', dice: [6, 2] } });
      core.handle(id, { t: 'action', action: { type: 'stop' } });
    }
    expect(core.game.round).toBeNull();
    expect(core.handle(HOST, { t: 'action', action: { type: 'startRound' } }).changed).toBe(true);
    expect(core.game.round?.order).toEqual([BAS, HOST]);
  });

  it('host can skip and undo', () => {
    const core = started();
    core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [4, 1] } });
    expect(core.handle(HOST, { t: 'undo' }).changed).toBe(true);
    expect(core.game.round?.turn.validThrows).toBe(0);
    core.handle(HOST, { t: 'skip' });
    expect(core.game.round?.turn.playerId).toBe(BAS);
    expect(core.handle(HOST, { t: 'undo' }).changed).toBe(true);
    expect(core.game.round?.turn.playerId).toBe(HOST);
    expect(core.handle(HOST, { t: 'undo' }).error?.code).toBe('WRONG_PHASE');
  });

  it('every undo is counted so phones can tell it apart from a pending move', () => {
    const core = started();
    expect(core.snapshot([]).undos).toBe(0);
    core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [4, 1] } });
    core.handle(HOST, { t: 'undo' });
    expect(core.snapshot([]).undos).toBe(1);
  });

  it('active player can dispatch cockedThrow and host can undo it', () => {
    const core = started();
    const v0 = core.data.version;
    expect(core.handle(BAS, { t: 'action', action: { type: 'cockedThrow', cocked: [true, false] } }).error?.code).toBe(
      'NOT_YOUR_TURN',
    );
    const r = core.handle(HOST, { t: 'action', action: { type: 'cockedThrow', cocked: [true, false] } });
    expect(r.changed).toBe(true);
    expect(r.delta).toEqual({ prevVersion: v0, actions: [{ type: 'cockedThrow', cocked: [true, false] }] });
    expect(r.events).toEqual([{ type: 'cockedThrow', round: 1, playerId: HOST, cocked: [true, false] }]);
    expect(core.game.round?.turn.validThrows).toBe(0);
    expect(core.game.round?.turn.countedThrows).toBe(0);

    const undone = core.handle(HOST, { t: 'undo' });
    expect(undone.changed).toBe(true);
    expect(core.data.undos).toBe(1);
    expect(core.data.actions.at(-1)?.type).toBe('startRound');
  });

  it('a dismissed popup is relayed to the other phones without changing the room', () => {
    const core = started();
    const version = core.data.version;
    expect(core.handle(BAS, { t: 'dismiss', key: 'witch:12' })).toEqual({ changed: false, relay: { t: 'dismiss', key: 'witch:12' } });
    expect(core.data.version).toBe(version);
    expect(core.handle(BAS, { t: 'dismiss', key: '' }).error?.code).toBe('BAD_MESSAGE');
    expect(core.handle(null, { t: 'dismiss', key: 'witch:12' }).error?.code).toBe('NOT_JOINED');
  });
});

describe('leaving', () => {
  it('a player can quit; the host can kick and the kicked client cannot come back', () => {
    const core = started();
    core.handle(null, { t: 'hello', clientId: CAS, profile: profile('Cas', '#5bb37a') });
    expect(core.data.pendingSeats).toEqual([CAS]);
    const kicked = core.handle(HOST, { t: 'removePlayer', playerId: CAS });
    expect(kicked.kick).toEqual([CAS]);
    expect(core.handle(null, { t: 'hello', clientId: CAS, profile: profile('Cas', '#5bb37a') }).error?.code).toBe('KICKED');
    core.handle(BAS, { t: 'quit' });
    expect(core.game.players[BAS]?.status).toBe('absent');
  });

  it('host quitting ends the game', () => {
    const core = started();
    core.handle(HOST, { t: 'quit' });
    expect(core.data.phase).toBe('ended');
  });
});

describe('seats', () => {
  it('free seat goes into the biggest gap', () => {
    expect(freeSeat({ a: 0, b: 0.25 }, ['a', 'b'])).toBeCloseTo(0.625);
  });

  it('seat order follows the table and direction', () => {
    const table = { shape: 'round' as const, diameter: 100, length: 160, width: 90, seats: { a: 0.5, b: 0.1, c: 0.9 }, direction: 'ccw' as const };
    expect(seatOrderOf(table, ['a', 'b', 'c'])).toEqual(['c', 'a', 'b']);
  });
});

describe('throwFrame relay', () => {
  const poseA: DiePose = [120, 450, -300, 0, 707, 0, 707];
  const poseB: DiePose = [-80, 450, 200, 500, 500, 500, 500];

  it('relays valid throw frames for the active player without mutating room state', () => {
    const core = started();
    const version = core.data.version;
    const actionsLen = core.data.actions.length;
    const frame: ThrowFrame = { throwId: 1, at: 0, dice: [poseA, poseB] };
    const result = core.handle(HOST, { t: 'throwFrame', frame: { ...frame, extra: 'ignored' } as ThrowFrame });
    expect(result).toEqual({ changed: false, relay: { t: 'throwFrame', playerId: HOST, frame } });
    expect(core.data.version).toBe(version);
    expect(core.data.actions).toHaveLength(actionsLen);
  });

  it('relays guest throw frames with the guest seat playerId', () => {
    const core = room();
    core.handle(HOST, { t: 'addGuest', profile: profile('Gast', '#4f8fd6') });
    core.handle(HOST, {
      t: 'setTable',
      table: { shape: 'round', diameter: 100, length: 160, width: 90, direction: 'cw', seats: { 'guest-g1': 0, [HOST]: 0.3, [BAS]: 0.6 } },
    });
    core.handle(HOST, { t: 'start' });
    expect(core.game.round?.turn.playerId).toBe('guest-g1');
    const frame: ThrowFrame = { throwId: 3, at: 66, dice: [poseA, null], end: true };
    const result = core.handle(HOST, { t: 'throwFrame', frame });
    expect(result).toEqual({ changed: false, relay: { t: 'throwFrame', playerId: 'guest-g1', frame } });
  });

  it('allows null-null frame when end is true', () => {
    const core = started();
    const frame: ThrowFrame = { throwId: 2, at: 1200, dice: [null, null], end: true };
    expect(core.handle(HOST, { t: 'throwFrame', frame })).toEqual({
      changed: false,
      relay: { t: 'throwFrame', playerId: HOST, frame },
    });
  });

  it('silently ignores frames from non-current players, in lobby, between rounds, or after end', () => {
    const lobby = room();
    const validFrame: ThrowFrame = { throwId: 1, at: 0, dice: [poseA, poseB] };
    expect(lobby.handle(HOST, { t: 'throwFrame', frame: validFrame })).toEqual({ changed: false });

    const core = started();
    expect(core.handle(BAS, { t: 'throwFrame', frame: validFrame })).toEqual({ changed: false });

    for (const id of [HOST, BAS]) {
      core.handle(id, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
      core.handle(id, { t: 'action', action: { type: 'throw', dice: [6, 2] } });
      core.handle(id, { t: 'action', action: { type: 'stop' } });
    }
    expect(core.game.round).toBeNull();
    expect(core.handle(HOST, { t: 'throwFrame', frame: validFrame })).toEqual({ changed: false });

    core.handle(HOST, { t: 'end' });
    expect(core.handle(HOST, { t: 'throwFrame', frame: validFrame })).toEqual({ changed: false });
  });

  it('rejects malformed frames and strangers', () => {
    const core = started();
    expect(core.handle(null, { t: 'throwFrame', frame: { throwId: 1, at: 0, dice: [poseA, poseB] } }).error?.code).toBe('NOT_JOINED');

    const invalidFrames: unknown[] = [
      null,
      'bad',
      { throwId: 0, at: 0, dice: [poseA, poseB] },
      { throwId: 1.5, at: 0, dice: [poseA, poseB] },
      { throwId: 0x80000000, at: 0, dice: [poseA, poseB] },
      { throwId: 1, at: -1, dice: [poseA, poseB] },
      { throwId: 1, at: 10001, dice: [poseA, poseB] },
      { throwId: 1, at: 12.3, dice: [poseA, poseB] },
      { throwId: 1, at: 0, dice: [poseA] },
      { throwId: 1, at: 0, dice: [null, null] },
      { throwId: 1, at: 0, dice: [poseA, poseB], end: 'yes' },
      { throwId: 1, at: 0, dice: [[100001, 0, 0, 0, 0, 0, 1000], null] },
      { throwId: 1, at: 0, dice: [[-100001, 0, 0, 0, 0, 0, 1000], null] },
      { throwId: 1, at: 0, dice: [[0, 0, 0, 1001, 0, 0, 0], null] },
      { throwId: 1, at: 0, dice: [[0, 0, 0, -1001, 0, 0, 0], null] },
      { throwId: 1, at: 0, dice: [[0, 0.5, 0, 0, 0, 0, 1000], null] },
      { throwId: 1, at: 0, dice: [[0, 0, 0, 0, 0, 1000], null] },
      { throwId: Number.NaN, at: 0, dice: [poseA, poseB] },
      { throwId: Number.POSITIVE_INFINITY, at: 0, dice: [poseA, poseB] },
      { throwId: 1, at: Number.NaN, dice: [poseA, poseB] },
      { throwId: 1, at: Number.POSITIVE_INFINITY, dice: [poseA, poseB] },
      { throwId: 1, at: 0, dice: [poseA, poseB, poseA] },
      { throwId: 1, at: 0, dice: [, poseB] },
      { throwId: 1, at: 0, dice: [null, null], end: false },
      { throwId: 1, at: 0, dice: [[0, 0, 0, 0, 0, 0, 1000, 1], null] },
      { throwId: 1, at: 0, dice: [[Number.NaN, 0, 0, 0, 0, 0, 1000], null] },
      { throwId: 1, at: 0, dice: [[0, Number.POSITIVE_INFINITY, 0, 0, 0, 0, 1000], null] },
    ];

    for (const frame of invalidFrames) {
      expect(core.handle(HOST, { t: 'throwFrame', frame } as never).error?.code).toBe('BAD_MESSAGE');
    }
  });

  it('accepts exact boundary coordinates, throwId, and at, and ignores late frames after host skip', () => {
    const core = started();
    const minPose: DiePose = [-100000, -100000, -100000, -1000, -1000, -1000, -1000];
    const maxPose: DiePose = [100000, 100000, 100000, 1000, 1000, 1000, 1000];
    const boundary: ThrowFrame = { throwId: 0x7fffffff, at: 10000, dice: [minPose, maxPose] };
    expect(core.handle(HOST, { t: 'throwFrame', frame: boundary })).toEqual({
      changed: false,
      relay: { t: 'throwFrame', playerId: HOST, frame: boundary },
    });

    core.handle(HOST, { t: 'skip' });
    expect(core.game.round?.turn.playerId).toBe(BAS);
    expect(core.handle(HOST, { t: 'throwFrame', frame: boundary })).toEqual({ changed: false });
  });
});

describe('resync and deltas', () => {
  it('resync requests snapshot without mutating state and rejects strangers', () => {
    const core = started();
    const version = core.data.version;
    expect(core.handle(null, { t: 'resync' }).error?.code).toBe('NOT_JOINED');
    expect(core.handle('stranger-id', { t: 'resync' }).error?.code).toBe('NOT_JOINED');
    expect(core.handle(BAS, { t: 'resync' })).toEqual({ changed: false, resync: true });
    expect(core.data.version).toBe(version);
  });

  it('produces versioned deltas for action, skip, and startRound', () => {
    const core = started();
    const v0 = core.data.version;

    const rThrow = core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
    expect(rThrow.changed).toBe(true);
    expect(rThrow.delta).toEqual({ prevVersion: v0, actions: [{ type: 'throw', dice: [5, 4] }] });
    expect(core.data.version).toBe(v0 + 1);

    const rInvalid = core.handle(HOST, { t: 'action', action: { type: 'invalidThrow' } });
    expect(rInvalid.delta).toEqual({ prevVersion: v0 + 1, actions: [{ type: 'invalidThrow' }] });

    const rStop = core.handle(HOST, { t: 'action', action: { type: 'stop' } });
    expect(rStop.delta).toEqual({ prevVersion: v0 + 2, actions: [{ type: 'stop' }] });

    const rSkip = core.handle(HOST, { t: 'skip' });
    expect(rSkip.delta).toEqual({ prevVersion: v0 + 3, actions: [{ type: 'skipTurn' }] });

    const vBeforeStart = core.data.version;
    const rStart = core.handle(HOST, { t: 'action', action: { type: 'startRound' } });
    expect(rStart.delta).toEqual({ prevVersion: vBeforeStart, actions: [{ type: 'startRound' }], pendingSeats: [] });

    core.handle(BAS, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
    core.handle(BAS, { t: 'action', action: { type: 'throw', dice: [6, 2] } });
    core.handle(BAS, { t: 'action', action: { type: 'stop' } });
    core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [4, 1] } });
    core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 2] } });
    core.handle(HOST, { t: 'action', action: { type: 'stop' } });

    const rTable = core.handle(HOST, {
      t: 'setTable',
      table: { shape: 'round', diameter: 100, length: 160, width: 90, direction: 'ccw', seats: { [HOST]: 0, [BAS]: 0.5 } },
    });
    expect(rTable.delta).toBeUndefined();

    const vBeforeReorderStart = core.data.version;
    const rReorderStart = core.handle(HOST, { t: 'action', action: { type: 'startRound' } });
    expect(rReorderStart.delta).toEqual({
      prevVersion: vBeforeReorderStart,
      actions: [{ type: 'setSeatOrder', seatOrder: [BAS, HOST] }, { type: 'startRound' }],
      pendingSeats: [],
    });
  });

  it('does not attach delta to structural mutations', () => {
    const core = new RoomCore(RoomCore.create('HXKB', 0), { now: () => 1, random: () => 0, newId: () => 'g1' });
    expect(core.handle(null, { t: 'hello', clientId: HOST, profile: profile('Anna', '#d9a441') }).delta).toBeUndefined();
    expect(core.handle(null, { t: 'hello', clientId: BAS, profile: profile('Bas', '#c4473a') }).delta).toBeUndefined();
    expect(core.handle(HOST, { t: 'addGuest', profile: profile('Gast', '#4f8fd6') }).delta).toBeUndefined();
    expect(core.handle(HOST, { t: 'setTable', table: core.data.table }).delta).toBeUndefined();
    expect(core.handle(HOST, { t: 'start' }).delta).toBeUndefined();
    core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
    expect(core.handle(HOST, { t: 'undo' }).delta).toBeUndefined();
    expect(core.handle(BAS, { t: 'quit' }).delta).toBeUndefined();
    expect(core.handle(HOST, { t: 'end' }).delta).toBeUndefined();
  });

  it('tracks version and undos across start, throw, stop, startRound, skip, undo, and resync', () => {
    const core = room();
    expect(core.handle(HOST, { t: 'start' }).delta).toBeUndefined();
    const vStart = core.data.version;

    const r1 = core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
    expect(r1.delta).toEqual({ prevVersion: vStart, actions: [{ type: 'throw', dice: [5, 4] }] });
    const r2 = core.handle(HOST, { t: 'action', action: { type: 'stop' } });
    expect(r2.delta).toEqual({ prevVersion: vStart + 1, actions: [{ type: 'stop' }] });
    const r3 = core.handle(HOST, { t: 'skip' });
    expect(r3.delta).toEqual({ prevVersion: vStart + 2, actions: [{ type: 'skipTurn' }] });
    expect(core.game.round).toBeNull();

    const r4 = core.handle(HOST, { t: 'action', action: { type: 'startRound' } });
    expect(r4.delta).toEqual({ prevVersion: vStart + 3, actions: [{ type: 'startRound' }], pendingSeats: [] });

    const rUndo = core.handle(HOST, { t: 'undo' });
    expect(rUndo.changed).toBe(true);
    expect(rUndo.delta).toBeUndefined();
    expect(core.data.undos).toBe(1);
    expect(core.data.version).toBe(vStart + 5);
    expect(core.game.round).toBeNull();

    const r5 = core.handle(HOST, { t: 'action', action: { type: 'startRound' } });
    expect(r5.delta).toEqual({ prevVersion: vStart + 5, actions: [{ type: 'startRound' }], pendingSeats: [] });
    expect(core.handle(BAS, { t: 'resync' })).toEqual({ changed: false, resync: true });
    expect(core.data.version).toBe(vStart + 6);
  });

  it('rejects hello with mismatched protocol version', () => {
    const core = new RoomCore(RoomCore.create('HXKV', 0), { now: () => 1, random: () => 0, newId: () => 'g1' });
    const res = core.handle(null, { t: 'hello', clientId: HOST, profile: profile('Anna', '#d9a441'), protocol: 999 });
    expect(res.error?.code).toBe('VERSION_MISMATCH');
  });
});

describe('profileId', () => {
  it('sanitizes profileId in parseProfile to alphanumeric, dash, underscore up to 64 chars', () => {
    const valid = parseProfile({ ...profile('Anna', '#d9a441'), profileId: 'player_123-ABC' });
    expect(valid?.profileId).toBe('player_123-ABC');

    const stripped = parseProfile({ ...profile('Anna', '#d9a441'), profileId: '  id!@# $%^_1-2  ' });
    expect(stripped?.profileId).toBe('id_1-2');

    const longId = 'a'.repeat(80);
    const capped = parseProfile({ ...profile('Anna', '#d9a441'), profileId: longId });
    expect(capped?.profileId).toBe('a'.repeat(64));

    const empty = parseProfile({ ...profile('Anna', '#d9a441'), profileId: '!!!   ' });
    expect(empty?.profileId).toBeUndefined();
    expect('profileId' in (empty ?? {})).toBe(false);

    const nonString = parseProfile({ ...profile('Anna', '#d9a441'), profileId: 12345 });
    expect(nonString?.profileId).toBeUndefined();
  });

  it('propagates sanitized profileId on hello, addGuest, and snapshots', () => {
    const core = new RoomCore(RoomCore.create('HXKB', 0), { now: () => 1, random: () => 0, newId: () => 'g1' });
    core.handle(null, {
      t: 'hello',
      clientId: HOST,
      profile: { ...profile('Anna', '#d9a441'), profileId: 'prof-anna_1' },
    });
    core.handle(HOST, {
      t: 'addGuest',
      profile: { ...profile('Gast', '#4f8fd6'), profileId: 'prof-gast!@#' },
    });
    const snap = core.snapshot([HOST]);
    expect(snap.players.find((p) => p.id === HOST)?.profileId).toBe('prof-anna_1');
    expect(snap.players.find((p) => p.id === 'guest-g1')?.profileId).toBe('prof-gast');
  });
});

describe('setLocation and tableLive', () => {
  it('allows only the host to set, trim, or clear the room location', () => {
    const core = room();
    const denied = core.handle(BAS, { t: 'setLocation', location: 'The Crown' });
    expect(denied.error?.code).toBe('NOT_HOST');

    const ok = core.handle(HOST, { t: 'setLocation', location: '  Café   de   Hoek  ' });
    expect(ok.changed).toBe(true);
    expect(core.snapshot([HOST, BAS]).location).toBe('Café de Hoek');

    const long = core.handle(HOST, { t: 'setLocation', location: 'x'.repeat(80) });
    expect(long.changed).toBe(true);
    expect(core.data.location?.length).toBe(48);

    core.handle(HOST, { t: 'setLocation', location: '   ' });
    expect(core.snapshot([HOST, BAS]).location).toBeUndefined();
  });

  it('validates and relays ephemeral tableLive updates only for the active turn owner', () => {
    const core = room();
    core.handle(HOST, { t: 'start' });
    const pose = [100, 1500, 200, 0, 0, 0, 1000] as const;

    const relayed = core.handle(HOST, {
      t: 'tableLive',
      live: { mode: 'hand', inHand: [true, true], aiming: true, dice: [[...pose], null] },
    });
    expect(relayed.changed).toBe(false);
    expect(relayed.relay).toMatchObject({ t: 'tableLive', playerId: HOST });

    const ignored = core.handle(BAS, {
      t: 'tableLive',
      live: { mode: 'settled', selected: [true, false] },
    });
    expect(ignored).toEqual({ changed: false });

    const bad = core.handle(HOST, {
      t: 'tableLive',
      live: { mode: 'rolling', cue: 'explosion' },
    });
    expect(bad.error?.code).toBe('BAD_MESSAGE');
  });

  it('validates and syncs coasterId, coasterShape, coasterPhoto, and table decalId', () => {
    const core = new RoomCore(RoomCore.create('ABCD', 1000), { now: () => 1000, random: () => 0, newId: () => 'g1' });
    const tinyPhoto = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const hugePhoto = `data:image/webp;base64,${'A'.repeat(39_000)}`;
    const joined = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      profile: {
        ...profile('Anna', '#d9a441'),
        coasterId: 'golden-21',
        coasterShape: 'roundedSquare',
        coasterPhoto: tinyPhoto,
      },
    });
    expect(joined.changed).toBe(true);
    expect(core.data.players[0]?.coasterId).toBe('golden-21');
    expect(core.data.players[0]?.coasterShape).toBe('roundedSquare');
    expect(core.data.players[0]?.coasterPhoto).toBe(tinyPhoto);

    const basJoined = core.handle(null, {
      t: 'hello',
      clientId: BAS,
      profile: {
        ...profile('Bas', '#c4473a'),
        coasterId: 'BAD ID!!',
        coasterPhoto: hugePhoto,
      },
    });
    expect(basJoined.changed).toBe(true);
    expect(core.data.players[1]?.coasterId).toBeUndefined();
    expect(core.data.players[1]?.coasterPhoto).toBeUndefined();

    const updated = core.handle(HOST, {
      t: 'setTable',
      table: { ...core.data.table, shape: 'round', decalId: 'pilsner-crown' },
    });
    expect(updated.changed).toBe(true);
    expect(core.data.table.decalId).toBe('pilsner-crown');
  });
});

describe('turn action sanitization and storage caps', () => {
  it('strips unexpected properties from turn actions before persisting', () => {
    expect(parseTurnAction({ type: 'stop', junk: 'x'.repeat(100) })).toEqual({ type: 'stop' });
    expect(parseTurnAction({ type: 'throw', dice: [2, 1], heldValue: 2, extra: true })).toEqual({
      type: 'throw',
      dice: [2, 1],
      heldValue: 2,
    });
    expect(parseTurnAction({ type: 'throw', dice: [7, 1] })).toBeNull();
    expect(parseTurnAction({ type: 'cockedThrow', cocked: [true, false], evil: 1 })).toEqual({
      type: 'cockedThrow',
      cocked: [true, false],
    });

    const core = started();
    const res = core.handle(HOST, {
      t: 'action',
      action: { type: 'throw', dice: [5, 4], smuggled: 'big-payload' } as unknown as { type: 'throw'; dice: [5, 4] },
    });
    expect(res.changed).toBe(true);
    const saved = core.data.actions.at(-1) as unknown as Record<string, unknown>;
    expect(saved).toEqual({ type: 'throw', dice: [5, 4] });
    expect('smuggled' in saved).toBe(false);
    expect(res.delta?.actions[0]).toEqual({ type: 'throw', dice: [5, 4] });
  });

  it('strips coasterPhoto when a player leaves during play and enforces MAX_ROOM_PLAYERS', () => {
    const photo = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const core = started();
    core.handle(HOST, {
      t: 'addGuest',
      profile: { ...profile('GuestCoaster', '#4f8fd6'), coasterPhoto: photo },
    });
    const guestId = core.data.players.find((p) => p.name === 'GuestCoaster')!.id;
    expect(core.data.players.find((p) => p.id === guestId)?.coasterPhoto).toBe(photo);
    core.handle(HOST, { t: 'removePlayer', playerId: guestId });
    expect(core.data.players.find((p) => p.id === guestId)?.left).toBe(true);
    expect(core.data.players.find((p) => p.id === guestId)?.coasterPhoto).toBeUndefined();

    for (let i = core.data.players.length; i < MAX_ROOM_PLAYERS; i++) {
      core.data.players.push({
        id: `old-${i}`,
        ownerId: HOST,
        guest: true,
        left: true,
        name: `Old${i}`,
        color: '#4f8fd6',
        diceStyle: 'standard',
        pipStyle: 'pips',
      });
    }
    const added = core.handle(HOST, { t: 'addGuest', profile: profile('NewG', '#5bb37a') });
    expect(added.changed).toBe(true);
    expect(core.data.players.length).toBeLessThanOrEqual(MAX_ROOM_PLAYERS);
  });

  it('rejects new actions when MAX_ROOM_ACTIONS is reached', () => {
    const core = started();
    core.data.actions = Array.from({ length: MAX_ROOM_ACTIONS }, () => ({ type: 'stop' as const }));
    const res = core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
    expect(res.error?.code).toBe('ENGINE');
  });

  it('R8: authorizes the next active clockwise starter to startRound when lastRoundFinalPlayer quit', () => {
    const core = room();
    core.handle(null, { t: 'hello', clientId: CAS, profile: profile('Cas', '#5bb37a') });
    core.handle(HOST, {
      t: 'setTable',
      table: { shape: 'round', diameter: 100, length: 160, width: 90, direction: 'cw', seats: { [HOST]: 0, [BAS]: 0.33, [CAS]: 0.66 } },
    });
    core.handle(HOST, { t: 'start' });
    core.handle(HOST, { t: 'skip' });
    core.handle(HOST, { t: 'skip' });
    core.handle(HOST, { t: 'skip' });
    expect(core.game.lastRoundFinalPlayer).toBe(CAS);
    core.handle(CAS, { t: 'quit' });
    const denied = core.handle(BAS, { t: 'action', action: { type: 'startRound' } });
    expect(denied.error?.code).toBe('NOT_YOUR_TURN');
    const ok = core.handle(HOST, { t: 'action', action: { type: 'startRound' } });
    expect(ok.changed).toBe(true);
    expect(core.game.round?.order[0]).toBe(HOST);
  });

  it('skips version bump when an active player sends hello with unchanged profile and valid token', () => {
    const core = new RoomCore(RoomCore.create('HXPX', 100), { now: () => 200, random: () => 0, newId: () => 'g1' });
    const first = core.handle(null, { t: 'hello', clientId: HOST, profile: profile('Anna', '#d9a441') });
    expect(first.changed).toBe(true);
    expect(first.welcome).toBe(true);
    expect(first.token).toBeTruthy();
    const versionAfterJoin = core.data.version;

    const repeat = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      profile: profile('Anna', '#d9a441'),
      token: first.token,
    });
    expect(repeat).toEqual({ changed: false, welcome: true, token: first.token });
    expect(core.data.version).toBe(versionAfterJoin);

    const changed = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      profile: profile('Anna2', '#d9a441'),
      token: first.token,
    });
    expect(changed.changed).toBe(true);
    expect(changed.welcome).toBe(true);
    expect(core.data.version).toBe(versionAfterJoin + 1);
  });

  it('keeps room state unchanged if engine rejects mid-game hello, addGuest, or remove', () => {
    const photo = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
    const core = started();
    const bas = core.data.players.find((p) => p.id === BAS)!;
    bas.coasterPhoto = photo;
    core.handle(BAS, { t: 'addGuest', profile: { ...profile('GuestB', '#5bb37a'), coasterPhoto: photo } });
    const guestId = core.data.players.find((p) => p.name === 'GuestB')!.id;
    core.data.actions = Array.from({ length: MAX_ROOM_ACTIONS }, () => ({ type: 'stop' as const }));

    const playersBeforeNew = JSON.parse(JSON.stringify(core.data.players)) as typeof core.data.players;
    const pendingBefore = [...core.data.pendingSeats];
    const failNew = core.handle(null, { t: 'hello', clientId: CAS, profile: profile('Cas', '#8a6fd6') });
    expect(failNew.error?.code).toBe('ENGINE');
    expect(core.data.players).toEqual(playersBeforeNew);
    expect(core.data.pendingSeats).toEqual(pendingBefore);

    const failGuest = core.handle(HOST, { t: 'addGuest', profile: profile('Extra', '#e07a5f') });
    expect(failGuest.error?.code).toBe('ENGINE');
    expect(core.data.players).toEqual(playersBeforeNew);
    expect(core.data.pendingSeats).toEqual(pendingBefore);

    const failRemove = core.handle(HOST, { t: 'removePlayer', playerId: BAS });
    expect(failRemove.error?.code).toBe('ENGINE');
    expect(core.data.players).toEqual(playersBeforeNew);
    expect(core.data.kicked).toEqual([]);
    expect(core.data.players.find((p) => p.id === BAS)?.left).toBe(false);
    expect(core.data.players.find((p) => p.id === BAS)?.coasterPhoto).toBe(photo);
    expect(core.data.players.find((p) => p.id === guestId)?.left).toBe(false);
    expect(core.data.players.find((p) => p.id === guestId)?.coasterPhoto).toBe(photo);

    bas.left = true;
    const basToken = core.data.tokens?.[BAS];
    const playersBeforeRejoin = JSON.parse(JSON.stringify(core.data.players)) as typeof core.data.players;
    const failRejoin = core.handle(null, {
      t: 'hello',
      clientId: BAS,
      profile: profile('BasNew', '#c4473a'),
      ...(basToken ? { token: basToken } : {}),
    });
    expect(failRejoin.error?.code).toBe('ENGINE');
    expect(core.data.players).toEqual(playersBeforeRejoin);
  });
});

describe('profile badges', () => {
  it('sanitizes, deduplicates, and orders badges in lobby snapshots and change detection', () => {
    const parsed = parseProfile({
      ...profile('Anna', '#d9a441'),
      badges: ['iron-witch', 'unknown', 'unlucky-11', 'iron-witch', 42],
    });
    expect(parsed?.badges).toEqual(['unlucky-11', 'iron-witch']);

    const core = new RoomCore(RoomCore.create('HXKB', 0), {
      now: () => 1,
      random: () => 0,
      newId: () => 'g1',
      newToken: () => 'tok-1',
    });
    const first = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      profile: { ...profile('Anna', '#d9a441'), badges: ['unlucky-11'] },
    });
    expect(core.snapshot([HOST]).players[0]?.badges).toEqual(['unlucky-11']);

    const v0 = core.data.version;
    const same = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      token: first.token,
      profile: { ...profile('Anna', '#d9a441'), badges: ['unlucky-11'] },
    });
    expect(same.changed).toBe(false);
    expect(core.data.version).toBe(v0);

    const updated = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      token: first.token,
      profile: { ...profile('Anna', '#d9a441'), badges: ['centurion-100', 'unlucky-11'] },
    });
    expect(updated.changed).toBe(true);
    expect(core.snapshot([HOST]).players[0]?.badges).toEqual(['unlucky-11', 'centurion-100']);
  });

  it('clears badges from player and snapshot on reconnect with empty array or undefined', () => {
    const core = new RoomCore(RoomCore.create('HXCL', 0), {
      now: () => 1,
      random: () => 0,
      newId: () => 'g1',
      newToken: () => 'tok-1',
    });
    const first = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      profile: { ...profile('Anna', '#d9a441'), badges: ['unlucky-11', 'iron-witch'] },
    });
    expect(core.data.players[0]?.badges).toEqual(['unlucky-11', 'iron-witch']);
    expect(core.snapshot([HOST]).players[0]?.badges).toEqual(['unlucky-11', 'iron-witch']);

    const clearedEmpty = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      token: first.token,
      profile: { ...profile('Anna', '#d9a441'), badges: [] },
    });
    expect(clearedEmpty.changed).toBe(true);
    expect(core.data.players[0]?.badges).toBeUndefined();
    expect('badges' in core.data.players[0]!).toBe(false);
    expect(core.snapshot([HOST]).players[0]?.badges).toBeUndefined();

    const restored = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      token: first.token,
      profile: { ...profile('Anna', '#d9a441'), badges: ['lucky-32'] },
    });
    expect(restored.changed).toBe(true);
    expect(core.snapshot([HOST]).players[0]?.badges).toEqual(['lucky-32']);

    const clearedUndefined = core.handle(null, {
      t: 'hello',
      clientId: HOST,
      token: first.token,
      profile: profile('Anna', '#d9a441'),
    });
    expect(clearedUndefined.changed).toBe(true);
    expect(core.data.players[0]?.badges).toBeUndefined();
    expect('badges' in core.data.players[0]!).toBe(false);
    expect(core.snapshot([HOST]).players[0]?.badges).toBeUndefined();
  });
});

describe('promote and seat claiming', () => {
  it('promotes a lobby with deduplicated colors and lets a friend claim a pre-seated guest spot', () => {
    const res = RoomCore.promote(
      {
        code: 'HXPR',
        hostClientId: HOST,
        phase: 'lobby',
        host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
        guests: [{ id: 'prof-bram', profile: profile('Bram', '#d9a441') }],
        table: { shape: 'round', diameter: 100, length: 160, width: 90, seats: { 'prof-anna': 0, 'prof-bram': 0.5 }, direction: 'cw' },
        location: 'De Hoek',
      },
      { now: () => 10, newToken: () => 'host-tok' },
    );
    expect('error' in res).toBe(false);
    if ('error' in res) return;
    expect(res.data.players[1]?.color).not.toBe('#d9a441');
    expect(res.data.players[1]).toMatchObject({ id: 'prof-bram', ownerId: HOST, guest: true });

    const core = new RoomCore(res.data, { now: () => 11, newToken: () => 'bas-tok' });
    const claimed = core.handle(null, {
      t: 'hello',
      clientId: BAS,
      profile: profile('Bram', '#4f8fd6'),
      claimSeatId: 'prof-bram',
      inviteKey: core.data.inviteKey,
    });
    expect(claimed.welcome).toBe(true);
    expect(claimed.changed).toBe(true);
    expect(claimed.token).toBe('bas-tok');
    expect(core.data.players[1]).toMatchObject({ id: 'prof-bram', ownerId: BAS, guest: false, color: '#4f8fd6' });

    const doubleClaim = core.handle(null, {
      t: 'hello',
      clientId: CAS,
      profile: profile('Cas', '#5bb37a'),
      claimSeatId: 'prof-bram',
      inviteKey: core.data.inviteKey,
    });
    expect(doubleClaim.error?.code).toBe('SEAT_TAKEN');
  });

  it('promotes a mid-game record, transfers active turn on claim, and handles quit/rejoin/kick by ownerId', () => {
    const res = RoomCore.promote(
      {
        code: 'HXMG',
        hostClientId: HOST,
        phase: 'playing',
        host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
        guests: [{ id: 'prof-bram', profile: profile('Bram', '#c4473a') }],
        table: { shape: 'round', diameter: 100, length: 160, width: 90, seats: { 'prof-anna': 0, 'prof-bram': 0.5 }, direction: 'cw' },
        actions: [
          { type: 'addPlayer', id: 'prof-anna', name: 'Anna' },
          { type: 'addPlayer', id: 'prof-bram', name: 'Bram' },
          { type: 'setSeatOrder', seatOrder: ['prof-anna', 'prof-bram'] },
          { type: 'startRound', starterId: 'prof-bram' },
          { type: 'throw', dice: [5, 3] },
        ],
      },
      { now: () => 20, newToken: () => 'tok-host' },
    );
    expect('error' in res).toBe(false);
    if ('error' in res) return;
    const core = new RoomCore(res.data, { now: () => 21, newToken: () => 'tok-bas' });
    expect(core.game.round?.turn.playerId).toBe('prof-bram');

    const claimed = core.handle(null, {
      t: 'hello',
      clientId: BAS,
      profile: profile('Bram', '#c4473a'),
      claimSeatId: 'prof-bram',
      inviteKey: core.data.inviteKey,
    });
    expect(claimed.welcome).toBe(true);
    expect(core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [6, 2] } }).error?.code).toBe('NOT_YOUR_TURN');
    expect(core.handle(BAS, { t: 'action', action: { type: 'throw', dice: [6, 2] } }).changed).toBe(true);

    expect(core.handle(HOST, { t: 'removePlayer', playerId: 'prof-anna' }).error?.code).toBe('BAD_MESSAGE');
    const kicked = core.handle(HOST, { t: 'removePlayer', playerId: 'prof-bram' });
    expect(kicked.kick).toEqual([BAS]);
    expect(core.data.kicked).toEqual([BAS]);
    expect(core.handle(null, { t: 'hello', clientId: BAS, token: 'tok-bas', profile: profile('Bram', '#c4473a') }).error?.code).toBe('KICKED');
  });

  it('rejects invalid promote actions and lobby actions', () => {
    expect(
      'error' in
        RoomCore.promote({
          code: 'HXNO',
          hostClientId: HOST,
          phase: 'lobby',
          host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
          table: { shape: 'round', diameter: 100, length: 160, width: 90, seats: {}, direction: 'cw' },
          actions: [{ type: 'addPlayer', id: 'prof-anna', name: 'Anna' }],
        }),
    ).toBe(true);

    expect(
      'error' in
        RoomCore.promote({
          code: 'HXNO',
          hostClientId: HOST,
          phase: 'playing',
          host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
          guests: [{ id: 'prof-bram', profile: profile('Bram', '#c4473a') }],
          table: { shape: 'round', diameter: 100, length: 160, width: 90, seats: {}, direction: 'cw' },
          actions: [{ type: 'addPlayer', id: 'unknown', name: 'Ghost' }],
        }),
    ).toBe(true);
  });
});

describe('draft lobby syncHostRoster and explicit starterId', () => {
  it('welcomes host with zero local profiles, syncs roster while preserving remote joiners and claimed seats, and honors token auth', () => {
    const core = new RoomCore(RoomCore.create('HXDR', 0, HOST, { newToken: () => 'host-tok' }), {
      now: () => 5,
      random: () => 0,
      newId: () => 'g1',
      newToken: () => 'bas-tok',
    });

    const emptyWelcome = core.handle(null, {
      t: 'syncHostRoster',
      clientId: HOST,
      token: 'host-tok',
      host: null,
      guests: [],
    });
    expect(emptyWelcome.welcome).toBe(true);
    expect(emptyWelcome.token).toBe('host-tok');
    expect(emptyWelcome.changed).toBe(false);
    expect(core.data.players).toEqual([]);

    const noop = core.handle(HOST, {
      t: 'syncHostRoster',
      clientId: HOST,
      token: 'host-tok',
      host: null,
      guests: [],
    });
    expect(noop.welcome).toBe(true);
    expect(noop.changed).toBe(false);

    const badToken = core.handle(null, {
      t: 'syncHostRoster',
      clientId: HOST,
      token: 'wrong-tok',
      host: null,
      guests: [],
    });
    expect(badToken.error?.code).toBe('AUTH_FAILED');

    const hijacked = core.handle(null, {
      t: 'syncHostRoster',
      clientId: BAS,
      host: null,
      guests: [],
    });
    expect(hijacked.error?.code).toBe('NOT_HOST');

    const joined = core.handle(HOST, {
      t: 'syncHostRoster',
      clientId: HOST,
      token: 'host-tok',
      host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
      guests: [{ id: 'prof-bram', profile: profile('Bram', '#c4473a') }],
    });
    expect(joined.changed).toBe(true);
    expect(core.data.players.map((p) => p.id)).toEqual(['prof-anna', 'prof-bram']);

    const basClaim = core.handle(null, {
      t: 'hello',
      clientId: BAS,
      profile: profile('Bram', '#4f8fd6'),
      claimSeatId: 'prof-bram',
      inviteKey: core.data.inviteKey,
    });
    expect(basClaim.welcome).toBe(true);

    const resynced = core.handle(HOST, {
      t: 'syncHostRoster',
      clientId: HOST,
      token: 'host-tok',
      host: { id: 'prof-anna', profile: profile('Anna', '#4f8fd6') },
      guests: [
        { id: 'prof-bram', profile: profile('Bram', '#c4473a') },
        { id: 'prof-cas', profile: profile('Cas', '#5bb37a') },
      ],
    });
    expect(resynced.changed).toBe(true);
    const bram = core.data.players.find((p) => p.id === 'prof-bram');
    expect(bram).toMatchObject({ ownerId: BAS, guest: false, color: '#4f8fd6' });
    const anna = core.data.players.find((p) => p.id === 'prof-anna');
    expect(anna?.color).not.toBe('#4f8fd6');
    expect(core.data.players.map((p) => p.id)).toEqual(['prof-anna', 'prof-cas', 'prof-bram']);

    const started = core.handle(HOST, { t: 'start', starterId: 'prof-cas' });
    expect(started.changed).toBe(true);
    expect(core.game.round?.turn.playerId).toBe('prof-cas');
  });
});

describe('action deduplication', () => {
  it('applies duplicate actionId once and strips recentActionIds from snapshots', () => {
    const core = started();
    const first = core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 3] }, actionId: 'act-1' });
    expect(first.changed).toBe(true);
    const versionAfterFirst = core.data.version;
    const actionCountAfterFirst = core.data.actions.length;

    const duplicate = core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 3] }, actionId: 'act-1' });
    expect(duplicate).toEqual({ changed: false });
    expect(core.data.version).toBe(versionAfterFirst);
    expect(core.data.actions).toHaveLength(actionCountAfterFirst);

    const snap = core.snapshot([HOST, BAS]) as unknown as Record<string, unknown>;
    expect('recentActionIds' in snap).toBe(false);
  });

  it('scopes actionId deduplication per client', () => {
    const core = started();
    expect(core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] }, actionId: 'shared-1' }).changed).toBe(true);
    expect(core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [6, 2] }, actionId: 'shared-2' }).changed).toBe(true);
    expect(core.handle(HOST, { t: 'action', action: { type: 'stop' }, actionId: 'shared-3' }).changed).toBe(true);
    const basMove = core.handle(BAS, { t: 'action', action: { type: 'throw', dice: [4, 3] }, actionId: 'shared-1' });
    expect(basMove.changed).toBe(true);
  });

  it('rejects invalid actionId values and ignores rejected actions for dedup', () => {
    const core = started();
    expect(core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 3] }, actionId: '' }).error?.code).toBe('BAD_MESSAGE');
    expect(core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 3] }, actionId: 'bad id!' }).error?.code).toBe('BAD_MESSAGE');

    const badStop = core.handle(HOST, { t: 'action', action: { type: 'stop' }, actionId: 'retry-id' });
    expect(badStop.error?.code).toBe('ENGINE');
    expect(core.data.recentActionIds).toBeUndefined();

    const validThrow = core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 3] }, actionId: 'retry-id' });
    expect(validThrow.changed).toBe(true);
    expect(core.data.recentActionIds).toEqual([`${HOST}:retry-id`]);
  });

  it('caps recentActionIds at 64 entries', () => {
    const core = started();
    let seq = 0;
    for (let round = 0; round < 17; round++) {
      while (core.game.round !== null) {
        const id = core.game.round.turn.playerId;
        expect(core.handle(id, { t: 'action', action: { type: 'throw', dice: [5, 4] }, actionId: `a-${++seq}` }).changed).toBe(true);
        expect(core.handle(id, { t: 'action', action: { type: 'stop' }, actionId: `a-${++seq}` }).changed).toBe(true);
      }
      expect(core.handle(HOST, { t: 'action', action: { type: 'startRound' }, actionId: `r-${round}` }).changed).toBe(true);
    }
    expect((core.data.recentActionIds?.length ?? 0) <= 64).toBe(true);
    expect(core.data.recentActionIds?.length).toBe(64);
  });
});
