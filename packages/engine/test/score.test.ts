import { describe, expect, it } from 'vitest';
import type { DieFace } from '../src/index.ts';
import {
  SCORES_HIGH_TO_LOW,
  compareScores,
  facesOf,
  isDouble,
  isValidScore,
  lowestScorers,
  magicOf,
  scoreOf,
} from '../src/index.ts';

describe('S1: score = highest die × 10 + lowest', () => {
  it('examples from the official rules', () => {
    expect(scoreOf(6, 2)).toBe(62);
    expect(scoreOf(3, 5)).toBe(53);
    expect(scoreOf(3, 3)).toBe(33);
  });

  it('order of the dice does not matter', () => {
    expect(scoreOf(1, 2)).toBe(21);
    expect(scoreOf(2, 1)).toBe(21);
  });

  it('rejects invalid dice', () => {
    expect(() => scoreOf(7 as DieFace, 1)).toThrow(RangeError);

    expect(() => scoreOf(0 as DieFace, 1)).toThrow(RangeError);
  });

  it('facesOf splits back', () => {
    expect(facesOf(62)).toEqual([6, 2]);
    expect(facesOf(33)).toEqual([3, 3]);
    expect(() => facesOf(26)).toThrow(RangeError);
  });

  it('isValidScore', () => {
    expect(isValidScore(21)).toBe(true);
    expect(isValidScore(66)).toBe(true);
    expect(isValidScore(12)).toBe(false);
    expect(isValidScore(70)).toBe(false);
    expect(isValidScore(60)).toBe(false);
  });
});

describe('S2/S3/S4: ranking', () => {
  it('exact order high → low', () => {
    expect(SCORES_HIGH_TO_LOW).toEqual([
      21, 66, 65, 64, 63, 62, 61, 55, 54, 53, 52, 51, 44, 43, 42, 41, 33, 32, 31, 22, 11,
    ]);
  });

  it('S3: 21 beats 66', () => {
    expect(compareScores(21, 66)).toBeGreaterThan(0);
  });

  it('S2: doubles count as a number: 33 between 32 and 41', () => {
    expect(compareScores(33, 32)).toBeGreaterThan(0);
    expect(compareScores(33, 41)).toBeLessThan(0);
  });

  it('S2: 22 is lower than 31, 11 is the lowest', () => {
    expect(compareScores(22, 31)).toBeLessThan(0);
    expect(SCORES_HIGH_TO_LOW.at(-1)).toBe(11);
  });
});

describe('doubles and magic throws', () => {
  it('D5: doubles', () => {
    expect([11, 22, 33, 44, 55, 66].every(isDouble)).toBe(true);
    expect(isDouble(21)).toBe(false);
    expect(isDouble(65)).toBe(false);
  });

  it('magic throws', () => {
    expect(magicOf(21)).toBe('top');
    expect(magicOf(31)).toBe('everyoneElseDrinks');
    expect(magicOf(32)).toBe('freeThrow');
    expect(magicOf(11)).toBe('witch');
    expect(magicOf(66)).toBeNull();
    expect(magicOf(22)).toBeNull();
  });
});

describe('D1: lowest score', () => {
  it('single lowest', () => {
    const scores = new Map([
      ['anna', 62],
      ['bas', 31],
      ['cas', 21],
    ]);
    expect(lowestScorers(scores)).toEqual(['bas']);
  });

  it('tie: all', () => {
    const scores = new Map([
      ['anna', 41],
      ['bas', 41],
      ['cas', 66],
    ]);
    expect(lowestScorers(scores)).toEqual(['anna', 'bas']);
  });

  it('21 is never lowest unless everyone has 21', () => {
    expect(lowestScorers(new Map([['a', 21], ['b', 11]]))).toEqual(['b']);
    expect(lowestScorers(new Map([['a', 21], ['b', 21]]))).toEqual(['a', 'b']);
  });

  it('empty round', () => {
    expect(lowestScorers(new Map())).toEqual([]);
  });
});
