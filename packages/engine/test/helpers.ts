import {
  EngineError,
  replay,
  type Action,
  type DieFace,
  type DrinkReason,
  type GameEvent,
  type PlayerId,
} from '../src/index.ts';

export const players = (...ids: PlayerId[]): Action[] =>
  ids.map((id) => ({ type: 'addPlayer', id, name: id }));

export const start = (starterId?: PlayerId): Action =>
  starterId === undefined ? { type: 'startRound' } : { type: 'startRound', starterId };

export const t = (a: DieFace, b: DieFace, heldValue?: DieFace): Action =>
  heldValue === undefined ? { type: 'throw', dice: [a, b] } : { type: 'throw', dice: [a, b], heldValue };

export const stop: Action = { type: 'stop' };
export const invalid: Action = { type: 'invalidThrow' };
export const leave = (playerId: PlayerId): Action => ({ type: 'leave', playerId });
export const rejoin = (playerId: PlayerId): Action => ({ type: 'rejoin', playerId });

/** Beurt zonder bijzonderheden: tussenworp 54, dan eindscore ab, stoppen. */
export const scoreTurn = (a: DieFace, b: DieFace): Action[] => [t(5, 4), t(a, b), stop];

/** Iedereen in de ronde een saaie beurt; geef de eindscores in beurtvolgorde. */
export const fullRound = (...finals: [DieFace, DieFace][]): Action[] => finals.flatMap(([a, b]) => scoreTurn(a, b));

export function drinks(events: GameEvent[], reason?: DrinkReason) {
  return events.filter(
    (e): e is Extract<GameEvent, { type: 'drink' }> => e.type === 'drink' && (reason === undefined || e.reason === reason),
  );
}

export function turnEnd(events: GameEvent[], playerId: PlayerId) {
  return events.find(
    (e): e is Extract<GameEvent, { type: 'turnEnded' }> => e.type === 'turnEnded' && e.playerId === playerId,
  );
}

export function ofType<T extends GameEvent['type']>(events: GameEvent[], type: T) {
  return events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
}

/** Speelt acties af en geeft de EngineError-code terug, of undefined als alles lukt. */
export function errorCode(actions: Action[]): string | undefined {
  try {
    replay(actions);
  } catch (e) {
    if (e instanceof EngineError) return e.code;
    throw e;
  }
  return undefined;
}
