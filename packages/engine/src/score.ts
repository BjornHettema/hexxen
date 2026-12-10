export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

export type Score = number;

export type Magic =

  | 'top'

  | 'everyoneElseDrinks'

  | 'freeThrow'

  | 'witch';

export function isDieFace(n: number): n is DieFace {
  return Number.isInteger(n) && n >= 1 && n <= 6;
}

export function scoreOf(a: DieFace, b: DieFace): Score {
  assertDie(a);
  assertDie(b);
  return Math.max(a, b) * 10 + Math.min(a, b);
}

export function facesOf(score: Score): [DieFace, DieFace] {
  if (!isValidScore(score)) throw new RangeError(`Invalid score: ${score}`);
  return [Math.floor(score / 10) as DieFace, (score % 10) as DieFace];
}

export function isValidScore(score: Score): boolean {
  const hi = Math.floor(score / 10);
  const lo = score % 10;
  return Number.isInteger(score) && isDieFace(hi) && isDieFace(lo) && hi >= lo;
}

export function isDouble(score: Score): boolean {
  const [hi, lo] = facesOf(score);
  return hi === lo;
}

export function magicOf(score: Score): Magic | null {
  switch (score) {
    case 21:
      return 'top';
    case 31:
      return 'everyoneElseDrinks';
    case 32:
      return 'freeThrow';
    case 11:
      return 'witch';
    default:
      return null;
  }
}

export function rankValue(score: Score): number {
  if (!isValidScore(score)) throw new RangeError(`Invalid score: ${score}`);
  return score === 21 ? 100 : score;
}

export function compareScores(a: Score, b: Score): number {
  return rankValue(a) - rankValue(b);
}

export const SCORES_HIGH_TO_LOW: readonly Score[] = (() => {
  const all: Score[] = [];
  for (let hi = 1; hi <= 6; hi++) {
    for (let lo = 1; lo <= hi; lo++) all.push(hi * 10 + lo);
  }
  return Object.freeze(all.sort((a, b) => compareScores(b, a)));
})();

export function lowestScorers<K extends string>(scores: ReadonlyMap<K, Score>): K[] {
  let lowest: number | null = null;
  for (const s of scores.values()) {
    const v = rankValue(s);
    if (lowest === null || v < lowest) lowest = v;
  }
  if (lowest === null) return [];
  const result: K[] = [];
  for (const [k, s] of scores) if (rankValue(s) === lowest) result.push(k);
  return result;
}

function assertDie(n: number): asserts n is DieFace {
  if (!isDieFace(n)) throw new RangeError(`Invalid die: ${n}`);
}
