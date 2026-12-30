import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Profile, TableConfig } from '../src/lib/types.ts';

const idbMemory = new Map<string, unknown>();
let idbShouldThrow = false;

vi.mock('idb-keyval', () => ({
  get: async (key: string) => {
    if (idbShouldThrow) throw new Error('IDB blocked');
    return idbMemory.get(key);
  },
  set: async (key: string, val: unknown) => {
    if (idbShouldThrow) throw new Error('IDB blocked');
    idbMemory.set(key, val);
  },
  del: async (key: string) => {
    if (idbShouldThrow) throw new Error('IDB blocked');
    idbMemory.delete(key);
  },
}));

import { MAX_PAUSED_GAMES, useGame } from '../src/store/game.ts';
import { useHistory } from '../src/store/history.ts';

const p1: Profile = { id: 'p1', name: 'Anna', color: '#e9a84c', diceStyle: 'standard', pipStyle: 'pips', createdAt: 1 };
const p2: Profile = { id: 'p2', name: 'Bram', color: '#4f7d8f', diceStyle: 'standard', pipStyle: 'pips', createdAt: 2 };
const table: TableConfig = {
  id: 't1',
  name: 'Bar',
  shape: 'round',
  diameter: 100,
  length: 160,
  width: 90,
  seats: { p1: 0, p2: 0.5 },
  direction: 'cw',
  updatedAt: 1,
};

describe('paused local games store', () => {
  beforeEach(() => {
    idbMemory.clear();
    idbShouldThrow = false;
    useGame.setState({ record: null, pausedGames: [], state: null, events: [], lastEvents: [], seq: 0 });
    useHistory.setState({ entries: [], playerAliases: {}, loaded: true });
  });

  it('migrates legacy currentGame into pausedGames on load', async () => {
    useGame.getState().start([p1, p2], table, 'De Kroeg');
    const legacy = useGame.getState().record!;
    idbMemory.clear();
    idbMemory.set('currentGame', legacy);
    useGame.setState({ record: null, pausedGames: [], state: null, events: [], lastEvents: [], seq: 0 });

    await useGame.getState().load();
    expect(useGame.getState().pausedGames).toHaveLength(1);
    expect(useGame.getState().pausedGames[0]?.id).toBe(legacy.id);
    expect(idbMemory.has('currentGame')).toBe(false);
  });

  it('caps pausedGames at MAX_PAUSED_GAMES', () => {
    for (let i = 0; i < MAX_PAUSED_GAMES + 2; i++) {
      useGame.getState().start([p1, p2], table, `Loc ${i}`);
      useGame.getState().pauseCurrent();
    }
    expect(useGame.getState().pausedGames).toHaveLength(MAX_PAUSED_GAMES);
    expect(useGame.getState().record).toBeNull();
  });

  it('supports resume, discard, and endAndSaveGame', () => {
    useGame.getState().start([p1, p2], table, 'First');
    const firstId = useGame.getState().record!.id;
    useGame.getState().pauseCurrent();

    useGame.getState().start([p1, p2], table, 'Second');
    const secondId = useGame.getState().record!.id;
    useGame.getState().pauseCurrent();

    expect(useGame.getState().resumeGame(firstId)).toBe(true);
    expect(useGame.getState().record?.id).toBe(firstId);

    const savedId = useGame.getState().endAndSaveGame(firstId, [p1, p2]);
    expect(savedId).toBe(firstId);
    expect(useHistory.getState().entries.some((e) => e.id === firstId)).toBe(true);
    expect(useGame.getState().pausedGames.map((g) => g.id)).toEqual([secondId]);

    useGame.getState().discardGame(secondId);
    expect(useGame.getState().pausedGames).toHaveLength(0);
  });

  it('filters null pausedGames entries before merging legacy currentGame and accepts array seats', async () => {
    const now = Date.now();
    const validRecord = {
      id: 'pg-ok',
      startedAt: now - 15000,
      updatedAt: now - 5000,
      profileIds: ['p1', 'p2'],
      table: { id: 't1', name: 'Oak', shape: 'round', seats: [{ playerId: 'p1', angle: 0 }, { playerId: 'p2', angle: Math.PI }] },
      actions: [
        { type: 'addPlayer', id: 'p1', name: 'Anna' },
        { type: 'addPlayer', id: 'p2', name: 'Bram' },
        { type: 'setSeatOrder', seatOrder: ['p1', 'p2'] },
        { type: 'startRound', starterId: 'p1' },
        { type: 'throw', dice: [5, 3] },
      ],
    };
    const legacyRecord = {
      ...validRecord,
      id: 'pg-legacy',
      updatedAt: now - 1000,
    };
    idbMemory.set('pausedGames', [null, 'corrupt', { id: '' }, validRecord]);
    idbMemory.set('currentGame', legacyRecord);
    useGame.setState({ record: null, pausedGames: [], loaded: false, state: null, events: [], lastEvents: [], seq: 0 });

    await useGame.getState().load();

    const state = useGame.getState();
    expect(state.loaded).toBe(true);
    expect(state.pausedGames.map((g) => g.id)).toEqual(['pg-legacy', 'pg-ok']);
    expect(idbMemory.has('currentGame')).toBe(false);
    expect((idbMemory.get('pausedGames') as { id: string }[]).map((g) => g.id)).toEqual(['pg-legacy', 'pg-ok']);
  });

  it('reaches loaded true and deletes corrupt legacy currentGame and non-array pausedGames', async () => {
    idbMemory.set('pausedGames', 'not-an-array');
    idbMemory.set('currentGame', { broken: true });
    useGame.setState({ record: null, pausedGames: [], loaded: false, state: null, events: [], lastEvents: [], seq: 0 });

    await useGame.getState().load();

    const state = useGame.getState();
    expect(state.loaded).toBe(true);
    expect(state.pausedGames).toEqual([]);
    expect(idbMemory.has('currentGame')).toBe(false);
    expect(idbMemory.has('pausedGames')).toBe(false);
  });

  it('preserves valid legacy currentGame when 5 corrupt-action pausedGames have newer timestamps and handles non-numeric updatedAt', async () => {
    const validActions = [
      { type: 'addPlayer', id: 'p1', name: 'Anna' },
      { type: 'addPlayer', id: 'p2', name: 'Bram' },
      { type: 'setSeatOrder', seatOrder: ['p1', 'p2'] },
      { type: 'startRound', starterId: 'p1' },
      { type: 'throw', dice: [4, 2] },
    ];
    const corrupt = Array.from({ length: MAX_PAUSED_GAMES }, (_, i) => ({
      id: `corrupt-${i}`,
      startedAt: 1000,
      updatedAt: 9_000_000_000_000 + i,
      profileIds: ['p1', 'p2'],
      table,
      actions: [{ type: 'throw', dice: [9, 9] }],
    }));
    const validLegacy = {
      id: 'valid-legacy',
      startedAt: 1000,
      updatedAt: 2000,
      profileIds: ['p1', 'p2'],
      table,
      actions: validActions,
    };
    const badTimestampRecord = {
      id: 'bad-ts',
      startedAt: 'not-a-number',
      updatedAt: 'also-bad',
      profileIds: ['p1', 'p2'],
      table,
      actions: validActions,
    };

    idbMemory.set('pausedGames', [...corrupt, badTimestampRecord]);
    idbMemory.set('currentGame', validLegacy);
    useGame.setState({ record: null, pausedGames: [], loaded: false, state: null, events: [], lastEvents: [], seq: 0 });

    await useGame.getState().load();

    const state = useGame.getState();
    expect(state.loaded).toBe(true);
    expect(state.pausedGames.map((g) => g.id)).toEqual(['valid-legacy', 'bad-ts']);
    expect(idbMemory.has('currentGame')).toBe(false);
  });

  it('resolves with loaded true and empty list when idbGet rejects', async () => {
    idbShouldThrow = true;
    useGame.setState({ record: null, pausedGames: [], loaded: false, state: null, events: [], lastEvents: [], seq: 0 });

    await useGame.getState().load();

    const state = useGame.getState();
    expect(state.loaded).toBe(true);
    expect(state.pausedGames).toEqual([]);
  });
});

