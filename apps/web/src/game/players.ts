import type { GameState } from '@hexxen/engine';
import type { DiceStyle, PipStyle, Profile } from '../lib/types.ts';

export interface PlayerLook {
  id: string;
  name: string;
  color: string;
  diceStyle: DiceStyle;
  pipStyle: PipStyle;
}

export function playerLooks(state: GameState, profiles: Profile[]): Record<string, PlayerLook> {
  const out: Record<string, PlayerLook> = {};
  for (const id of state.seatOrder) {
    const prof = profiles.find((p) => p.id === id);
    out[id] = {
      id,
      name: prof?.name ?? state.players[id]?.name ?? '?',
      color: prof?.color ?? '#d9a441',
      diceStyle: prof?.diceStyle ?? 'standard',
      pipStyle: prof?.pipStyle ?? 'pips',
    };
  }
  return out;
}
