import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '@hexxen/engine';

const mockDb = new Map<string, unknown>();
const deferredResolvers: Array<() => void> = [];

vi.mock('idb-keyval', () => ({
  get: vi.fn((key: string) => new Promise((resolve) => {
    deferredResolvers.push(() => resolve(mockDb.get(key)));
  })),
  set: vi.fn(async (key: string, value: unknown) => {
    mockDb.set(key, value);
  }),
}));

import { buildEntry, resetHistoryPendingForTest, useHistory } from '../src/store/history.ts';

const players = [
  { id: 'a', name: 'Anna', color: '#e05a47' },
  { id: 'b', name: 'Bas', color: '#4fa3e0' },
  { id: 'c', name: 'Cas', color: '#6cc07a' },
];

beforeEach(() => {
  mockDb.clear();
  deferredResolvers.length = 0;
  resetHistoryPendingForTest();
  useHistory.setState({ entries: [], playerAliases: {}, loaded: false });
});

describe('buildEntry', () => {
  it('keeps a player who left the game in the results', () => {
    const actions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'Anna' },
      { type: 'addPlayer', id: 'b', name: 'Bas' },
      { type: 'addPlayer', id: 'c', name: 'Cas' },
      { type: 'setSeatOrder', seatOrder: ['a', 'b', 'c'] },
      { type: 'startRound', starterId: 'a' },
      { type: 'throw', dice: [4, 2] },
      { type: 'stop' },
      { type: 'quit', playerId: 'c' },
      { type: 'throw', dice: [5, 3] },
      { type: 'stop' },
    ];
    const entry = buildEntry('g1', 'online', 0, players, actions);
    expect(entry?.players.map((p) => p.id).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('useHistory startup load race', () => {
  it('merges pre-load add, update, remove, and setAlias mutations when load resolves', async () => {
    const baseActions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'Anna' },
      { type: 'addPlayer', id: 'b', name: 'Bas' },
      { type: 'setSeatOrder', seatOrder: ['a', 'b'] },
      { type: 'startRound', starterId: 'a' },
      { type: 'throw', dice: [4, 2] },
      { type: 'stop' },
    ];
    const existingKeep = buildEntry('old-keep', 'local', 1, players.slice(0, 2), baseActions, 'Old Pub')!;
    const existingDel = buildEntry('old-del', 'local', 2, players.slice(0, 2), baseActions)!;
    const earlyAdd = buildEntry('new-early', 'local', 3, players.slice(0, 2), baseActions, 'Bar Now')!;
    mockDb.set('history', [existingKeep, existingDel]);
    mockDb.set('playerAliases', { oldA: 'canonA' });

    const p1 = useHistory.getState().load();
    const p2 = useHistory.getState().load();
    expect(p1).toBe(p2);

    useHistory.getState().add(earlyAdd);
    useHistory.getState().update('old-keep', { location: 'Updated Pub' });
    useHistory.getState().remove('old-del');
    useHistory.getState().setAlias('aliasX', 'canonX');

    while (deferredResolvers.length > 0) {
      deferredResolvers.shift()?.();
    }
    await p1;

    const st = useHistory.getState();
    expect(st.loaded).toBe(true);
    expect(st.entries.map((e) => e.id)).toEqual(['new-early', 'old-keep']);
    expect(st.entries.find((e) => e.id === 'old-keep')?.location).toBe('Updated Pub');
    expect(st.playerAliases).toEqual({ oldA: 'canonA', aliasX: 'canonX' });
    expect((mockDb.get('history') as { id: string }[]).map((e) => e.id)).toEqual(['new-early', 'old-keep']);
    expect(mockDb.get('playerAliases')).toEqual({ oldA: 'canonA', aliasX: 'canonX' });
  });

  it('batches multiple aliases into one store update and one idbSet call', async () => {
    const idb = await import('idb-keyval');
    const setSpy = vi.mocked(idb.set);
    setSpy.mockClear();
    useHistory.setState({ loaded: true, playerAliases: { a: 'target' } });
    useHistory.getState().setAliases([
      ['b', 'target'],
      ['c', 'target'],
      ['target', 'target'],
    ]);
    expect(useHistory.getState().playerAliases).toEqual({ a: 'target', b: 'target', c: 'target' });
    expect(setSpy).toHaveBeenCalledTimes(1);
  });

  it('skips null and partial history elements and sanitizes corrupt playerAliases without blocking loaded', async () => {
    const idb = await import('idb-keyval');
    const setSpy = vi.mocked(idb.set);
    setSpy.mockClear();

    const baseActions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'Anna' },
      { type: 'addPlayer', id: 'b', name: 'Bas' },
      { type: 'setSeatOrder', seatOrder: ['a', 'b'] },
      { type: 'startRound', starterId: 'a' },
      { type: 'throw', dice: [4, 2] },
      { type: 'stop' },
    ];
    const validEntry = buildEntry('valid-1', 'local', 10, players.slice(0, 2), baseActions)!;
    mockDb.set('history', [null, { id: 'partial-only' }, { id: '', players: [], actions: [] }, 'bad', validEntry]);
    mockDb.set('playerAliases', 'not-an-object');

    const p = useHistory.getState().load();
    while (deferredResolvers.length > 0) {
      deferredResolvers.shift()?.();
    }
    await p;

    const st = useHistory.getState();
    expect(st.loaded).toBe(true);
    expect(st.entries.map((e) => e.id)).toEqual(['valid-1']);
    expect(st.playerAliases).toEqual({});
    expect(setSpy).not.toHaveBeenCalled();
  });

  it('keeps only non-empty string alias values when playerAliases has mixed types', async () => {
    mockDb.set('history', []);
    mockDb.set('playerAliases', { a: 'canonA', badNum: 123, badEmpty: '', badNull: null });

    const p = useHistory.getState().load();
    while (deferredResolvers.length > 0) {
      deferredResolvers.shift()?.();
    }
    await p;

    expect(useHistory.getState().loaded).toBe(true);
    expect(useHistory.getState().playerAliases).toEqual({ a: 'canonA' });
  });

  it('sanitizes corrupt entry.players, guards prototype-key alias targets, and ignores removeAlias on inherited keys', async () => {
    const idb = await import('idb-keyval');
    const setSpy = vi.mocked(idb.set);
    setSpy.mockClear();

    const { aggregatePlayers, resolvePlayerKey } = await import('../src/store/stats.ts');
    const { computeProfileBadgesFromHistory } = await import('../src/store/badges.ts');

    mockDb.set('history', [
      { id: 'c1', mode: 'online', startedAt: 1000, endedAt: 2000, rounds: 1, players: [null, 42, {}], actions: [] },
    ]);
    mockDb.set('playerAliases', { 'name:alice': 'valueOf' });

    const p = useHistory.getState().load();
    while (deferredResolvers.length > 0) {
      deferredResolvers.shift()?.();
    }
    await p;

    const st = useHistory.getState();
    expect(st.loaded).toBe(true);
    expect(st.entries[0]?.players).toEqual([]);
    expect(() => aggregatePlayers(st.entries, st.playerAliases)).not.toThrow();
    expect(() =>
      computeProfileBadgesFromHistory(
        st.entries,
        [{ id: 'p1', name: 'Alice', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips', createdAt: 1 }],
        st.playerAliases,
      ),
    ).not.toThrow();

    const resolved = resolvePlayerKey({ id: 'p1', name: 'Alice', color: '#d9a441' }, 'local', st.playerAliases);
    expect(typeof resolved).toBe('string');
    expect(resolved).toBe('valueOf');

    useHistory.setState({ playerAliases: {}, loaded: true });
    setSpy.mockClear();
    useHistory.getState().removeAlias('toString');
    expect(setSpy).not.toHaveBeenCalled();
  });
});

