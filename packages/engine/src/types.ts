import type { DieFace, Score } from './score.ts';

export type PlayerId = string;

export type PlayerStatus = 'active' | 'joining' | 'leaving' | 'absent';

export interface PlayerState {
  id: PlayerId;
  name: string;
  status: PlayerStatus;
}

export interface WitchState {
  playerId: PlayerId;

  appointedInRound: number;
}

export type Dice = [DieFace, DieFace];

export interface ThrowRecord {
  dice: Dice | null;
  score: Score | null;

  counted: boolean;

  heldValue: DieFace | null;
}

export interface TurnState {
  playerId: PlayerId;
  throws: ThrowRecord[];

  countedThrows: number;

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

  order: PlayerId[];
  results: TurnResult[];
  skipped: PlayerId[];
  turn: TurnState;
}

export interface GameState {
  players: Record<PlayerId, PlayerState>;

  seatOrder: PlayerId[];
  witch: WitchState | null;
  completedRounds: number;
  lastRoundFinalPlayer: PlayerId | null;

  round: RoundState | null;
}

export type Action =
  | { type: 'addPlayer'; id: PlayerId; name: string; seatIndex?: number }
  | { type: 'leave'; playerId: PlayerId }
  | { type: 'rejoin'; playerId: PlayerId }
  | { type: 'setSeatOrder'; seatOrder: PlayerId[] }

  | { type: 'startRound'; starterId?: PlayerId }
  | { type: 'throw'; dice: Dice; heldValue?: DieFace }
  | { type: 'invalidThrow' }
  | { type: 'cockedThrow'; cocked: [boolean, boolean] }
  | { type: 'stop' }
  | { type: 'skipTurn' }
  | { type: 'quit'; playerId: PlayerId };

export type DrinkReason =

  | 'lowest'

  | 'coward'

  | 'everyoneElse'

  | 'witchToast'

  | 'witchDouble'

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

      throwNumber: number;
    }
  | { type: 'invalidThrow'; round: number; playerId: PlayerId }
  | { type: 'cockedThrow'; round: number; playerId: PlayerId; cocked: [boolean, boolean] }
  | { type: 'freeThrow'; round: number; playerId: PlayerId }
  | { type: 'witchAppointed'; round: number; playerId: PlayerId; previous: PlayerId | null }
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
  | { type: 'turnSkipped'; round: number; playerId: PlayerId }
  | { type: 'playerQuit'; playerId: PlayerId }
  | { type: 'roundEnded'; round: number; results: TurnResult[]; lowest: PlayerId[] }
  | { type: 'fairPlayWarning'; playerId: PlayerId; roundsAsWitch: number };

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}
