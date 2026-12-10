/**
 * Data-types van de engine. Alles is platte, serialiseerbare data:
 * te syncen tussen telefoons, op te slaan en opnieuw af te spelen.
 */
import type { DieFace, Score } from './score.ts';

export type PlayerId = string;

/**
 * - active:  speelt mee.
 * - joining: aangeschoven tijdens een ronde, speelt vanaf de volgende ronde (R6).
 * - leaving: afgemeld tijdens een ronde, speelt deze ronde nog uit (R7).
 * - absent:  speelt niet mee.
 */
export type PlayerStatus = 'active' | 'joining' | 'leaving' | 'absent';

export interface PlayerState {
  id: PlayerId;
  name: string;
  status: PlayerStatus;
}

export interface HeksState {
  playerId: PlayerId;
  /** Ronde waarin deze speler Heks werd (H3). */
  appointedInRound: number;
}

export type Dice = [DieFace, DieFace];

export interface ThrowRecord {
  /** null bij een ongeldige worp. */
  dice: Dice | null;
  score: Score | null;
  /** Telt mee voor de limiet van 3 (T1/T2/T3). */
  counted: boolean;
  /** Waarde van de vastgehouden steen (T4), anders null. */
  heldValue: DieFace | null;
}

export interface TurnState {
  playerId: PlayerId;
  throws: ThrowRecord[];
  /** Worpen die meetellen voor de limiet van 3. */
  countedThrows: number;
  /** Alle geldige worpen, ook 32's (voor lafheid, T5/D2). */
  validThrows: number;
  holdUsed: boolean;
  lastDice: Dice | null;
  lastScore: Score | null;
}

export interface TurnResult {
  playerId: PlayerId;
  score: Score;
  coward: boolean;
}

export interface RoundState {
  number: number;
  /** Beurtvolgorde van deze ronde. Vast vanaf de start. */
  order: PlayerId[];
  results: TurnResult[];
  turn: TurnState;
}

export interface GameState {
  players: Record<PlayerId, PlayerState>;
  /** Stoelvolgorde rond de tafel, in speelrichting. Bevat ook afwezige spelers. */
  seatOrder: PlayerId[];
  heks: HeksState | null;
  completedRounds: number;
  lastRoundFinalPlayer: PlayerId | null;
  /** null tussen rondes. */
  round: RoundState | null;
}

export type Action =
  | { type: 'addPlayer'; id: PlayerId; name: string; seatIndex?: number }
  | { type: 'leave'; playerId: PlayerId }
  | { type: 'rejoin'; playerId: PlayerId }
  | { type: 'setSeatOrder'; seatOrder: PlayerId[] }
  /** starterId is verplicht in ronde 1 (R2); later optioneel als handmatige correctie. */
  | { type: 'startRound'; starterId?: PlayerId }
  | { type: 'throw'; dice: Dice; heldValue?: DieFace }
  | { type: 'invalidThrow' }
  | { type: 'stop' };

export type DrinkReason =
  /** D1 */
  | 'lowest'
  /** D2 */
  | 'coward'
  /** D3: 31 */
  | 'everyoneElse'
  /** D4: 11 */
  | 'heksToast'
  /** D5 */
  | 'heksDouble'
  /** D6 */
  | 'incapable';

export type GameEvent =
  | { type: 'playerAdded'; playerId: PlayerId; status: PlayerStatus }
  | { type: 'playerStatusChanged'; playerId: PlayerId; status: PlayerStatus }
  | { type: 'seatOrderChanged'; seatOrder: PlayerId[] }
  | { type: 'roundStarted'; round: number; order: PlayerId[] }
  | { type: 'turnStarted'; round: number; playerId: PlayerId }
  | {
      type: 'thrown';
      round: number;
      playerId: PlayerId;
      dice: Dice;
      score: Score;
      counted: boolean;
      heldValue: DieFace | null;
      /** Volgnummer van de geldige worp in deze beurt (1, 2, 3 …). */
      throwNumber: number;
    }
  | { type: 'invalidThrow'; round: number; playerId: PlayerId }
  | { type: 'freeThrow'; round: number; playerId: PlayerId }
  | { type: 'heksAppointed'; round: number; playerId: PlayerId; previous: PlayerId | null }
  | {
      type: 'drink';
      round: number;
      playerIds: PlayerId[];
      sips: number;
      reason: DrinkReason;
      causedBy: PlayerId | null;
    }
  | {
      type: 'turnEnded';
      round: number;
      playerId: PlayerId;
      score: Score;
      coward: boolean;
      reason: 'stopped' | 'maxThrows';
    }
  | { type: 'roundEnded'; round: number; results: TurnResult[]; lowest: PlayerId[] }
  | { type: 'fairPlayWarning'; playerId: PlayerId; roundsAsHeks: number };

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}
