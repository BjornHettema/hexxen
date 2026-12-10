export type EngineErrorCode =
  | 'NO_ROUND'
  | 'ROUND_ACTIVE'
  | 'NOT_ENOUGH_PLAYERS'
  | 'STARTER_REQUIRED'
  | 'STARTER_NOT_PLAYING'
  | 'UNKNOWN_PLAYER'
  | 'DUPLICATE_PLAYER'
  | 'BAD_STATUS'
  | 'INVALID_SEAT_ORDER'
  | 'INVALID_DICE'
  | 'NO_THROW_YET'
  | 'HOLD_USED'
  | 'HOLD_INVALID';

/** Ongeldige actie. De state blijft dan ongewijzigd. */
export class EngineError extends Error {
  readonly code: EngineErrorCode;

  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}
