/**
 * Stats afgeleid uit de events-log. De log is de bron; stats zijn altijd opnieuw te berekenen.
 */
import type { DrinkReason, GameEvent, PlayerId } from './types.ts';

/** Totaal aantal slokken per speler. */
export function sipsByPlayer(events: readonly GameEvent[]): Record<PlayerId, number> {
  const out: Record<PlayerId, number> = {};
  for (const e of events) {
    if (e.type !== 'drink') continue;
    for (const id of e.playerIds) out[id] = (out[id] ?? 0) + e.sips;
  }
  return out;
}

/** Slokken per speler, uitgesplitst per reden. */
export function sipsByReason(events: readonly GameEvent[]): Record<PlayerId, Partial<Record<DrinkReason, number>>> {
  const out: Record<PlayerId, Partial<Record<DrinkReason, number>>> = {};
  for (const e of events) {
    if (e.type !== 'drink') continue;
    for (const id of e.playerIds) {
      const row = (out[id] ??= {});
      row[e.reason] = (row[e.reason] ?? 0) + e.sips;
    }
  }
  return out;
}
