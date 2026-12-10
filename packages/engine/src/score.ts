/**
 * Score, rangorde en magische worpen.
 * Regelcodes verwijzen naar docs/regels-engine.md.
 */

export type DieFace = 1 | 2 | 3 | 4 | 5 | 6;

/** Een score zoals 62, 33 of 21. Altijd hoogste steen × 10 + laagste steen. */
export type Score = number;

export type Magic =
  /** 21: hoogste score, mag stoppen na de 1e worp zonder lafheid (S3, T5). */
  | 'top'
  /** 31: alle andere actieve spelers drinken (D3). */
  | 'everyoneElseDrinks'
  /** 32: gratis extra worp, telt niet mee voor de limiet (T2). */
  | 'freeThrow'
  /** 11: Heks (D4). */
  | 'heks';

export function isDieFace(n: number): n is DieFace {
  return Number.isInteger(n) && n >= 1 && n <= 6;
}

/** S1: hoogste steen is het tiental, laagste de eenheid. */
export function scoreOf(a: DieFace, b: DieFace): Score {
  assertDie(a);
  assertDie(b);
  return Math.max(a, b) * 10 + Math.min(a, b);
}

/** Splitst een score terug in [hoog, laag]. */
export function facesOf(score: Score): [DieFace, DieFace] {
  if (!isValidScore(score)) throw new RangeError(`Geen geldige score: ${score}`);
  return [Math.floor(score / 10) as DieFace, (score % 10) as DieFace];
}

export function isValidScore(score: Score): boolean {
  const hi = Math.floor(score / 10);
  const lo = score % 10;
  return Number.isInteger(score) && isDieFace(hi) && isDieFace(lo) && hi >= lo;
}

/** S2/D5: dubbel = beide stenen gelijk (11, 22 … 66). */
export function isDouble(score: Score): boolean {
  const [hi, lo] = facesOf(score);
  return hi === lo;
}

/** Magische eigenschap van een worp, of null. */
export function magicOf(score: Score): Magic | null {
  switch (score) {
    case 21:
      return 'top';
    case 31:
      return 'everyoneElseDrinks';
    case 32:
      return 'freeThrow';
    case 11:
      return 'heks';
    default:
      return null;
  }
}

/**
 * Rangwaarde om scores te vergelijken. Hoger = beter.
 * S2: dubbels tellen als gewoon getal. S3: 21 staat boven alles.
 */
export function rankValue(score: Score): number {
  if (!isValidScore(score)) throw new RangeError(`Geen geldige score: ${score}`);
  return score === 21 ? 100 : score;
}

/** Positief als a beter is dan b, negatief als slechter, 0 bij gelijk. */
export function compareScores(a: Score, b: Score): number {
  return rankValue(a) - rankValue(b);
}

/** S4: alle 21 mogelijke scores, hoog → laag. */
export const SCORES_HIGH_TO_LOW: readonly Score[] = (() => {
  const all: Score[] = [];
  for (let hi = 1; hi <= 6; hi++) {
    for (let lo = 1; lo <= hi; lo++) all.push(hi * 10 + lo);
  }
  return Object.freeze(all.sort((a, b) => compareScores(b, a)));
})();

/**
 * D1: wie heeft de laagste score? Bij gelijkspel allemaal.
 * Geeft de keys terug in de volgorde van de input.
 */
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
  if (!isDieFace(n)) throw new RangeError(`Geen geldige dobbelsteen: ${n}`);
}
