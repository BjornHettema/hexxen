import { describe, expect, it } from 'vitest';
import { RoomCore, freeSeat, seatOrderOf, type ProfileSpec } from '../src/index.ts';

const profile = (name: string, color: string): ProfileSpec => ({ name, color, diceStyle: 'standard', pipStyle: 'pips' });
const HOST = 'host-client-1';
const BAS = 'bas-client-22';
const CAS = 'cas-client-333';

function room() {
  let id = 0;
  const core = new RoomCore(RoomCore.create('HXKB', 0), { now: () => 1, random: () => 0, newId: () => `g${++id}` });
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

  it('reconnecting with the same client id keeps the player', () => {
    const core = room();
    const r = core.handle(null, { t: 'hello', clientId: BAS, profile: profile('Bas', '#c4473a') });
    expect(r.welcome).toBe(true);
    expect(core.data.players).toHaveLength(2);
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
