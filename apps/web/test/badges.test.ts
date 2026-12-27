import { describe, expect, it } from 'vitest';
import type { Action } from '@hexxen/engine';
import type { HistoryEntry, Profile } from '../src/lib/types.ts';
import type { PlayerIdentity } from '../src/lib/playerIdentity.ts';
import {
  computeProfileBadgesFromHistory,
  entryBadges,
  mergeBadgeMaps,
  orderedBadgeIds,
} from '../src/store/badges.ts';

const unluckyActions: Action[] = [
  { type: 'addPlayer', id: 'p1', name: 'Anna' },
  { type: 'addPlayer', id: 'p2', name: 'Bas' },
  { type: 'startRound', starterId: 'p1' },
  { type: 'throw', dice: [5, 2] },
  { type: 'throw', dice: [1, 1] },
  { type: 'stop' },
];

function makeEntry(overrides: Partial<HistoryEntry>): HistoryEntry {
  return {
    id: 'g1',
    mode: 'local',
    startedAt: 1000,
    endedAt: 2000,
    rounds: 1,
    players: [
      { id: 'p1', name: 'Anna', color: '#d9a441', profileId: 'prof-anna', sips: 2, lowest: 0, witch: 1, twentyOnes: 0, cowards: 0 },
      { id: 'p2', name: 'Bas', color: '#c4473a', profileId: 'prof-bas', sips: 1, lowest: 0, witch: 0, twentyOnes: 0, cowards: 0 },
    ],
    actions: unluckyActions,
    ...overrides,
  };
}

describe('web badges store', () => {
  it('merges badge maps keeping the earliest positive timestamp and orders canonically', () => {
    const merged = mergeBadgeMaps(
      { 'iron-witch': 5000, 'unlucky-11': 0 },
      { 'iron-witch': 3000, 'unlucky-11': 1200, 'lucky-32': 2500 },
    );
    expect(merged).toEqual({
      'iron-witch': 3000,
      'unlucky-11': 1200,
      'lucky-32': 2500,
    });
    expect(orderedBadgeIds(merged)).toEqual(['unlucky-11', 'lucky-32', 'iron-witch']);
  });

  it('computes entry badges from action replay and caches results', () => {
    const entry = makeEntry({});
    const first = entryBadges(entry);
    const second = entryBadges(entry);
    expect(first).toEqual({ p1: ['unlucky-11'] });
    expect(second).toBe(first);
  });

  it('bridges local Profile.id, online KV playerId, aliases, and unambiguous name matches', () => {
    const profiles: Profile[] = [
      { id: 'prof-anna', name: 'Anna', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips', createdAt: 1 },
      { id: 'prof-bas', name: 'Bas', color: '#c4473a', diceStyle: 'standard', pipStyle: 'pips', createdAt: 2 },
    ];
    const identity: PlayerIdentity = {
      playerId: 'kv-anna-uuid',
      recoveryCode: 'HEX-2345',
      displayName: 'Anna',
      badges: { 'centurion-100': 900 },
      synced: true,
      createdAt: 1,
      updatedAt: 1,
    };

    const localEntry = makeEntry({ id: 'local-1', mode: 'local', endedAt: 4000 });
    const onlineEntry = makeEntry({
      id: 'online-1',
      mode: 'online',
      endedAt: 1500,
      players: [
        { id: 'client-1', name: 'Anna Online', color: '#d9a441', profileId: 'kv-anna-uuid', sips: 2, lowest: 0, witch: 1, twentyOnes: 0, cowards: 0 },
        { id: 'client-2', name: 'Bas', color: '#c4473a', sips: 1, lowest: 0, witch: 0, twentyOnes: 0, cowards: 0 },
      ],
      actions: [
        { type: 'addPlayer', id: 'client-1', name: 'Anna Online' },
        { type: 'addPlayer', id: 'client-2', name: 'Bas' },
        { type: 'startRound', starterId: 'client-1' },
        { type: 'throw', dice: [5, 2] },
        { type: 'throw', dice: [1, 1] },
        { type: 'stop' },
      ],
    });
    const aliasEntry = makeEntry({
      id: 'local-2',
      mode: 'local',
      endedAt: 3000,
      players: [
        { id: 'p1', name: 'B.', color: '#c4473a', profileId: 'old-bas', sips: 2, lowest: 0, witch: 1, twentyOnes: 0, cowards: 0 },
        { id: 'p2', name: 'Other', color: '#4f8fd6', sips: 1, lowest: 0, witch: 0, twentyOnes: 0, cowards: 0 },
      ],
    });

    const result = computeProfileBadgesFromHistory(
      [localEntry, onlineEntry, aliasEntry],
      profiles,
      { 'profile:old-bas': 'profile:prof-bas' },
      'prof-anna',
      identity,
    );

    expect(result['prof-anna']).toEqual({
      'centurion-100': 900,
      'unlucky-11': 1500,
    });
    expect(result['prof-bas']).toEqual({
      'unlucky-11': 3000,
    });
  });

  it('does not match ambiguous duplicate profile names without explicit profileId', () => {
    const profiles: Profile[] = [
      { id: 'prof-a1', name: 'Alex', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips', createdAt: 1 },
      { id: 'prof-a2', name: 'alex', color: '#c4473a', diceStyle: 'standard', pipStyle: 'pips', createdAt: 2 },
    ];
    const entry = makeEntry({
      players: [
        { id: 'p1', name: 'Alex', color: '#d9a441', sips: 2, lowest: 0, witch: 1, twentyOnes: 0, cowards: 0 },
        { id: 'p2', name: 'Bas', color: '#4f8fd6', sips: 1, lowest: 0, witch: 0, twentyOnes: 0, cowards: 0 },
      ],
    });
    const result = computeProfileBadgesFromHistory([entry], profiles);
    expect(result['prof-a1']).toEqual({});
    expect(result['prof-a2']).toEqual({});
  });

  it('imports KV identity badges into the sole local profile when onlineProfileId is unset', () => {
    const profiles: Profile[] = [
      { id: 'solo', name: 'Bjorn', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips', createdAt: 1 },
    ];
    const identity: PlayerIdentity = {
      playerId: 'kv-solo-uuid',
      recoveryCode: 'HEX-9999',
      displayName: 'Bjorn',
      badges: { 'iron-witch': 5000 },
      synced: true,
      createdAt: 1,
      updatedAt: 1,
    };
    const result = computeProfileBadgesFromHistory([], profiles, {}, null, identity);
    expect(result.solo).toEqual({ 'iron-witch': 5000 });
  });
});
