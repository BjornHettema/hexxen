/**
 * De spelregels als pure reducer: (state, actie) → (nieuwe state, events).
 * Regelcodes verwijzen naar docs/regels-engine.md.
 *
 * Bij een ongeldige actie gooit apply() een EngineError en blijft de
 * meegegeven state ongewijzigd (we werken op een kopie).
 */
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

/** H3: minimaal aantal rondes als Heks voordat afmelden fair is. */
export const FAIR_PLAY_MIN_ROUNDS = 3;

/** T1: maximaal aantal getelde worpen per beurt. */
export const MAX_COUNTED_THROWS = 3;

export function createGame(): GameState {
  return {
    players: {},
    seatOrder: [],
    heks: null,
    completedRounds: 0,
    lastRoundFinalPlayer: null,
    round: null,
  };
}

export function apply(state: GameState, action: Action): ApplyResult {
  const ctx = new Ctx(clone(state));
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
    case 'stop':
      ctx.stop();
      break;
    default: {
      const never: never = action;
      throw new EngineError('BAD_STATUS', `Onbekende actie: ${JSON.stringify(never)}`);
    }
  }
  return { state: ctx.s, events: ctx.events };
}

/** Speelt een reeks acties af. Handig voor undo (laatste actie weglaten) en sync. */
export function replay(actions: readonly Action[], initial: GameState = createGame()): ApplyResult {
  let state = initial;
  const events: GameEvent[] = [];
  for (const action of actions) {
    const r = apply(state, action);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}

/** Wie speelt er mee in de huidige ronde ("actieve spelers"). */
export function roundParticipants(state: GameState): PlayerId[] {
  return state.round ? [...state.round.order] : [];
}

class Ctx {
  readonly events: GameEvent[] = [];

  constructor(readonly s: GameState) {}

  // ── Spelers ───────────────────────────────────────────────────────────

  addPlayer(id: PlayerId, name: string, seatIndex?: number): void {
    if (!id) throw new EngineError('UNKNOWN_PLAYER', 'Speler-id ontbreekt');
    if (this.s.players[id]) throw new EngineError('DUPLICATE_PLAYER', `Speler bestaat al: ${id}`);
    // R6: aanschuiven tijdens een ronde → meedoen vanaf de volgende ronde.
    const status = this.s.round ? 'joining' : 'active';
    this.s.players[id] = { id, name, status };
    const at = seatIndex === undefined ? this.s.seatOrder.length : clamp(seatIndex, 0, this.s.seatOrder.length);
    this.s.seatOrder.splice(at, 0, id);
    this.events.push({ type: 'playerAdded', playerId: id, status });
  }

  leave(id: PlayerId): void {
    const p = this.player(id);
    if (p.status === 'absent') throw new EngineError('BAD_STATUS', `${id} doet al niet mee`);
    if (p.status === 'joining') {
      this.setStatus(id, 'absent');
    } else if (this.s.round && this.s.round.order.includes(id)) {
      // R7: wie in deze ronde zit, speelt hem uit.
      if (p.status !== 'leaving') this.setStatus(id, 'leaving');
    } else {
      this.setStatus(id, 'absent');
      this.checkFairPlay(id);
    }
  }

  rejoin(id: PlayerId): void {
    const p = this.player(id);
    if (p.status === 'active' || p.status === 'joining') {
      throw new EngineError('BAD_STATUS', `${id} doet al mee`);
    }
    if (p.status === 'leaving') {
      this.setStatus(id, 'active'); // afmelding ingetrokken
    } else {
      this.setStatus(id, this.s.round ? 'joining' : 'active'); // R6
    }
  }

  setSeatOrder(order: PlayerId[]): void {
    if (this.s.round) throw new EngineError('ROUND_ACTIVE', 'Stoelen wisselen kan alleen tussen rondes');
    const known = new Set(this.s.seatOrder);
    const given = new Set(order);
    if (order.length !== known.size || given.size !== order.length || order.some((id) => !known.has(id))) {
      throw new EngineError('INVALID_SEAT_ORDER', 'Stoelvolgorde moet elke speler precies één keer bevatten');
    }
    this.s.seatOrder = [...order];
    this.events.push({ type: 'seatOrderChanged', seatOrder: [...order] });
  }

  // ── Rondes ────────────────────────────────────────────────────────────

  startRound(starterId?: PlayerId): void {
    if (this.s.round) throw new EngineError('ROUND_ACTIVE', 'Er loopt al een ronde');

    // R6/R7: wachtende aan- en afmeldingen gaan nu in.
    for (const id of this.s.seatOrder) {
      const p = this.player(id);
      if (p.status === 'joining') this.setStatus(id, 'active');
      if (p.status === 'leaving') {
        this.setStatus(id, 'absent');
        this.checkFairPlay(id);
      }
    }

    // R4: richting = stoelvolgorde.
    const participants = this.s.seatOrder.filter((id) => this.player(id).status === 'active');
    if (participants.length < 2) {
      throw new EngineError('NOT_ENOUGH_PLAYERS', 'Minimaal 2 spelers nodig'); // R5
    }

    let starter: PlayerId;
    if (starterId !== undefined) {
      if (!participants.includes(starterId)) {
        throw new EngineError('STARTER_NOT_PLAYING', `${starterId} speelt deze ronde niet mee`);
      }
      starter = starterId;
    } else if (this.s.completedRounds === 0 || this.s.lastRoundFinalPlayer === null) {
      // R2: de app loot de starter en geeft hem mee (engine gebruikt geen randomness).
      throw new EngineError('STARTER_REQUIRED', 'Ronde 1: geef een (willekeurige) starter mee');
    } else {
      starter = this.nextStarter(participants, this.s.lastRoundFinalPlayer);
    }

    const at = participants.indexOf(starter);
    const order = [...participants.slice(at), ...participants.slice(0, at)];
    const number = this.s.completedRounds + 1;
    this.s.round = { number, order, results: [], turn: newTurn(order[0]!) };
    this.events.push({ type: 'roundStarted', round: number, order: [...order] });
    this.events.push({ type: 'turnStarted', round: number, playerId: order[0]! });
  }

  /** R3: laatste speler van de vorige ronde begint. R8: doet die niet mee, dan de eerstvolgende. */
  private nextStarter(participants: PlayerId[], last: PlayerId): PlayerId {
    if (participants.includes(last)) return last;
    const seats = this.s.seatOrder;
    const from = seats.indexOf(last);
    for (let i = 1; i <= seats.length; i++) {
      const id = seats[(from + i) % seats.length]!;
      if (participants.includes(id)) return id;
    }
    return participants[0]!;
  }

  // ── Worpen ────────────────────────────────────────────────────────────

  throwDice(dice: Dice, heldValue?: number): void {
    const round = this.round();
    const turn = round.turn;
    if (!Array.isArray(dice) || dice.length !== 2 || !dice.every(isDieFace)) {
      throw new EngineError('INVALID_DICE', `Ongeldige stenen: ${JSON.stringify(dice)}`);
    }

    let held: Dice[number] | null = null;
    if (heldValue !== undefined) {
      // T4: 1× per beurt, 1 steen van de vorige worp laten liggen. Reset niet na 32.
      if (turn.holdUsed) throw new EngineError('HOLD_USED', 'Vasthouden mag maar 1× per beurt');
      if (!turn.lastDice) throw new EngineError('HOLD_INVALID', 'Vasthouden kan pas na je eerste worp');
      if (!isDieFace(heldValue) || !turn.lastDice.includes(heldValue) || !dice.includes(heldValue)) {
        throw new EngineError('HOLD_INVALID', `Vastgehouden steen ${heldValue} klopt niet met de worpen`);
      }
      turn.holdUsed = true;
      held = heldValue;
    }

    const score = scoreOf(dice[0], dice[1]);
    const counted = score !== 32; // T2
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

    // D7: magische effecten bij elke geldige worp.
    if (score === 32) {
      this.events.push({ type: 'freeThrow', round: round.number, playerId: thrower }); // T2
    } else if (score === 31) {
      const others = round.order.filter((id) => id !== thrower); // D3
      this.drink(others, 'everyoneElse', thrower);
    } else if (score === 11) {
      // D4: werper wordt (of blijft) Heks; iedereen toost, geen losse dubbel-slok.
      const previous = this.s.heks?.playerId ?? null;
      if (previous !== thrower) this.s.heks = { playerId: thrower, appointedInRound: round.number };
      this.events.push({ type: 'heksAppointed', round: round.number, playerId: thrower, previous });
      this.drink(round.order, 'heksToast', thrower);
    } else if (isDouble(score)) {
      // D5 + H2: Heks drinkt bij elke dubbel, mits Heks deze ronde meespeelt.
      const heks = this.s.heks?.playerId;
      if (heks !== undefined && round.order.includes(heks)) this.drink([heks], 'heksDouble', thrower);
    }

    if (turn.countedThrows >= MAX_COUNTED_THROWS) this.endTurn('maxThrows', false); // T1/T5
  }

  invalidThrow(): void {
    const round = this.round();
    const turn = round.turn;
    // T3/D6: slok, worp telt niet mee, vasthouden wordt niet verbruikt.
    turn.throws.push({ dice: null, score: null, counted: false, heldValue: null });
    this.events.push({ type: 'invalidThrow', round: round.number, playerId: turn.playerId });
    this.drink([turn.playerId], 'incapable', turn.playerId);
  }

  stop(): void {
    const round = this.round();
    const turn = round.turn;
    if (turn.lastScore === null) throw new EngineError('NO_THROW_YET', 'Eerst gooien, dan stoppen');
    // T5/D2: stoppen na de 1e geldige worp op iets anders dan 21 = lafheid.
    const coward = turn.validThrows === 1 && turn.lastScore !== 21;
    if (coward) this.drink([turn.playerId], 'coward', turn.playerId);
    this.endTurn('stopped', coward);
  }

  private endTurn(reason: 'stopped' | 'maxThrows', coward: boolean): void {
    const round = this.round();
    const turn = round.turn;
    const score = turn.lastScore!; // S5: laatste worp telt
    round.results.push({ playerId: turn.playerId, score, coward });
    this.events.push({ type: 'turnEnded', round: round.number, playerId: turn.playerId, score, coward, reason });

    const next = round.order[round.results.length];
    if (next !== undefined) {
      round.turn = newTurn(next);
      this.events.push({ type: 'turnStarted', round: round.number, playerId: next });
      return;
    }

    // D1: laagste score(s) drinken.
    const lowest = lowestScorers(new Map(round.results.map((r) => [r.playerId, r.score])));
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

  // ── Hulpjes ───────────────────────────────────────────────────────────

  /** H3: Heks die zich afmeldt voordat die 3 rondes Heks was → waarschuwing. */
  private checkFairPlay(id: PlayerId): void {
    const heks = this.s.heks;
    if (!heks || heks.playerId !== id) return;
    const roundsAsHeks = this.s.completedRounds - heks.appointedInRound + 1;
    if (roundsAsHeks < FAIR_PLAY_MIN_ROUNDS) {
      this.events.push({ type: 'fairPlayWarning', playerId: id, roundsAsHeks });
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
    const p = this.s.players[id];
    if (!p) throw new EngineError('UNKNOWN_PLAYER', `Onbekende speler: ${id}`);
    return p;
  }

  private round(): RoundState {
    if (!this.s.round) throw new EngineError('NO_ROUND', 'Er loopt geen ronde');
    return this.s.round;
  }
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
  return JSON.parse(JSON.stringify(value)) as T;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.trunc(n)));
}
