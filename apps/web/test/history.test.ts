import { describe, expect, it } from 'vitest';
import type { Action } from '@hexxen/engine';
import { buildEntry } from '../src/store/history.ts';

const players = [
  { id: 'a', name: 'Anna', color: '#e05a47' },
  { id: 'b', name: 'Bas', color: '#4fa3e0' },
  { id: 'c', name: 'Cas', color: '#6cc07a' },
];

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
