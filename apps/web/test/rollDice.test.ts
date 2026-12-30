import { describe, expect, it } from 'vitest';
import { resolveRolledDice } from '../src/game/rollDice.ts';

describe('resolveRolledDice', () => {
  it('preserves heldValue when die 0 is unthrown and die 1 is thrown', () => {
    expect(resolveRolledDice([1, 5], [false, true], 4)).toEqual([4, 5]);
  });

  it('preserves heldValue when die 1 is unthrown and die 0 is thrown', () => {
    expect(resolveRolledDice([6, 1], [true, false], 3)).toEqual([6, 3]);
  });

  it('returns raw values when both dice are thrown', () => {
    expect(resolveRolledDice([2, 5], [true, true], 4)).toEqual([2, 5]);
  });

  it('returns raw values when neither die is thrown', () => {
    expect(resolveRolledDice([2, 5], [false, false], 4)).toEqual([2, 5]);
  });

  it('returns raw values when heldValue is null', () => {
    expect(resolveRolledDice([2, 5], [false, true], null)).toEqual([2, 5]);
  });
});
