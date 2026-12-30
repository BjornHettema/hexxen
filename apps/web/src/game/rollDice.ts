import type { DieFace } from '@hexxen/engine';

export function resolveRolledDice(
  values: [DieFace, DieFace],
  thrown: [boolean, boolean],
  heldValue: DieFace | null,
): [DieFace, DieFace] {
  if (heldValue !== null && thrown[0] !== thrown[1]) {
    return [thrown[0] ? values[0] : heldValue, thrown[1] ? values[1] : heldValue];
  }
  return values;
}
