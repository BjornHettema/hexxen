import { EngineError } from './errors.ts';
import { isDieFace, isDouble, lowestScorers, scoreOf } from './score.ts';
import type {
  Action,
  ApplyResult,
  Dice,
  DrinkReason,
  GameEvent,
  GameState,
  PlayerId,
  RoundState,
  TurnState,
} from './types.ts';

export const FAIR_PLAY_MIN_ROUNDS = 3;

export const MAX_COUNTED_THROWS = 3;

export function createGame(): GameState {
  return {
    players: {},
    seatOrder: [],
    witch: null,
    completedRounds: 0,
    lastRoundFinalPlayer: null,
    round: null,
  };
}

function runAction(ctx: Ctx, action: Action): void {
  switch (action.type) {
    case 'addPlayer':
      ctx.addPlayer(action.id, action.name, action.seatIndex);
      break;
    case 'leave':
      ctx.leave(action.playerId);
      break;
    case 'rejoin':
      ctx.rejoin(action.playerId);
      break;
    case 'setSeatOrder':
      ctx.setSeatOrder(action.seatOrder);
      break;
    case 'startRound':
      ctx.startRound(action.starterId);
      break;
    case 'throw':
      ctx.throwDice(action.dice, action.heldValue);
      break;
    case 'invalidThrow':
      ctx.invalidThrow();
      break;
    case 'cockedThrow':
      ctx.cockedThrow(action.cocked);
      break;
    case 'stop':
      ctx.stop();
      break;
    case 'skipTurn':
      ctx.skipTurn();
      break;
    case 'quit':
      ctx.quit(action.playerId);
      break;
    default: {
      const never: never = action;
      throw new EngineError('BAD_STATUS', `Unknown action: ${JSON.stringify(never)}`);
    }
  }
}

export function apply(state: GameState, action: Action): ApplyResult {
  const ctx = new Ctx(clone(state));
  runAction(ctx, action);
  return { state: ctx.s, events: ctx.events };
}

export function replay(actions: readonly Action[], initial: GameState = createGame()): ApplyResult {
  const ctx = new Ctx(clone(initial));
  for (const action of actions) runAction(ctx, action);
  return { state: ctx.s, events: ctx.events };
}

class Ctx {
  readonly events: GameEvent[] = [];

  constructor(readonly s: GameState) {}

  addPlayer(id: PlayerId, name: string, seatIndex?: number): void {
    if (!id) throw new EngineError('UNKNOWN_PLAYER', 'Player id is missing');
    if (ownGet(this.s.players, id)) throw new EngineError('DUPLICATE_PLAYER', `Player already exists: ${id}`);

    const status = this.s.round ? 'joining' : 'active';
    ownSet(this.s.players, id, { id, name, status });
    const at =
      seatIndex === undefined || !Number.isFinite(seatIndex)
        ? this.s.seatOrder.length
        : clamp(seatIndex, 0, this.s.seatOrder.length);
    this.s.seatOrder.splice(at, 0, id);
    this.events.push({ type: 'playerAdded', playerId: id, status });
  }

  leave(id: PlayerId): void {
    const p = this.player(id);
    if (p.status === 'absent') throw new EngineError('BAD_STATUS', `${id} is already not playing`);
    if (p.status === 'joining') {
      this.setStatus(id, 'absent');
    } else if (this.s.round && this.s.round.order.includes(id)) {
      if (p.status !== 'leaving') this.setStatus(id, 'leaving');
    } else {
      this.setStatus(id, 'absent');
      this.checkFairPlay(id);
    }
  }

  rejoin(id: PlayerId): void {
    const p = this.player(id);
    if (p.status === 'active' || p.status === 'joining') {
      throw new EngineError('BAD_STATUS', `${id} is already playing`);
    }
    if (p.status === 'leaving') {
      this.setStatus(id, 'active');
    } else {
      this.setStatus(id, this.s.round ? 'joining' : 'active');
    }
  }

  setSeatOrder(order: PlayerId[]): void {
    if (this.s.round) throw new EngineError('ROUND_ACTIVE', 'Seats can only be changed between rounds');
    const known = new Set(this.s.seatOrder);
    const given = new Set(order);
    if (order.length !== known.size || given.size !== order.length || order.some((id) => !known.has(id))) {
      throw new EngineError('INVALID_SEAT_ORDER', 'Seat order must contain every player exactly once');
    }
    this.s.seatOrder = [...order];
    this.events.push({ type: 'seatOrderChanged', seatOrder: [...order] });
  }

  startRound(starterId?: PlayerId): void {
    if (this.s.round) throw new EngineError('ROUND_ACTIVE', 'A round is already in progress');

    for (const id of this.s.seatOrder) {
      const p = this.player(id);
      if (p.status === 'joining') this.setStatus(id, 'active');
      if (p.status === 'leaving') {
        this.setStatus(id, 'absent');
        this.checkFairPlay(id);
      }
    }

    const participants = this.s.seatOrder.filter((id) => this.player(id).status === 'active');
    if (participants.length < 2) {
      throw new EngineError('NOT_ENOUGH_PLAYERS', 'At least 2 players required');
    }

    let starter: PlayerId;
    if (starterId !== undefined) {
      if (!participants.includes(starterId)) {
        throw new EngineError('STARTER_NOT_PLAYING', `${starterId} is not playing this round`);
      }
      starter = starterId;
    } else if (this.s.completedRounds === 0 || this.s.lastRoundFinalPlayer === null) {
      throw new EngineError('STARTER_REQUIRED', 'Round 1: provide a (random) starter');
    } else {
      starter = pickNextStarter(this.s.seatOrder, participants, this.s.lastRoundFinalPlayer);
    }

    const at = participants.indexOf(starter);
    const order = [...participants.slice(at), ...participants.slice(0, at)];
    const number = this.s.completedRounds + 1;
    this.s.round = { number, order, results: [], skipped: [], turn: newTurn(order[0]!) };
    this.events.push({ type: 'roundStarted', round: number, order: [...order] });
    this.events.push({ type: 'turnStarted', round: number, playerId: order[0]! });
  }

  throwDice(dice: Dice, heldValue?: number): void {
    const round = this.round();
    const turn = round.turn;
    if (!Array.isArray(dice) || dice.length !== 2 || !dice.every(isDieFace)) {
      throw new EngineError('INVALID_DICE', `Invalid dice: ${JSON.stringify(dice)}`);
    }

    let held: Dice[number] | null = null;
    if (heldValue !== undefined) {
      if (turn.holdUsed) throw new EngineError('HOLD_USED', 'Holding is allowed only once per turn');
      if (!turn.lastDice) throw new EngineError('HOLD_INVALID', 'Holding is only possible after your first throw');
      if (!isDieFace(heldValue) || !turn.lastDice.includes(heldValue) || !dice.includes(heldValue)) {
        throw new EngineError('HOLD_INVALID', `Held die ${heldValue} does not match the throws`);
      }
      turn.holdUsed = true;
      held = heldValue;
    }

    const score = scoreOf(dice[0], dice[1]);
    const counted = score !== 32;
    turn.validThrows += 1;
    if (counted) turn.countedThrows += 1;
    turn.throws.push({ dice: [dice[0], dice[1]], score, counted, heldValue: held });
    turn.lastDice = [dice[0], dice[1]];
    turn.lastScore = score;
    const thrower = turn.playerId;

    this.events.push({
      type: 'thrown',
      round: round.number,
      playerId: thrower,
      dice: [dice[0], dice[1]],
      score,
      counted,
      heldValue: held,
      throwNumber: turn.validThrows,
    });

    const present = this.presentInRound(round);
    if (score === 32) {
      this.events.push({ type: 'freeThrow', round: round.number, playerId: thrower });
    } else if (score === 31) {
      const others = present.filter((id) => id !== thrower);
      this.drink(others, 'everyoneElse', thrower);
    } else if (score === 11) {
      const previous = this.s.witch?.playerId ?? null;
      if (previous !== thrower) this.s.witch = { playerId: thrower, appointedInRound: round.number };
      this.events.push({ type: 'witchAppointed', round: round.number, playerId: thrower, previous });
      this.drink(present, 'witchToast', thrower);
    } else if (isDouble(score)) {
      const witch = this.s.witch?.playerId;
      if (witch !== undefined && present.includes(witch)) this.drink([witch], 'witchDouble', thrower);
    }

    if (turn.countedThrows >= MAX_COUNTED_THROWS) this.endTurn('maxThrows', false);
  }

  private presentInRound(round: RoundState): PlayerId[] {
    return round.order.filter((id) => this.player(id).status !== 'absent');
  }

  invalidThrow(): void {
    const round = this.round();
    const turn = round.turn;

    turn.throws.push({ dice: null, score: null, counted: false, heldValue: null });
    this.events.push({ type: 'invalidThrow', round: round.number, playerId: turn.playerId });
    this.drink([turn.playerId], 'incapable', turn.playerId);
  }

  cockedThrow(cocked: [boolean, boolean]): void {
    const round = this.round();
    const turn = round.turn;
    if (
      !Array.isArray(cocked) ||
      cocked.length !== 2 ||
      typeof cocked[0] !== 'boolean' ||
      typeof cocked[1] !== 'boolean' ||
      (!cocked[0] && !cocked[1])
    ) {
      throw new EngineError('INVALID_DICE', `Invalid cocked flags: ${JSON.stringify(cocked)}`);
    }
    this.events.push({
      type: 'cockedThrow',
      round: round.number,
      playerId: turn.playerId,
      cocked: [cocked[0], cocked[1]],
    });
  }

  stop(): void {
    const round = this.round();
    const turn = round.turn;
    if (turn.lastScore === null) throw new EngineError('NO_THROW_YET', 'Throw first, then stop');

    const coward = turn.validThrows === 1 && turn.lastScore !== 21;
    if (coward) this.drink([turn.playerId], 'coward', turn.playerId);
    this.endTurn('stopped', coward);
  }

  skipTurn(): void {
    const round = this.round();
    const playerId = round.turn.playerId;
    round.skipped.push(playerId);
    this.events.push({ type: 'turnSkipped', round: round.number, playerId });
    this.advance();
  }

  quit(id: PlayerId): void {
    const p = this.player(id);
    if (p.status === 'absent') throw new EngineError('BAD_STATUS', `${id} is already not playing`);
    this.setStatus(id, 'absent');
    this.events.push({ type: 'playerQuit', playerId: id });
    this.checkFairPlay(id);
    const round = this.s.round;
    if (!round || !round.order.includes(id)) return;
    if (round.turn.playerId === id) {
      this.skipTurn();
      return;
    }
    const played = round.results.some((r) => r.playerId === id) || round.skipped.includes(id);
    if (!played) round.order = round.order.filter((x) => x !== id);
  }

  private endTurn(reason: 'stopped' | 'maxThrows', coward: boolean): void {
    const round = this.round();
    const turn = round.turn;
    const score = turn.lastScore!;
    round.results.push({ playerId: turn.playerId, score, coward });
    this.events.push({ type: 'turnEnded', round: round.number, playerId: turn.playerId, score, coward, reason });
    this.advance();
  }

  private advance(): void {
    const round = this.round();
    const next = round.order[round.results.length + round.skipped.length];
    if (next !== undefined) {
      round.turn = newTurn(next);
      this.events.push({ type: 'turnStarted', round: round.number, playerId: next });
      return;
    }

    const lowest =
      round.results.length >= 2
        ? lowestScorers(new Map(round.results.map((r) => [r.playerId, r.score])))
        : [];
    this.drink(lowest, 'lowest', null);
    this.events.push({
      type: 'roundEnded',
      round: round.number,
      results: round.results.map((r) => ({ ...r })),
      lowest,
    });
    this.s.completedRounds = round.number;
    this.s.lastRoundFinalPlayer = round.order[round.order.length - 1]!;
    this.s.round = null;
  }

  private checkFairPlay(id: PlayerId): void {
    const witch = this.s.witch;
    if (!witch || witch.playerId !== id) return;
    const roundsAsWitch = this.s.completedRounds - witch.appointedInRound + 1;
    if (roundsAsWitch < FAIR_PLAY_MIN_ROUNDS) {
      this.events.push({ type: 'fairPlayWarning', playerId: id, roundsAsWitch });
    }
  }

  private drink(playerIds: PlayerId[], reason: DrinkReason, causedBy: PlayerId | null): void {
    if (playerIds.length === 0) return;
    this.events.push({
      type: 'drink',
      round: this.s.round?.number ?? this.s.completedRounds,
      playerIds: [...playerIds],
      sips: 1,
      reason,
      causedBy,
    });
  }

  private setStatus(id: PlayerId, status: GameState['players'][string]['status']): void {
    this.player(id).status = status;
    this.events.push({ type: 'playerStatusChanged', playerId: id, status });
  }

  private player(id: PlayerId) {
    const p = ownGet(this.s.players, id);
    if (!p) throw new EngineError('UNKNOWN_PLAYER', `Unknown player: ${id}`);
    return p;
  }

  private round(): RoundState {
    if (!this.s.round) throw new EngineError('NO_ROUND', 'No round in progress');
    return this.s.round;
  }
}

function ownGet<T>(map: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
}

function ownSet<T>(map: Record<string, T>, key: string, value: T): void {
  if (key === '__proto__') {
    Object.defineProperty(map, key, { value, writable: true, enumerable: true, configurable: true });
    return;
  }
  map[key] = value;
}

function newTurn(playerId: PlayerId): TurnState {
  return {
    playerId,
    throws: [],
    countedThrows: 0,
    validThrows: 0,
    holdUsed: false,
    lastDice: null,
    lastScore: null,
  };
}

function clone<T>(value: T): T {
  const sc = (globalThis as { structuredClone?: <U>(v: U) => U }).structuredClone;
  return sc ? sc(value) : (JSON.parse(JSON.stringify(value)) as T);
}

function pickNextStarter(seats: readonly PlayerId[], participants: readonly PlayerId[], last: PlayerId): PlayerId {
  if (participants.includes(last)) return last;
  const from = seats.indexOf(last);
  if (from === -1) return participants[0]!;
  for (let i = 1; i <= seats.length; i++) {
    const id = seats[(from + i) % seats.length]!;
    if (participants.includes(id)) return id;
  }
  return participants[0]!;
}

export function nextRoundStarter(state: GameState, seatOrder?: readonly PlayerId[]): PlayerId | null {
  if (state.round) return null;
  const seats = seatOrder ?? state.seatOrder;
  const participants = seats.filter((id) => {
    const p = ownGet(state.players, id);
    return !!p && (p.status === 'active' || p.status === 'joining');
  });
  if (participants.length === 0) return null;
  if (state.lastRoundFinalPlayer === null) return participants[0]!;
  return pickNextStarter(seats, participants, state.lastRoundFinalPlayer);
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(n)));
}
