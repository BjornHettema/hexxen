import { describe, expect, it } from 'vitest';
import { replay, sipsByPlayer, sipsByReason } from '../src/index.ts';
import { invalid, ofType, players, start, stop, t } from './helpers.ts';

/**
 * Twee volledige rondes met bijna elke regel erin. Slokken met de hand nageteld.
 */
describe('scenario: 2 rondes, 4 spelers', () => {
  const game = replay([
    ...players('A', 'B', 'C', 'D'),
    // Ronde 1: B begint → B, C, D, A
    start('B'),
    t(3, 1), // B: 31 → C, D, A +1
    t(6, 4),
    stop, // B: 64
    t(1, 1), // C: 11 → Heks C, toost B C D A +1
    t(2, 2), // C: dubbel → Heks C +1
    t(5, 3), // C: 3e worp → 53, beurt voorbij
    t(6, 6), // D: dubbel → Heks C +1
    stop, // D: laf op 66 → D +1
    invalid, // A: incapabel → A +1
    t(3, 2), // A: gratis worp
    t(4, 1),
    t(4, 2, 4), // A: 4 vasthouden → 42
    stop, // A: 42 → laagste → A +1
    // Ronde 2: A was laatst → A, B, C, D
    start(),
    t(2, 1),
    stop, // A: 21 in 1 worp, geen lafheid
    t(5, 5), // B: dubbel → Heks C +1
    t(1, 1), // B: 11 → Heks B, toost A B C D +1
    stop, // B: 11
    t(3, 3), // C: dubbel → Heks B +1
    t(6, 1),
    stop, // C: 61
    t(4, 3),
    stop, // D: laf op 43 → D +1; ronde eindigt, B laagst (11) → B +1
  ]);

  it('slokken per speler', () => {
    expect(sipsByPlayer(game.events)).toEqual({ A: 5, B: 4, C: 6, D: 5 });
  });

  it('slokken per reden', () => {
    expect(sipsByReason(game.events)).toEqual({
      A: { everyoneElse: 1, heksToast: 2, incapable: 1, lowest: 1 },
      B: { heksToast: 2, heksDouble: 1, lowest: 1 },
      C: { everyoneElse: 1, heksToast: 2, heksDouble: 3 },
      D: { everyoneElse: 1, heksToast: 2, coward: 2 },
    });
  });

  it('eindstand', () => {
    expect(game.state).toMatchObject({
      completedRounds: 2,
      lastRoundFinalPlayer: 'D',
      heks: { playerId: 'B', appointedInRound: 2 },
      round: null,
    });
    const ends = ofType(game.events, 'roundEnded');
    expect(ends.map((e) => e.lowest)).toEqual([['A'], ['B']]);
    expect(ends[0]?.results.map((r) => [r.playerId, r.score, r.coward])).toEqual([
      ['B', 64, false],
      ['C', 53, false],
      ['D', 66, true],
      ['A', 42, false],
    ]);
  });
});
