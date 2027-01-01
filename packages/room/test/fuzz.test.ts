import { describe, expect, it } from 'vitest';
import { BADGE_IDS, type Action } from '@hexxen/engine';
import {
  MAX_ROOM_PLAYERS,
  ROOM_PROTOCOL_VERSION,
  RoomCore,
  freeSeat,
  parseHistoryAction,
  parseProfile,
  parseTable,
  parseTableLive,
  parseThrowFrame,
  parseTurnAction,
  seatOrderOf,
  type ProfileSpec,
  type RoomData,
  type TableSpec,
} from '../src/index.ts';

const HOST = 'host-client-1001';
const BAS = 'bas-client-2002';
const CAS = 'cas-client-3003';
const STRANGER = 'stranger-client-9';

const baseProfile = (name: string, color: string): ProfileSpec => ({
  name,
  color,
  diceStyle: 'standard',
  pipStyle: 'pips',
});

const baseTable = (seats: Record<string, number> = {}): TableSpec => ({
  shape: 'round',
  diameter: 100,
  length: 160,
  width: 90,
  seats,
  direction: 'cw',
});

function makeCore() {
  let id = 0;
  let tok = 0;
  let t = 1000;
  return new RoomCore(RoomCore.create('HXFZ', t), {
    now: () => ++t,
    random: () => 0,
    newId: () => `g${++id}`,
    newToken: () => `tok-${++tok}`,
  });
}

function makeLobby() {
  const core = makeCore();
  const h = core.handle(null, { t: 'hello', clientId: HOST, profile: baseProfile('Anna', '#d9a441') });
  const b = core.handle(null, { t: 'hello', clientId: BAS, profile: baseProfile('Bas', '#c4473a') });
  return { core, hostToken: h.token!, basToken: b.token! };
}

function makeStarted() {
  const { core, hostToken, basToken } = makeLobby();
  core.handle(HOST, { t: 'setTable', table: baseTable({ [HOST]: 0, [BAS]: 0.5 }) });
  core.handle(HOST, { t: 'start', starterId: HOST });
  return { core, hostToken, basToken };
}

function makePhoto(totalLen: number, mime: 'webp' | 'jpeg' | 'png' = 'webp'): string {
  const prefix = `data:image/${mime};base64,`;
  return prefix + 'A'.repeat(Math.max(0, totalLen - prefix.length));
}

describe('auth and privilege bypass', () => {
  it('blocks missing or forged tokens on hello and syncHostRoster without mutating state', () => {
    const { core, hostToken, basToken } = makeLobby();
    const versionBefore = core.data.version;

    expect(core.handle(null, { t: 'hello', clientId: HOST, profile: baseProfile('Hijack', '#4f8fd6') }).error?.code).toBe(
      'AUTH_FAILED',
    );
    expect(
      core.handle(null, { t: 'hello', clientId: HOST, token: '', profile: baseProfile('Hijack', '#4f8fd6') }).error?.code,
    ).toBe('AUTH_FAILED');
    expect(
      core.handle(null, { t: 'hello', clientId: HOST, token: basToken, profile: baseProfile('Hijack', '#4f8fd6') }).error?.code,
    ).toBe('AUTH_FAILED');
    expect(
      core.handle(null, { t: 'hello', clientId: BAS, token: hostToken, profile: baseProfile('Spoof', '#4f8fd6') }).error?.code,
    ).toBe('AUTH_FAILED');

    expect(
      core.handle(null, {
        t: 'syncHostRoster',
        clientId: HOST,
        host: { id: HOST, profile: baseProfile('Hijack', '#d9a441') },
        guests: [],
      }).error?.code,
    ).toBe('AUTH_FAILED');
    expect(
      core.handle(null, {
        t: 'syncHostRoster',
        clientId: HOST,
        token: basToken,
        host: { id: HOST, profile: baseProfile('Hijack', '#d9a441') },
        guests: [],
      }).error?.code,
    ).toBe('AUTH_FAILED');

    expect(core.data.version).toBe(versionBefore);
    expect(core.data.players.find((p) => p.id === HOST)?.name).toBe('Anna');
    const snap = core.snapshot([HOST, BAS]) as unknown as Record<string, unknown>;
    expect('tokens' in snap).toBe(false);
    expect('recentActionIds' in snap).toBe(false);
  });

  it('blocks non-host attempts at every host-only command in lobby and playing phases', () => {
    const { core: lobby } = makeLobby();
    lobby.handle(HOST, { t: 'addGuest', profile: baseProfile('HostGuest', '#4f8fd6') });
    const hostGuestId = lobby.data.players.find((p) => p.name === 'HostGuest')!.id;
    const lobbyV = lobby.data.version;

    expect(lobby.handle(BAS, { t: 'setTable', table: lobby.data.table }).error?.code).toBe('NOT_HOST');
    expect(lobby.handle(BAS, { t: 'setLocation', location: 'Fake Bar' }).error?.code).toBe('NOT_HOST');
    expect(lobby.handle(BAS, { t: 'start' }).error?.code).toBe('NOT_HOST');
    expect(lobby.handle(BAS, { t: 'end' }).error?.code).toBe('NOT_HOST');
    expect(lobby.handle(BAS, { t: 'removePlayer', playerId: HOST }).error?.code).toBe('NOT_HOST');
    expect(lobby.handle(BAS, { t: 'removePlayer', playerId: hostGuestId }).error?.code).toBe('NOT_HOST');
    expect(
      lobby.handle(null, {
        t: 'syncHostRoster',
        clientId: BAS,
        host: { id: BAS, profile: baseProfile('Bas', '#c4473a') },
        guests: [],
      }).error?.code,
    ).toBe('NOT_HOST');
    expect(lobby.data.version).toBe(lobbyV);

    const { core } = makeStarted();
    core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
    const playV = core.data.version;

    expect(core.handle(BAS, { t: 'skip' }).error?.code).toBe('NOT_HOST');
    expect(core.handle(BAS, { t: 'undo' }).error?.code).toBe('NOT_HOST');
    expect(core.handle(BAS, { t: 'removePlayer', playerId: HOST }).error?.code).toBe('NOT_HOST');
    expect(core.handle(BAS, { t: 'setTable', table: core.data.table }).error?.code).toBe('NOT_HOST');
    expect(core.handle(BAS, { t: 'setLocation', location: 'Hijack' }).error?.code).toBe('NOT_HOST');
    expect(core.handle(BAS, { t: 'end' }).error?.code).toBe('NOT_HOST');
    expect(core.handle(HOST, { t: 'removePlayer', playerId: HOST }).error?.code).toBe('BAD_MESSAGE');
    expect(core.data.version).toBe(playV);
  });

  it('rejects unauthenticated and stranger clients on all post-hello messages', () => {
    const { core } = makeStarted();
    const msgs = [
      { t: 'addGuest', profile: baseProfile('G', '#5bb37a') },
      { t: 'setTable', table: core.data.table },
      { t: 'setLocation', location: 'Pub' },
      { t: 'start' },
      { t: 'action', action: { type: 'throw', dice: [5, 4] } },
      { t: 'skip' },
      { t: 'undo' },
      { t: 'removePlayer', playerId: BAS },
      { t: 'quit' },
      { t: 'end' },
      { t: 'dismiss', key: 'witch:1' },
      { t: 'throwFrame', frame: { throwId: 1, at: 0, dice: [[0, 0, 0, 0, 0, 0, 1000], null] } },
      { t: 'tableLive', live: { mode: 'hand' } },
      { t: 'resync' },
    ];
    for (const msg of msgs) {
      expect(core.handle(null, msg).error?.code).toBe('NOT_JOINED');
      expect(core.handle(STRANGER, msg).error?.code).toBe('NOT_JOINED');
    }
  });

  it('blocks out-of-turn actions, wrong-phase transitions, smuggled engine actions, and protocol mismatches', () => {
    const { core: lobby } = makeLobby();
    expect(lobby.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] } }).error?.code).toBe('WRONG_PHASE');
    expect(lobby.handle(HOST, { t: 'skip' }).error?.code).toBe('WRONG_PHASE');
    expect(lobby.handle(HOST, { t: 'undo' }).error?.code).toBe('WRONG_PHASE');
    expect(
      lobby.handle(null, {
        t: 'hello',
        clientId: CAS,
        profile: baseProfile('Cas', '#5bb37a'),
        protocol: ROOM_PROTOCOL_VERSION + 1,
      }).error?.code,
    ).toBe('VERSION_MISMATCH');
    expect(
      lobby.handle(null, {
        t: 'syncHostRoster',
        clientId: HOST,
        protocol: ROOM_PROTOCOL_VERSION - 1,
        host: null,
        guests: [],
      }).error?.code,
    ).toBe('VERSION_MISMATCH');

    const { core } = makeStarted();
    expect(core.handle(HOST, { t: 'start' }).error?.code).toBe('WRONG_PHASE');
    expect(
      core.handle(null, {
        t: 'syncHostRoster',
        clientId: HOST,
        token: core.data.tokens?.[HOST],
        host: null,
        guests: [],
      }).error?.code,
    ).toBe('WRONG_PHASE');
    expect(core.handle(HOST, { t: 'action', action: { type: 'startRound' } }).error?.code).toBe('WRONG_PHASE');

    expect(core.handle(BAS, { t: 'action', action: { type: 'throw', dice: [5, 4] } }).error?.code).toBe('NOT_YOUR_TURN');
    expect(core.handle(BAS, { t: 'action', action: { type: 'invalidThrow' } }).error?.code).toBe('NOT_YOUR_TURN');
    expect(core.handle(BAS, { t: 'action', action: { type: 'cockedThrow', cocked: [true, false] } }).error?.code).toBe(
      'NOT_YOUR_TURN',
    );
    expect(core.handle(BAS, { t: 'action', action: { type: 'stop' } }).error?.code).toBe('NOT_YOUR_TURN');

    const smuggled: unknown[] = [
      { type: 'addPlayer', id: 'evil', name: 'Evil' },
      { type: 'setSeatOrder', seatOrder: [BAS, HOST] },
      { type: 'skipTurn' },
      { type: 'leave', playerId: HOST },
      { type: 'rejoin', playerId: HOST },
      { type: 'quit', playerId: HOST },
      { type: '__proto__' },
      { type: 'constructor' },
    ];
    for (const act of smuggled) {
      expect(core.handle(HOST, { t: 'action', action: act as Action }).error?.code).toBe('BAD_MESSAGE');
    }

    core.handle(HOST, { t: 'skip' });
    expect(core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] } }).error?.code).toBe('NOT_YOUR_TURN');
    core.handle(HOST, { t: 'end' });
    expect(core.handle(HOST, { t: 'action', action: { type: 'throw', dice: [5, 4] } }).error?.code).toBe('WRONG_PHASE');
    expect(core.handle(HOST, { t: 'skip' }).error?.code).toBe('WRONG_PHASE');
    expect(core.handle(HOST, { t: 'undo' }).error?.code).toBe('WRONG_PHASE');
    expect(core.handle(HOST, { t: 'addGuest', profile: baseProfile('Late', '#5bb37a') }).error?.code).toBe('ROOM_ENDED');
    expect(core.handle(HOST, { t: 'end' }).error?.code).toBe('ROOM_ENDED');
  });

  it('prevents kicked clients from rejoining and rejects invalid claimSeatId targets', () => {
    const { core, basToken } = makeLobby();
    core.handle(BAS, { t: 'addGuest', profile: baseProfile('BasGuest', '#5bb37a') });
    const basGuestId = core.data.players.find((p) => p.name === 'BasGuest')!.id;

    expect(
      core.handle(null, { t: 'hello', clientId: CAS, profile: baseProfile('Cas', '#4f8fd6'), claimSeatId: HOST }).error?.code,
    ).toBe('SEAT_TAKEN');
    expect(
      core.handle(null, { t: 'hello', clientId: CAS, profile: baseProfile('Cas', '#4f8fd6'), claimSeatId: basGuestId }).error?.code,
    ).toBe('SEAT_TAKEN');
    expect(
      core.handle(null, { t: 'hello', clientId: CAS, profile: baseProfile('Cas', '#4f8fd6'), claimSeatId: 'missing-seat' }).error?.code,
    ).toBe('SEAT_TAKEN');

    core.handle(HOST, { t: 'removePlayer', playerId: BAS });
    expect(
      core.handle(null, { t: 'hello', clientId: BAS, token: basToken, profile: baseProfile('Bas', '#c4473a') }).error?.code,
    ).toBe('KICKED');
  });
});

describe('malformed and adversarial inputs', () => {
  it('sanitizes or rejects NaN, Infinity, -0, __proto__, and huge strings across parsers', () => {
    const protoPayload = JSON.parse('{"__proto__":{"polluted":true}}') as Record<string, unknown>;
    const huge = 'Z'.repeat(50_000);

    expect(parseThrowFrame(protoPayload)).toBeNull();
    expect(parseThrowFrame({ throwId: -0, at: 0, dice: [[0, 0, 0, 0, 0, 0, 1000], null] })).toBeNull();
    expect(parseThrowFrame({ throwId: 1, at: Number.NaN, dice: [[0, 0, 0, 0, 0, 0, 1000], null] })).toBeNull();
    expect(parseThrowFrame({ throwId: 1, at: Number.NEGATIVE_INFINITY, dice: [[0, 0, 0, 0, 0, 0, 1000], null] })).toBeNull();
    expect(parseThrowFrame({ throwId: 1, at: 0, dice: [[0, 0, 0, 0, 0, 0, Number.POSITIVE_INFINITY], null] })).toBeNull();
    const negZeroFrame = parseThrowFrame({ throwId: 1, at: -0, dice: [[-0, -0, -0, -0, -0, -0, 1000], null] });
    expect(negZeroFrame).not.toBeNull();

    expect(parseTableLive(protoPayload)).toBeNull();
    expect(parseTableLive({ mode: 'hand', splashPos: [Number.NaN, 0, 0] })).toBeNull();
    expect(parseTableLive({ mode: 'hand', splashPos: [Number.POSITIVE_INFINITY, 0, 0] })).toBeNull();
    expect(parseTableLive({ mode: 'hand', splashPos: [100.01, 0, 0] })).toBeNull();
    expect(parseTableLive({ mode: 'hand', splashPos: [-100.01, 0, 0] })).toBeNull();
    expect(parseTableLive({ mode: 'hand', inHand: [true, 'yes'] })).toBeNull();
    expect(parseTableLive({ mode: 'hand', selected: [1, 0] })).toBeNull();
    expect(parseTableLive({ mode: 'hand', aiming: 'true' })).toBeNull();
    expect(parseTableLive({ mode: huge })).toBeNull();
    const negZeroLive = parseTableLive({ mode: 'settled', splashPos: [-0, -0, -0] });
    expect(negZeroLive).toEqual({ mode: 'settled', splashPos: [-0, -0, -0] });

    const tableProto = JSON.parse(
      '{"shape":"round","diameter":null,"length":null,"width":null,"direction":"cw","seats":{"__proto__":0.5,"a":-0,"b":1.75,"c":-0.25,"d":"bad"}}',
    ) as Record<string, unknown>;
    const parsedTable = parseTable({
      ...tableProto,
      diameter: Number.NaN,
      length: Number.POSITIVE_INFINITY,
      width: Number.NEGATIVE_INFINITY,
      decalId: huge,
    });
    expect(parsedTable).not.toBeNull();
    expect(parsedTable?.diameter).toBe(100);
    expect(parsedTable?.length).toBe(160);
    expect(parsedTable?.width).toBe(90);
    expect(parsedTable?.decalId).toBeUndefined();
    expect(Object.is(parsedTable?.seats.a, 0)).toBe(true);
    expect(parsedTable?.seats.b).toBeCloseTo(0.75);
    expect(parsedTable?.seats.c).toBeCloseTo(0.75);
    expect('d' in (parsedTable?.seats ?? {})).toBe(false);
    expect(parseTable({ shape: 'hex', seats: {} })).toBeNull();

    const parsedProf = parseProfile({
      ...protoPayload,
      name: `   ${huge}   `,
      color: '#D9A441',
      diceStyle: 'standard',
      pipStyle: 'pips',
      profileId: `!@#${huge}`,
      coasterId: `../${huge}`,
      coasterShape: 'triangle',
      badges: ['__proto__', 'constructor', 'toString', 'iron-witch', 'unlucky-11', 'iron-witch', huge, ...Array(200).fill('bad')],
    });
    expect(parsedProf).not.toBeNull();
    expect(parsedProf?.name).toBe('Z'.repeat(16));
    expect(parsedProf?.color).toBe('#d9a441');
    expect(parsedProf?.profileId).toBe('Z'.repeat(64));
    expect(parsedProf?.coasterId).toBeUndefined();
    expect(parsedProf?.coasterShape).toBeUndefined();
    expect(parsedProf?.badges).toEqual(BADGE_IDS.filter((id) => id === 'unlucky-11' || id === 'iron-witch'));

    expect(parseTurnAction({ type: 'throw', dice: [Number.NaN, 1] })).toBeNull();
    expect(parseTurnAction({ type: 'throw', dice: [Number.POSITIVE_INFINITY, 1] })).toBeNull();
    expect(parseTurnAction({ type: 'throw', dice: [-0, 1] })).toBeNull();
    expect(parseTurnAction({ type: 'throw', dice: [1.5, 2] })).toBeNull();
    expect(parseTurnAction({ type: 'throw', dice: [1, 2], heldValue: Number.NaN })).toBeNull();

    expect(parseHistoryAction({ type: 'addPlayer', id: '../evil', name: 'A' })).toBeNull();
    expect(parseHistoryAction({ type: 'addPlayer', id: 'p1', name: '   ' })).toBeNull();
    expect(
      parseHistoryAction({
        type: 'setSeatOrder',
        seatOrder: Array.from({ length: MAX_ROOM_PLAYERS + 1 }, (_, i) => `p${i}`),
      }),
    ).toBeNull();
    expect(parseHistoryAction({ type: 'startRound', starterId: 'bad id!' })).toBeNull();
    expect(parseHistoryAction({ type: 'quit', playerId: 'a'.repeat(65) })).toBeNull();

    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });

  it('rejects malformed messages, bad actionIds, and invalid promote payloads', () => {
    const { core } = makeStarted();
    for (const raw of [null, undefined, 42, 'hello', [], {}]) {
      expect(core.handle(HOST, raw).error?.code).toBe('BAD_MESSAGE');
    }
    for (const badId of ['', 'a'.repeat(65), 'bad id', '../x', 123, null]) {
      expect(
        core.handle(HOST, {
          t: 'action',
          action: { type: 'throw', dice: [5, 4] },
          actionId: badId as unknown as string,
        }).error?.code,
      ).toBe('BAD_MESSAGE');
    }
    expect(core.handle(HOST, { t: 'dismiss', key: 'x'.repeat(65) }).error?.code).toBe('BAD_MESSAGE');

    const badPromoteLobby = RoomCore.promote({
      code: 'HXPR',
      hostClientId: HOST,
      phase: 'lobby',
      host: { id: 'p1', profile: baseProfile('Anna', '#d9a441') },
      table: baseTable(),
      actions: [{ type: 'addPlayer', id: 'p1', name: 'Anna' }],
    });
    expect('error' in badPromoteLobby).toBe(true);

    const badPromotePlay = RoomCore.promote({
      code: 'HXPR',
      hostClientId: HOST,
      phase: 'playing',
      host: { id: 'p1', profile: baseProfile('Anna', '#d9a441') },
      guests: [{ id: 'p2', profile: baseProfile('Bas', '#c4473a') }],
      table: baseTable(),
      actions: [
        { type: 'addPlayer', id: 'p1', name: 'Anna' },
        { type: 'addPlayer', id: 'p2', name: 'Bas' },
      ],
    });
    expect('error' in badPromotePlay).toBe(true);
  });

  it('handles prototype-key clientIds across hello, reconnect, seats, syncHostRoster, and promote', () => {
    const core = makeCore();
    const protoIds = ['constructor', 'toString', 'hasOwnProperty'] as const;
    const colors = ['#d9a441', '#c4473a', '#4f8fd6'] as const;
    const issued: Record<string, string> = {};

    for (let i = 0; i < protoIds.length; i++) {
      const id = protoIds[i]!;
      const joined = core.handle(null, {
        t: 'hello',
        clientId: id,
        profile: baseProfile(`P${i}`, colors[i]!),
      });
      expect(joined.welcome).toBe(true);
      expect(joined.changed).toBe(true);
      expect(typeof joined.token).toBe('string');
      expect(Object.hasOwn(core.data.tokens!, id)).toBe(true);
      expect(Object.hasOwn(core.data.table.seats, id)).toBe(true);
      expect(typeof core.data.table.seats[id]).toBe('number');
      expect(Number.isFinite(core.data.table.seats[id])).toBe(true);
      issued[id] = joined.token!;
    }

    const order = seatOrderOf(core.data.table, [...protoIds]);
    expect(order).toHaveLength(3);
    expect(new Set(order)).toEqual(new Set(protoIds));
    const nextSeat = freeSeat(core.data.table.seats, [...protoIds]);
    expect(typeof nextSeat).toBe('number');
    expect(Number.isFinite(nextSeat)).toBe(true);
    expect(nextSeat).toBeGreaterThanOrEqual(0);
    expect(nextSeat).toBeLessThan(1);

    for (let i = 0; i < protoIds.length; i++) {
      const id = protoIds[i]!;
      const badTok = core.handle(null, {
        t: 'hello',
        clientId: id,
        token: 'wrong-token',
        profile: baseProfile(`P${i}`, colors[i]!),
      });
      expect(badTok.error?.code).toBe('AUTH_FAILED');

      const missingTok = core.handle(null, {
        t: 'hello',
        clientId: id,
        profile: baseProfile(`P${i}`, colors[i]!),
      });
      expect(missingTok.error?.code).toBe('AUTH_FAILED');

      const ok = core.handle(null, {
        t: 'hello',
        clientId: id,
        token: issued[id],
        profile: baseProfile(`P${i}`, colors[i]!),
      });
      expect(ok.welcome).toBe(true);
      expect(ok.changed).toBe(false);
      expect(ok.token).toBe(issued[id]);
    }

    const syncCore = makeCore();
    const synced = syncCore.handle(null, {
      t: 'syncHostRoster',
      clientId: 'constructor',
      host: { id: 'constructor', profile: baseProfile('Host', '#d9a441') },
      guests: [{ id: 'toString', profile: baseProfile('Guest', '#c4473a') }],
    });
    expect(synced.welcome).toBe(true);
    expect(synced.changed).toBe(true);
    expect(typeof synced.token).toBe('string');
    expect(Object.hasOwn(syncCore.data.tokens!, 'constructor')).toBe(true);
    expect(typeof syncCore.data.table.seats.constructor).toBe('number');
    expect(typeof syncCore.data.table.seats.toString).toBe('number');

    expect(
      syncCore.handle(null, {
        t: 'syncHostRoster',
        clientId: 'constructor',
        token: 'bad-token',
        host: { id: 'constructor', profile: baseProfile('Host', '#d9a441') },
        guests: [{ id: 'toString', profile: baseProfile('Guest', '#c4473a') }],
      }).error?.code,
    ).toBe('AUTH_FAILED');

    const syncAgain = syncCore.handle(null, {
      t: 'syncHostRoster',
      clientId: 'constructor',
      token: synced.token,
      host: { id: 'constructor', profile: baseProfile('Host', '#d9a441') },
      guests: [{ id: 'toString', profile: baseProfile('Guest', '#c4473a') }],
    });
    expect(syncAgain.welcome).toBe(true);
    expect(syncAgain.changed).toBe(false);
    expect(syncAgain.token).toBe(synced.token);

    const promoted = RoomCore.promote(
      {
        code: 'HXPK',
        hostClientId: 'constructor',
        phase: 'lobby',
        host: { id: 'toString', profile: baseProfile('Host', '#d9a441') },
        guests: [{ id: 'hasOwnProperty', profile: baseProfile('Guest', '#c4473a') }],
        table: baseTable(),
      },
      { now: () => 10, newToken: () => 'tok-proto-host' },
    );
    expect('error' in promoted).toBe(false);
    if ('error' in promoted) return;
    expect(promoted.hostToken).toBe('tok-proto-host');
    expect(Object.hasOwn(promoted.data.tokens!, 'constructor')).toBe(true);
    expect(typeof promoted.data.table.seats.toString).toBe('number');
    expect(typeof promoted.data.table.seats.hasOwnProperty).toBe('number');

    const persisted = JSON.parse(JSON.stringify(promoted.data)) as RoomData;
    const restored = new RoomCore(persisted, { now: () => 20, newToken: () => 'tok-claim' });
    expect(
      restored.handle(null, {
        t: 'hello',
        clientId: 'constructor',
        token: 'wrong',
        profile: baseProfile('Host', '#d9a441'),
      }).error?.code,
    ).toBe('AUTH_FAILED');
    const claimed = restored.handle(null, {
      t: 'hello',
      clientId: 'propertyIsEnumerable',
      profile: baseProfile('Guest', '#4f8fd6'),
      claimSeatId: 'hasOwnProperty',
      inviteKey: restored.data.inviteKey,
    });
    expect(claimed.welcome).toBe(true);
    expect(claimed.token).toBe('tok-claim');
    expect(Object.hasOwn(restored.data.tokens!, 'propertyIsEnumerable')).toBe(true);
    expect(Object.prototype.constructor).toBe(Object);
  });

  it('starts and promotes playing rooms for prototype-key clientIds and preserves __proto__ seat angle', () => {
    const protoKeys = [
      'constructor',
      'toString',
      'hasOwnProperty',
      '__proto__',
      'isPrototypeOf',
      'propertyIsEnumerable',
    ] as const;

    for (const key of protoKeys) {
      const core = makeCore();
      const joinedHost = core.handle(null, {
        t: 'hello',
        clientId: key,
        profile: baseProfile('Host', '#d9a441'),
      });
      const joinedGuest = core.handle(null, {
        t: 'hello',
        clientId: 'normal-guest',
        profile: baseProfile('Guest', '#c4473a'),
      });
      expect(joinedHost.error).toBeUndefined();
      expect(joinedGuest.error).toBeUndefined();

      const started = core.handle(key, { t: 'start', starterId: key });
      expect(started.error).toBeUndefined();
      expect(core.data.phase).toBe('playing');

      const thrown = core.handle(key, { t: 'action', action: { type: 'throw', dice: [5, 4] } });
      expect(thrown.error).toBeUndefined();

      const promoted = RoomCore.promote(
        {
          code: 'HXPG',
          hostClientId: key,
          phase: 'playing',
          host: { id: key, profile: baseProfile('Host', '#d9a441') },
          guests: [{ id: 'normal-guest', profile: baseProfile('Guest', '#c4473a') }],
          table: baseTable(),
          actions: [
            { type: 'addPlayer', id: key, name: 'Host' },
            { type: 'addPlayer', id: 'normal-guest', name: 'Guest' },
            { type: 'setSeatOrder', seatOrder: [key, 'normal-guest'] },
            { type: 'startRound', starterId: key },
          ],
        },
        { now: () => 50, newToken: () => `tok-${key}` },
      );
      expect('error' in promoted).toBe(false);
    }

    const seatsInput = JSON.parse('{"__proto__":0.25,"guest-1":0.5}') as Record<string, number>;
    const parsed = parseTable({
      shape: 'round',
      diameter: 100,
      length: 160,
      width: 90,
      direction: 'cw',
      seats: seatsInput,
    });
    expect(parsed).not.toBeNull();
    expect(Object.hasOwn(parsed!.seats, '__proto__')).toBe(true);
    expect(Object.getOwnPropertyDescriptor(parsed!.seats, '__proto__')?.value).toBe(0.25);
    expect(parsed!.seats['guest-1']).toBe(0.5);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });
});

describe('coasterPhoto 38000-char boundary', () => {
  it('accepts exact 38000-char webp/jpeg/png data URLs and strips 38001-char or non-image payloads', () => {
    for (const mime of ['webp', 'jpeg', 'png'] as const) {
      const exact = makePhoto(38_000, mime);
      expect(exact.length).toBe(38_000);
      const ok = parseProfile({ ...baseProfile('Anna', '#d9a441'), coasterPhoto: exact });
      expect(ok?.coasterPhoto).toBe(exact);

      const over = makePhoto(38_001, mime);
      expect(over.length).toBe(38_001);
      const stripped = parseProfile({ ...baseProfile('Anna', '#d9a441'), coasterPhoto: over });
      expect(stripped?.coasterPhoto).toBeUndefined();
    }

    const rejected = [
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:image/gif;base64,R0lGODlhAQABAAAAACw=',
      'javascript:alert(1)',
      'data:image/webp;base64,AAAA\nBBBB',
      'data:image/webp;base64,AAAA BBBB',
    ];
    for (const bad of rejected) {
      expect(parseProfile({ ...baseProfile('Anna', '#d9a441'), coasterPhoto: bad })?.coasterPhoto).toBeUndefined();
    }

    const core = makeCore();
    const exactPhoto = makePhoto(38_000, 'webp');
    const overPhoto = makePhoto(38_001, 'webp');
    core.handle(null, { t: 'hello', clientId: HOST, profile: { ...baseProfile('Anna', '#d9a441'), coasterPhoto: exactPhoto } });
    core.handle(null, { t: 'hello', clientId: BAS, profile: { ...baseProfile('Bas', '#c4473a'), coasterPhoto: overPhoto } });
    expect(core.data.players.find((p) => p.id === HOST)?.coasterPhoto).toBe(exactPhoto);
    expect(core.data.players.find((p) => p.id === BAS)?.coasterPhoto).toBeUndefined();
  });
});

describe('recentActionIds 64-ID wraparound and eviction', () => {
  it('deduplicates within the 64-ID window, isolates by clientId, and evicts the oldest ID on the 65th action', () => {
    const { core } = makeStarted();

    const stepTurn = (id: string, action: Action, actionId: string) =>
      core.handle(id, { t: 'action', action, actionId });

    let count = 0;
    const playSequence = (targetCount: number) => {
      while (count < targetCount) {
        if (!core.game.round) {
          const r = stepTurn(HOST, { type: 'startRound' }, `act-${count}`);
          expect(r.changed).toBe(true);
          count += 1;
          continue;
        }
        const cur = core.game.round.turn.playerId;
        const turn = core.game.round.turn;
        const act: Action =
          turn.countedThrows < 2
            ? { type: 'throw', dice: turn.countedThrows === 0 ? [5, 4] : [6, 2] }
            : { type: 'stop' };
        const r = stepTurn(cur, act, `act-${count}`);
        expect(r.changed).toBe(true);
        count += 1;
      }
    };

    playSequence(64);
    expect(core.data.recentActionIds).toHaveLength(64);

    const vAt64 = core.data.version;
    const lenAt64 = core.data.actions.length;
    const firstKey = core.data.recentActionIds![0]!;
    const lastKey = core.data.recentActionIds![63]!;
    const [firstOwner, firstId] = firstKey.split(':') as [string, string];
    const [lastOwner, lastId] = lastKey.split(':') as [string, string];

    expect(stepTurn(firstOwner, { type: 'throw', dice: [4, 1] }, firstId)).toEqual({ changed: false });
    expect(stepTurn(lastOwner, { type: 'throw', dice: [4, 1] }, lastId)).toEqual({ changed: false });
    expect(core.data.version).toBe(vAt64);
    expect(core.data.actions).toHaveLength(lenAt64);

    const activeNow = core.game.round ? core.game.round.turn.playerId : HOST;
    const otherOwner = firstOwner === HOST ? BAS : HOST;
    if (activeNow === otherOwner && core.game.round) {
      const crossClient = stepTurn(otherOwner, { type: 'throw', dice: [4, 1] }, firstId);
      expect(crossClient.changed).toBe(true);
    } else {
      playSequence(65);
    }

    expect(core.data.recentActionIds).toHaveLength(64);
    expect(core.data.recentActionIds?.includes(firstKey)).toBe(false);

    while (!core.game.round || core.game.round.turn.playerId !== firstOwner || core.game.round.turn.countedThrows >= 2) {
      playSequence(count + 1);
    }
    const replayedEvicted = stepTurn(firstOwner, { type: 'throw', dice: [5, 3] }, firstId);
    expect(replayedEvicted.changed).toBe(true);
    expect(core.data.recentActionIds).toHaveLength(64);
    expect(core.data.recentActionIds?.at(-1)).toBe(firstKey);
  });
});

describe('100-round storage split and hydrate fidelity', () => {
  it('preserves full room and engine state across 100 rounds of splitRoomForStorage and hydrateRoomFromStorage', async () => {
    const UrlCtor = (globalThis as unknown as { URL: new (input: string, base: string) => { href: string } }).URL;
    const metaUrl = (import.meta as unknown as { url: string }).url;
    const helpersUrl = new UrlCtor('../../../apps/worker/src/helpers.ts', metaUrl).href;
    const { splitRoomForStorage, hydrateRoomFromStorage } = (await import(helpersUrl)) as {
      splitRoomForStorage: (data: RoomData) => { room: RoomData; coasters: Record<string, string> };
      hydrateRoomFromStorage: (room: RoomData, coasters: Record<string, string> | undefined) => RoomData;
    };

    const photoHost = makePhoto(1024, 'webp');
    const photoBas = makePhoto(1024, 'jpeg');
    const photoGuest = makePhoto(1024, 'png');

    const core = makeCore();
    core.handle(null, {
      t: 'hello',
      clientId: HOST,
      profile: { ...baseProfile('Anna', '#d9a441'), coasterPhoto: photoHost, badges: ['unlucky-11', 'high-roller'] },
    });
    core.handle(null, {
      t: 'hello',
      clientId: BAS,
      profile: { ...baseProfile('Bas', '#c4473a'), coasterPhoto: photoBas, badges: ['lucky-32'] },
    });
    core.handle(HOST, {
      t: 'addGuest',
      profile: { ...baseProfile('Guest', '#4f8fd6'), coasterPhoto: photoGuest },
    });
    const guestId = core.data.players.find((p) => p.guest)!.id;
    core.handle(HOST, { t: 'setTable', table: baseTable({ [HOST]: 0, [BAS]: 0.33, [guestId]: 0.66 }) });
    core.handle(HOST, { t: 'start', starterId: HOST });

    const dicePlan: Array<[1 | 2 | 3 | 4 | 5 | 6, 1 | 2 | 3 | 4 | 5 | 6]> = [
      [5, 4],
      [6, 2],
      [4, 3],
      [6, 3],
      [5, 2],
      [6, 4],
    ];

    for (let round = 1; round <= 100; round++) {
      if (round === 50) {
        const rem = core.handle(HOST, { t: 'removePlayer', playerId: guestId });
        expect(rem.changed).toBe(true);
      }
      if (round === 75) {
        const joined = core.handle(null, {
          t: 'hello',
          clientId: CAS,
          profile: { ...baseProfile('Cas', '#5bb37a'), coasterPhoto: photoGuest },
        });
        expect(joined.changed).toBe(true);
      }

      while (core.game.round) {
        const cur = core.game.round.turn.playerId;
        const owner = core.data.players.find((p) => p.id === cur)!.ownerId;
        const d1 = dicePlan[(round + cur.length) % dicePlan.length]!;
        const d2 = dicePlan[(round + cur.length + 1) % dicePlan.length]!;
        expect(core.handle(owner, { t: 'action', action: { type: 'throw', dice: d1 } }).changed).toBe(true);
        expect(core.handle(owner, { t: 'action', action: { type: 'throw', dice: d2 } }).changed).toBe(true);
        expect(core.handle(owner, { t: 'action', action: { type: 'stop' } }).changed).toBe(true);
      }

      expect(core.game.completedRounds).toBe(round);

      if (round % 10 === 0) {
        const { room, coasters } = splitRoomForStorage(core.data);
        for (const p of room.players) {
          expect(p.coasterPhoto).toBeUndefined();
        }
        const activeIds = core.data.players.filter((p) => !p.left && p.coasterPhoto).map((p) => p.id);
        expect(Object.keys(coasters).sort()).toEqual(activeIds.sort());
        if (round >= 50) {
          expect(coasters[guestId]).toBeUndefined();
        }

        const persistedRoom = JSON.parse(JSON.stringify(room)) as RoomData;
        const persistedCoasters = JSON.parse(JSON.stringify(coasters)) as Record<string, string>;
        const hydrated = hydrateRoomFromStorage(persistedRoom, persistedCoasters);
        const restored = new RoomCore(hydrated);

        expect(restored.data).toEqual(core.data);
        expect(restored.game).toEqual(core.game);
        expect(restored.snapshot([HOST, BAS])).toEqual(core.snapshot([HOST, BAS]));
      }

      if (round < 100) {
        expect(core.handle(HOST, { t: 'action', action: { type: 'startRound' } }).changed).toBe(true);
      }
    }

    expect(core.game.completedRounds).toBe(100);
    expect(core.data.players.find((p) => p.id === HOST)?.coasterPhoto).toBe(photoHost);
    expect(core.data.players.find((p) => p.id === BAS)?.coasterPhoto).toBe(photoBas);
    expect(core.data.players.find((p) => p.id === guestId)?.coasterPhoto).toBeUndefined();
    expect(core.data.players.find((p) => p.id === CAS)?.coasterPhoto).toBe(photoGuest);
  });
});
