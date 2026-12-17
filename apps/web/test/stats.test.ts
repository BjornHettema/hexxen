import { describe, expect, it } from 'vitest';
import type { Action } from '@hexxen/engine';
import type { HistoryEntry, PlayerSummary } from '../src/lib/types.ts';
import {
  aggregatePlayers,
  buildResolutionContext,
  computeLocationStats,
  computeRecords,
  filterEntries,
  getTurnCounts,
  resolvePlayerKey,
} from '../src/store/stats.ts';

function player(overrides: Partial<PlayerSummary> & { id: string; name: string }): PlayerSummary {
  return {
    color: '#d4882a',
    sips: 0,
    lowest: 0,
    witch: 0,
    twentyOnes: 0,
    cowards: 0,
    ...overrides,
  };
}

function entry(overrides: Partial<HistoryEntry> & { id: string; players: PlayerSummary[] }): HistoryEntry {
  return {
    startedAt: 1_700_000_000_000,
    endedAt: 1_700_000_600_000,
    mode: 'local',
    rounds: 3,
    actions: [],
    ...overrides,
  };
}

function twoPlayerRoundActions(): Action[] {
  return [
    { type: 'addPlayer', id: 'a', name: 'Anna' },
    { type: 'addPlayer', id: 'b', name: 'Bas' },
    { type: 'setSeatOrder', seatOrder: ['a', 'b'] },
    { type: 'startRound', starterId: 'a' },
    { type: 'throw', dice: [5, 4] },
    { type: 'stop' },
    { type: 'throw', dice: [6, 3] },
    { type: 'throw', dice: [6, 4] },
    { type: 'stop' },
  ];
}

describe('4-tier player resolution', () => {
  it('enforces priority: playerAliases > profileId > non-guest clientId > normalized name', () => {
    const pWithAll = player({ id: 'client-1', name: 'Anna', profileId: 'prof-1' });
    expect(resolvePlayerKey(pWithAll, 'online', { 'profile:prof-1': 'canonical-x' })).toBe('canonical-x');
    expect(resolvePlayerKey(pWithAll, 'online', {})).toBe('profile:prof-1');

    const pClient = player({ id: 'client-1', name: 'Anna' });
    expect(resolvePlayerKey(pClient, 'online', {})).toBe('client:client-1');

    const pGuest = player({ id: 'guest-abc', name: '  Anna  ' });
    expect(resolvePlayerKey(pGuest, 'online', {})).toBe('name:anna');

    const pLocalLegacy = player({ id: 'local-1', name: 'ANNA' });
    expect(resolvePlayerKey(pLocalLegacy, 'local', {})).toBe('name:anna');
  });

  it('unifies local and online games with matching profileId across renames and keeps same-name different profileId separate', () => {
    const entries: HistoryEntry[] = [
      entry({
        id: 'g1',
        mode: 'local',
        endedAt: 1000,
        players: [
          player({ id: 'loc-1', name: 'Anna', profileId: 'pid-anna', sips: 4 }),
          player({ id: 'loc-2', name: 'Anna', profileId: 'pid-anna-2', sips: 2 }),
        ],
      }),
      entry({
        id: 'g2',
        mode: 'online',
        endedAt: 2000,
        players: [
          player({ id: 'client-99', name: 'Anne', profileId: 'pid-anna', sips: 6 }),
        ],
      }),
    ];

    const totals = aggregatePlayers(entries);
    expect(totals).toHaveLength(2);
    const anna1 = totals.find((t) => t.key === 'profile:pid-anna');
    const anna2 = totals.find((t) => t.key === 'profile:pid-anna-2');
    expect(anna1?.name).toBe('Anne');
    expect(anna1?.games).toBe(2);
    expect(anna1?.sips).toBe(10);
    expect(anna2?.games).toBe(1);
    expect(anna2?.sips).toBe(2);
  });

  it('links legacy online clientId to unique profileId and blocks linking when clientId has conflicting profileIds', () => {
    const unconflictedEntries: HistoryEntry[] = [
      entry({
        id: 'g1',
        mode: 'online',
        players: [player({ id: 'client-a', name: 'Bas', profileId: 'pid-bas', sips: 3 })],
      }),
      entry({
        id: 'g2',
        mode: 'online',
        players: [player({ id: 'client-a', name: 'Bastian', sips: 5 })],
      }),
    ];
    const unconflicted = aggregatePlayers(unconflictedEntries);
    expect(unconflicted).toHaveLength(1);
    expect(unconflicted[0]?.key).toBe('profile:pid-bas');
    expect(unconflicted[0]?.sips).toBe(8);

    const conflictedEntries: HistoryEntry[] = [
      entry({
        id: 'c1',
        mode: 'online',
        players: [player({ id: 'shared-phone', name: 'Anna', profileId: 'pid-anna', sips: 2 })],
      }),
      entry({
        id: 'c2',
        mode: 'online',
        players: [player({ id: 'shared-phone', name: 'Bas', profileId: 'pid-bas', sips: 4 })],
      }),
      entry({
        id: 'c3',
        mode: 'online',
        players: [player({ id: 'shared-phone', name: 'Cas', sips: 1 })],
      }),
    ];
    const ctx = buildResolutionContext(conflictedEntries);
    expect(resolvePlayerKey(player({ id: 'shared-phone', name: 'Cas' }), 'online', {}, ctx)).toBe('name:cas');
    const conflicted = aggregatePlayers(conflictedEntries);
    expect(conflicted).toHaveLength(3);
  });

  it('merges guest and legacy entries when aliased via playerAliases', () => {
    const entries: HistoryEntry[] = [
      entry({
        id: 'g1',
        mode: 'local',
        endedAt: 1000,
        players: [player({ id: 'loc-1', name: 'Bjorn', profileId: 'pid-bjorn', sips: 5 })],
      }),
      entry({
        id: 'g2',
        mode: 'online',
        endedAt: 2000,
        players: [player({ id: 'guest-1', name: 'B.', sips: 3 })],
      }),
    ];
    const totals = aggregatePlayers(entries, { 'name:b.': 'profile:pid-bjorn' });
    expect(totals).toHaveLength(1);
    expect(totals[0]?.games).toBe(2);
    expect(totals[0]?.sips).toBe(8);
  });
});

describe('aggregatePlayers and cowardRate', () => {
  it('computes all 7 totals and derives exact turn counts via cached replay(entry.actions)', () => {
    const actions = twoPlayerRoundActions();
    const e1 = entry({
      id: 'g1',
      rounds: 1,
      actions,
      players: [
        player({ id: 'a', name: 'Anna', sips: 3, lowest: 1, witch: 1, twentyOnes: 2, cowards: 1 }),
        player({ id: 'b', name: 'Bas', sips: 1, lowest: 0, witch: 0, twentyOnes: 0, cowards: 0 }),
      ],
    });
    const e2 = entry({
      id: 'g2',
      rounds: 2,
      actions: [],
      players: [
        player({ id: 'a', name: 'Anna', sips: 5, lowest: 1, witch: 0, twentyOnes: 1, cowards: 0 }),
      ],
    });
    const aborted = entry({
      id: 'g0',
      rounds: 0,
      players: [player({ id: 'a', name: 'Anna', sips: 9 })],
    });

    const turnsFirst = getTurnCounts(e1);
    const turnsCached = getTurnCounts(e1);
    expect(turnsCached).toBe(turnsFirst);
    expect(turnsFirst.get('a')).toBe(1);
    expect(turnsFirst.get('b')).toBe(1);

    const totals = aggregatePlayers([e1, e2, aborted]);
    const anna = totals.find((t) => t.name === 'Anna')!;
    const bas = totals.find((t) => t.name === 'Bas')!;

    expect(anna.games).toBe(2);
    expect(anna.sips).toBe(8);
    expect(anna.avgSips).toBe(4);
    expect(anna.lowest).toBe(2);
    expect(anna.witch).toBe(1);
    expect(anna.twentyOnes).toBe(3);
    expect(anna.cowards).toBe(1);
    expect(anna.turns).toBe(1);
    expect(anna.cowardRate).toBe(1);

    expect(bas.games).toBe(1);
    expect(bas.cowardRate).toBe(0);
  });

  it('handles corrupt or empty actions safely with null cowardRate', () => {
    const corrupt = entry({
      id: 'bad',
      rounds: 1,
      actions: [{ type: 'stop' }],
      players: [player({ id: 'a', name: 'Anna', sips: 2 })],
    });
    const totals = aggregatePlayers([corrupt]);
    expect(totals[0]?.turns).toBe(0);
    expect(totals[0]?.cowardRate).toBeNull();
  });

  it('filters local and online entries cleanly', () => {
    const entries = [
      entry({ id: '1', mode: 'local', players: [] }),
      entry({ id: '2', mode: 'online', players: [] }),
    ];
    expect(filterEntries(entries, 'all')).toHaveLength(2);
    expect(filterEntries(entries, 'local').map((e) => e.id)).toEqual(['1']);
    expect(filterEntries(entries, 'online').map((e) => e.id)).toEqual(['2']);
  });
});

describe('computeRecords', () => {
  it('computes all 3 records, preserves ties, and guards negative or >12h durations', () => {
    const entries: HistoryEntry[] = [
      entry({
        id: 'e1',
        rounds: 10,
        startedAt: 1000,
        endedAt: 1000 + 30 * 60 * 1000,
        location: 'De Kroeg',
        players: [
          player({ id: 'a', name: 'Anna', sips: 12, twentyOnes: 3 }),
          player({ id: 'b', name: 'Bas', sips: 12, twentyOnes: 1 }),
        ],
      }),
      entry({
        id: 'e2',
        rounds: 10,
        startedAt: 1000,
        endedAt: 1000 + 15 * 60 * 60 * 1000,
        players: [
          player({ id: 'a', name: 'Anna', sips: 4, twentyOnes: 2 }),
        ],
      }),
    ];

    const records = computeRecords(entries);
    expect(records.mostSipsEvening).toHaveLength(2);
    expect(records.mostSipsEvening[0]?.value).toBe(12);
    expect(records.mostSipsEvening[0]?.location).toBe('De Kroeg');

    expect(records.longestGame).toHaveLength(2);
    expect(records.longestGame[0]?.value).toBe(10);
    expect(records.longestGame[0]?.durationMs).toBe(30 * 60 * 1000);
    expect(records.longestGame[1]?.durationMs).toBeNull();

    expect(records.mostTwentyOnesGame).toHaveLength(1);
    expect(records.mostTwentyOnesGame[0]?.playerName).toBe('Anna');
    expect(records.mostTwentyOnesGame[0]?.value).toBe(3);

    expect(records.mostTwentyOnesAllTime).toEqual([{ playerKey: 'name:anna', playerName: 'Anna', value: 5 }]);
  });

  it('returns empty record arrays when no entry exceeds 0', () => {
    const empty = computeRecords([
      entry({
        id: 'e0',
        rounds: 0,
        players: [player({ id: 'a', name: 'Anna', sips: 0, twentyOnes: 0 })],
      }),
    ]);
    expect(empty.mostSipsEvening).toEqual([]);
    expect(empty.longestGame).toEqual([]);
    expect(empty.mostTwentyOnesGame).toEqual([]);
    expect(empty.mostTwentyOnesAllTime).toEqual([]);
  });
});

describe('computeLocationStats', () => {
  it('normalizes location casing, keeps latest display casing, and groups empty locations in EN/NL', () => {
    const entries: HistoryEntry[] = [
      entry({
        id: 'e1',
        endedAt: 1000,
        rounds: 4,
        location: 'cafe de kroeg',
        players: [player({ id: 'a', name: 'Anna', sips: 6 }), player({ id: 'b', name: 'Bas', sips: 4 })],
      }),
      entry({
        id: 'e2',
        endedAt: 2000,
        rounds: 6,
        location: '  Cafe De Kroeg ',
        players: [player({ id: 'a', name: 'Anna', sips: 8 }), player({ id: 'b', name: 'Bas', sips: 6 })],
      }),
      entry({
        id: 'e3',
        endedAt: 3000,
        rounds: 2,
        location: '   ',
        players: [player({ id: 'a', name: 'Anna', sips: 3 })],
      }),
    ];

    const en = computeLocationStats(entries, 'en');
    expect(en).toHaveLength(2);
    expect(en[0]).toMatchObject({
      key: 'cafe de kroeg',
      label: 'Cafe De Kroeg',
      isEmpty: false,
      games: 2,
      totalRounds: 10,
      totalSips: 24,
      avgSipsPerGame: 12,
      mostSipsInOneGame: 14,
      lastPlayedAt: 2000,
    });
    expect(en[1]).toMatchObject({
      key: '',
      label: 'No location',
      isEmpty: true,
      games: 1,
      totalSips: 3,
    });

    const nl = computeLocationStats(entries, 'nl');
    expect(nl[1]?.label).toBe('Zonder locatie');
  });
});
