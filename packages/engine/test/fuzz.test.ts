import { describe, expect, it } from 'vitest';
import {
  apply,
  BADGE_IDS,
  badgesByPlayer,
  createGame,
  earnedBadgeEvents,
  EngineError,
  isBadgeId,
  MAX_COUNTED_THROWS,
  nextRoundStarter,
  replay,
  scoreOf,
  sipsByPlayer,
  sipsByReason,
  type Action,
  type BadgeId,
  type Dice,
  type DieFace,
  type GameEvent,
  type GameState,
  type PlayerId,
  type PlayerStatus,
} from '../src/index.ts';

interface Rng {
  next(): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
}

function createRng(seed: number): Rng {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(min: number, max: number): number {
      return min + Math.floor(next() * (max - min + 1));
    },
    pick<T>(items: readonly T[]): T {
      return items[Math.floor(next() * items.length)]!;
    },
    chance(p: number): boolean {
      return next() < p;
    },
  };
}

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function rollDie(rng: Rng): DieFace {
  return rng.int(1, 6) as DieFace;
}

function rollDice(rng: Rng): Dice {
  const special = rng.next();
  if (special < 0.08) return [3, 2];
  if (special < 0.14) return [1, 1];
  if (special < 0.2) return [3, 1];
  if (special < 0.26) return [2, 1];
  if (special < 0.34) {
    const f = rng.int(2, 6) as DieFace;
    return [f, f];
  }
  return [rollDie(rng), rollDie(rng)];
}

interface ShadowRound {
  order: PlayerId[];
  idx: number;
  played: Set<PlayerId>;
  countedThrows: number;
  validThrows: number;
  holdUsed: boolean;
  lastDice: Dice | null;
}

interface ShadowState {
  status: Map<PlayerId, PlayerStatus>;
  seatOrder: PlayerId[];
  completedRounds: number;
  lastRoundFinalPlayer: PlayerId | null;
  round: ShadowRound | null;
}

function pickNextStarterShadow(
  seats: readonly PlayerId[],
  participants: readonly PlayerId[],
  last: PlayerId,
): PlayerId {
  if (participants.includes(last)) return last;
  const from = seats.indexOf(last);
  if (from === -1) return participants[0]!;
  for (let i = 1; i <= seats.length; i++) {
    const id = seats[(from + i) % seats.length]!;
    if (participants.includes(id)) return id;
  }
  return participants[0]!;
}

function advanceShadow(sh: ShadowState): void {
  const r = sh.round!;
  r.idx += 1;
  if (r.idx < r.order.length) {
    r.countedThrows = 0;
    r.validThrows = 0;
    r.holdUsed = false;
    r.lastDice = null;
    return;
  }
  sh.completedRounds += 1;
  sh.lastRoundFinalPlayer = r.order[r.order.length - 1]!;
  sh.round = null;
}

function generateGameActions(seed: number): Action[] {
  const rng = createRng(seed);
  const playerCount = rng.int(2, 12);
  const actions: Action[] = [];
  const sh: ShadowState = {
    status: new Map(),
    seatOrder: [],
    completedRounds: 0,
    lastRoundFinalPlayer: null,
    round: null,
  };
  let nextPlayerNum = playerCount;

  for (let i = 0; i < playerCount; i++) {
    const id = `p${i}`;
    actions.push({ type: 'addPlayer', id, name: id });
    sh.status.set(id, 'active');
    sh.seatOrder.push(id);
  }

  const maxSteps = rng.int(10, 26);
  for (let step = 0; step < maxSteps; step++) {
    const allIds = sh.seatOrder;
    if (sh.round === null) {
      let activeOrJoining = 0;
      for (const id of allIds) {
        const st = sh.status.get(id)!;
        if (st === 'active' || st === 'joining') activeOrJoining += 1;
      }
      const roll = rng.next();
      if (allIds.length < 12 && roll < 0.08) {
        const id = `p${nextPlayerNum++}`;
        const seatIndex = rng.chance(0.5) ? rng.int(0, allIds.length) : undefined;
        actions.push(
          seatIndex === undefined ? { type: 'addPlayer', id, name: id } : { type: 'addPlayer', id, name: id, seatIndex },
        );
        sh.status.set(id, 'active');
        sh.seatOrder.splice(seatIndex ?? sh.seatOrder.length, 0, id);
        continue;
      }
      if (roll < 0.16 && allIds.length >= 2) {
        const shuffled = [...allIds];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = rng.int(0, i);
          const tmp = shuffled[i]!;
          shuffled[i] = shuffled[j]!;
          shuffled[j] = tmp;
        }
        actions.push({ type: 'setSeatOrder', seatOrder: [...shuffled] });
        sh.seatOrder = shuffled;
        continue;
      }
      if (roll < 0.24) {
        const absent = allIds.filter((id) => sh.status.get(id) === 'absent');
        if (absent.length > 0) {
          const id = rng.pick(absent);
          actions.push({ type: 'rejoin', playerId: id });
          sh.status.set(id, 'active');
          continue;
        }
      }
      if (roll < 0.3 && activeOrJoining > 2) {
        const nonAbsent = allIds.filter((id) => sh.status.get(id) !== 'absent');
        if (nonAbsent.length > 2) {
          const id = rng.pick(nonAbsent);
          actions.push({ type: 'leave', playerId: id });
          sh.status.set(id, 'absent');
          continue;
        }
      }
      if (activeOrJoining < 2) {
        const rejoinable = allIds.filter((id) => {
          const st = sh.status.get(id)!;
          return st === 'absent' || st === 'leaving';
        });
        if (rejoinable.length > 0) {
          const id = rng.pick(rejoinable);
          actions.push({ type: 'rejoin', playerId: id });
          sh.status.set(id, 'active');
          continue;
        }
        if (allIds.length < 12) {
          const id = `p${nextPlayerNum++}`;
          actions.push({ type: 'addPlayer', id, name: id });
          sh.status.set(id, 'active');
          sh.seatOrder.push(id);
          continue;
        }
        break;
      }

      for (const id of sh.seatOrder) {
        const st = sh.status.get(id)!;
        if (st === 'joining') sh.status.set(id, 'active');
        else if (st === 'leaving') sh.status.set(id, 'absent');
      }
      const participants = sh.seatOrder.filter((id) => sh.status.get(id) === 'active');
      let starter: PlayerId;
      if (sh.completedRounds === 0 || sh.lastRoundFinalPlayer === null || rng.chance(0.25)) {
        starter = rng.pick(participants);
        actions.push({ type: 'startRound', starterId: starter });
      } else {
        starter = pickNextStarterShadow(sh.seatOrder, participants, sh.lastRoundFinalPlayer);
        actions.push({ type: 'startRound' });
      }
      const at = participants.indexOf(starter);
      const order = [...participants.slice(at), ...participants.slice(0, at)];
      sh.round = {
        order,
        idx: 0,
        played: new Set(),
        countedThrows: 0,
        validThrows: 0,
        holdUsed: false,
        lastDice: null,
      };
      continue;
    }

    const r = sh.round;
    const roll = rng.next();

    if (roll < 0.03 && allIds.length < 12) {
      const id = `p${nextPlayerNum++}`;
      const seatIndex = rng.int(0, allIds.length);
      actions.push({ type: 'addPlayer', id, name: id, seatIndex });
      sh.status.set(id, 'joining');
      sh.seatOrder.splice(seatIndex, 0, id);
      continue;
    }
    if (roll < 0.06) {
      const nonAbsent = allIds.filter((id) => sh.status.get(id) !== 'absent');
      if (nonAbsent.length > 0) {
        const id = rng.pick(nonAbsent);
        actions.push({ type: 'leave', playerId: id });
        const st = sh.status.get(id)!;
        if (st === 'joining') sh.status.set(id, 'absent');
        else if (r.order.includes(id)) sh.status.set(id, 'leaving');
        else sh.status.set(id, 'absent');
        continue;
      }
    }
    if (roll < 0.09) {
      const rejoinable = allIds.filter((id) => {
        const st = sh.status.get(id)!;
        return st === 'absent' || st === 'leaving';
      });
      if (rejoinable.length > 0) {
        const id = rng.pick(rejoinable);
        actions.push({ type: 'rejoin', playerId: id });
        sh.status.set(id, sh.status.get(id) === 'leaving' ? 'active' : 'joining');
        continue;
      }
    }
    if (roll < 0.12) {
      const nonAbsent = allIds.filter((id) => sh.status.get(id) !== 'absent');
      if (nonAbsent.length > 0) {
        const id = rng.pick(nonAbsent);
        actions.push({ type: 'quit', playerId: id });
        sh.status.set(id, 'absent');
        if (r.order.includes(id)) {
          if (r.order[r.idx] === id) {
            r.played.add(id);
            advanceShadow(sh);
          } else if (!r.played.has(id)) {
            r.order = r.order.filter((x) => x !== id);
          }
        }
        continue;
      }
    }
    if (roll < 0.15) {
      actions.push({ type: 'skipTurn' });
      r.played.add(r.order[r.idx]!);
      advanceShadow(sh);
      continue;
    }
    if (roll < 0.21) {
      actions.push({ type: 'invalidThrow' });
      continue;
    }
    if (roll < 0.27) {
      const flags: [boolean, boolean][] = [
        [true, false],
        [false, true],
        [true, true],
      ];
      actions.push({ type: 'cockedThrow', cocked: rng.pick(flags) });
      continue;
    }
    if (roll < 0.48 && r.lastDice !== null) {
      actions.push({ type: 'stop' });
      r.played.add(r.order[r.idx]!);
      advanceShadow(sh);
      continue;
    }
    let dice: Dice;
    let heldValue: DieFace | undefined;
    if (!r.holdUsed && r.lastDice !== null && rng.chance(0.3)) {
      heldValue = rng.pick(r.lastDice);
      const other = rollDie(rng);
      dice = rng.chance(0.5) ? [heldValue, other] : [other, heldValue];
      r.holdUsed = true;
    } else {
      dice = rollDice(rng);
    }
    actions.push(heldValue === undefined ? { type: 'throw', dice } : { type: 'throw', dice, heldValue });
    const score = scoreOf(dice[0], dice[1]);
    r.validThrows += 1;
    if (score !== 32) r.countedThrows += 1;
    r.lastDice = dice;
    if (r.countedThrows >= MAX_COUNTED_THROWS) {
      r.played.add(r.order[r.idx]!);
      advanceShadow(sh);
    }
  }

  return actions;
}

const BADGE_RANK = new Map<BadgeId, number>(BADGE_IDS.map((id, idx) => [id, idx]));

function checkStateInvariants(state: GameState, context: string): void {
  const playerIds = Object.keys(state.players);
  assert(state.seatOrder.length === playerIds.length, `${context}: seatOrder length`);
  const seen = new Set(state.seatOrder);
  assert(seen.size === playerIds.length, `${context}: seatOrder unique`);
  for (const id of playerIds) {
    assert(seen.has(id), `${context}: seatOrder includes ${id}`);
  }
  if (state.witch !== null) {
    assert(state.players[state.witch.playerId] !== undefined, `${context}: witch exists`);
    assert(state.witch.appointedInRound >= 1, `${context}: witch appointedInRound`);
  }
  if (state.completedRounds > 0) {
    assert(state.lastRoundFinalPlayer !== null, `${context}: lastRoundFinalPlayer non-null`);
    assert(state.players[state.lastRoundFinalPlayer] !== undefined, `${context}: lastRoundFinalPlayer exists`);
  }
  if (state.round !== null) {
    const r = state.round;
    assert(r.number === state.completedRounds + 1, `${context}: round number`);
    assert(r.order.length >= 1, `${context}: round order non-empty`);
    const doneCount = r.results.length + r.skipped.length;
    assert(doneCount < r.order.length, `${context}: doneCount < order.length`);
    assert(r.order[doneCount] === r.turn.playerId, `${context}: active turn matches order`);
    assert(r.turn.countedThrows < MAX_COUNTED_THROWS, `${context}: countedThrows < max`);
    assert(r.turn.validThrows >= r.turn.countedThrows, `${context}: validThrows >= countedThrows`);
    let validCount = 0;
    let countedCount = 0;
    for (const tr of r.turn.throws) {
      if (tr.score !== null) validCount += 1;
      if (tr.counted) countedCount += 1;
    }
    assert(r.turn.validThrows === validCount, `${context}: validThrows tally`);
    assert(r.turn.countedThrows === countedCount, `${context}: countedThrows tally`);
    if (r.turn.validThrows === 0) {
      assert(r.turn.lastDice === null && r.turn.lastScore === null && !r.turn.holdUsed, `${context}: fresh turn`);
    } else {
      assert(r.turn.lastDice !== null && r.turn.lastScore !== null, `${context}: thrown turn`);
    }
  }
}

function checkDrinkConservation(events: readonly GameEvent[], context: string): void {
  const byPlayer = sipsByPlayer(events);
  const byReason = sipsByReason(events);
  const manual: Record<PlayerId, number> = {};
  for (const e of events) {
    if (e.type !== 'drink') continue;
    assert(e.sips > 0, `${context}: positive sips`);
    assert(e.playerIds.length > 0, `${context}: non-empty drink playerIds`);
    for (const id of e.playerIds) {
      manual[id] = (manual[id] ?? 0) + e.sips;
    }
  }
  const byPlayerKeys = Object.keys(byPlayer);
  assert(byPlayerKeys.length === Object.keys(manual).length, `${context}: sipsByPlayer key count`);
  for (const id of byPlayerKeys) {
    assert(byPlayer[id] === manual[id], `${context}: sipsByPlayer[${id}] matches manual`);
    const reasons = byReason[id];
    assert(reasons !== undefined, `${context}: sipsByReason[${id}] exists`);
    let sum = 0;
    for (const count of Object.values(reasons)) {
      if (count !== undefined) sum += count;
    }
    assert(sum === byPlayer[id], `${context}: sipsByReason sum matches sipsByPlayer[${id}]`);
  }
  assert(Object.keys(byReason).length === byPlayerKeys.length, `${context}: sipsByReason key count`);
}

function checkNoMidRoundDrinksForAbsent(events: readonly GameEvent[], context: string): void {
  const status = new Map<PlayerId, PlayerStatus>();
  for (const e of events) {
    if (e.type === 'playerAdded' || e.type === 'playerStatusChanged') {
      status.set(e.playerId, e.status);
    } else if (e.type === 'drink') {
      if (e.reason === 'everyoneElse' || e.reason === 'witchToast' || e.reason === 'witchDouble') {
        for (const id of e.playerIds) {
          assert(status.get(id) !== 'absent', `${context}: absent player ${id} received ${e.reason}`);
        }
      }
    }
  }
}

function checkBadgeInvariants(events: readonly GameEvent[], context: string, deep: boolean): void {
  const first = earnedBadgeEvents(events);
  const seenKeys = new Set<string>();
  for (let i = 0; i < first.length; i++) {
    const a = first[i]!;
    assert(isBadgeId(a.badgeId), `${context}: valid badgeId`);
    assert(a.badgeId !== 'apprentice', `${context}: apprentice never emitted`);
    assert(a.eventIndex >= 0 && a.eventIndex < events.length, `${context}: eventIndex bounds`);
    const key = `${a.playerId}:${a.badgeId}`;
    assert(!seenKeys.has(key), `${context}: duplicate badge ${key}`);
    seenKeys.add(key);
  }
  if (!deep) return;
  let holding21: string | null = null;
  const daredevils = new Set<string>();
  for (const e of events) {
    if (e.type === 'turnStarted' || e.type === 'turnEnded') holding21 = null;
    if (e.type !== 'thrown' && e.type !== 'invalidThrow' && e.type !== 'cockedThrow') continue;
    if (holding21 === e.playerId) daredevils.add(e.playerId);
    if (e.type === 'thrown' && e.score === 21) holding21 = e.playerId;
  }
  const awardedDaredevils = first.filter((a) => a.badgeId === 'daredevil').map((a) => a.playerId);
  assert([...daredevils].sort().join() === awardedDaredevils.sort().join(), `${context}: B9 daredevil matches T6 throws`);
  const second = earnedBadgeEvents(events);
  assert(first.length === second.length, `${context}: earnedBadgeEvents idempotent length`);
  for (let i = 0; i < first.length; i++) {
    const a = first[i]!;
    const b = second[i]!;
    assert(a.playerId === b.playerId && a.badgeId === b.badgeId && a.eventIndex === b.eventIndex, `${context}: idempotent item`);
  }
  const grouped = badgesByPlayer(events);
  for (const list of Object.values(grouped)) {
    for (let i = 1; i < list.length; i++) {
      assert(BADGE_RANK.get(list[i]!)! > BADGE_RANK.get(list[i - 1]!)!, `${context}: badge order`);
    }
  }
}

function checkBadgePrefixMonotonicity(
  events: readonly GameEvent[],
  samplePoints: readonly number[],
  context: string,
): void {
  const full = earnedBadgeEvents(events);
  const fullMap = new Map<string, number>();
  for (const item of full) {
    fullMap.set(`${item.playerId}:${item.badgeId}`, item.eventIndex);
  }
  const firstEarnedAt = new Map<string, number>();
  let prevCount = 0;
  let timestamp = 1_700_000_000_000;

  for (const k of samplePoints) {
    timestamp += 1000;
    const prefix = events.slice(0, k);
    const earned = earnedBadgeEvents(prefix);
    assert(earned.length >= prevCount, `${context}: monotonic badge count at ${k}`);
    prevCount = earned.length;
    for (const item of earned) {
      const key = `${item.playerId}:${item.badgeId}`;
      assert(fullMap.get(key) === item.eventIndex, `${context}: stable eventIndex for ${key} at ${k}`);
      const existing = firstEarnedAt.get(key);
      if (existing === undefined) {
        firstEarnedAt.set(key, timestamp);
      } else {
        assert(existing <= timestamp, `${context}: monotonic timestamp for ${key}`);
      }
    }
    const repeated = earnedBadgeEvents(prefix);
    assert(repeated.length === earned.length, `${context}: prefix idempotent at ${k}`);
  }
}

describe('engine property fuzzer', () => {
  it('fuzzes 5000 deterministic seeded games across 2-12 players preserving all invariants', () => {
    const totalGames = 5000;
    const rng = createRng(0x5eed1234);

    for (let g = 0; g < totalGames; g++) {
      const seed = ((g + 1) * 2654435761) >>> 0;
      const actions = generateGameActions(seed);
      const replayed = replay(actions);
      const ctx = `seed=${seed}`;

      checkStateInvariants(replayed.state, ctx);
      checkDrinkConservation(replayed.events, ctx);
      checkNoMidRoundDrinksForAbsent(replayed.events, ctx);
      checkBadgeInvariants(replayed.events, ctx, g % 10 === 0);

      if (g % 100 === 0) {
        let seqState = createGame();
        const seqEvents: GameEvent[] = [];
        const checkpoints: string[] = [JSON.stringify(seqState)];
        for (let i = 0; i < actions.length; i++) {
          const action = actions[i]!;
          const before = seqState;
          const step = apply(seqState, action);
          if (action.type === 'cockedThrow' && before.round !== null && step.state.round !== null) {
            assert(step.state.round.turn.holdUsed === before.round.turn.holdUsed, `${ctx}: T7 holdUsed`);
            assert(step.state.round.turn.countedThrows === before.round.turn.countedThrows, `${ctx}: T7 countedThrows`);
            assert(step.state.round.turn.validThrows === before.round.turn.validThrows, `${ctx}: T7 validThrows`);
            assert(step.state.round.turn.lastScore === before.round.turn.lastScore, `${ctx}: T7 lastScore`);
            assert(!step.events.some((e) => e.type === 'drink'), `${ctx}: T7 zero drinks`);
          }
          if (action.type === 'startRound' && action.starterId === undefined && before.round === null) {
            const predicted = nextRoundStarter(before);
            assert(predicted === step.state.round?.order[0], `${ctx}: nextRoundStarter matches`);
          }
          seqState = step.state;
          seqEvents.push(...step.events);
          checkStateInvariants(seqState, `${ctx}@${i + 1}`);
          checkpoints.push(JSON.stringify(seqState));
        }
        assert(JSON.stringify(seqState) === JSON.stringify(replayed.state), `${ctx}: replay state === sequential apply`);
        assert(JSON.stringify(seqEvents) === JSON.stringify(replayed.events), `${ctx}: replay events === sequential apply`);

        const sliceIndices = new Set<number>([0, actions.length]);
        for (let s = 0; s < 4; s++) {
          sliceIndices.add(rng.int(0, actions.length));
        }
        for (const idx of sliceIndices) {
          const sliced = replay(actions.slice(0, idx));
          assert(JSON.stringify(sliced.state) === checkpoints[idx], `${ctx}: undo slice ${idx}`);
        }

        const eventCount = replayed.events.length;
        const points = Array.from(
          new Set([
            0,
            Math.floor(eventCount * 0.25),
            Math.floor(eventCount * 0.5),
            Math.floor(eventCount * 0.75),
            eventCount,
          ]),
        ).sort((a, b) => a - b);
        checkBadgePrefixMonotonicity(replayed.events, points, ctx);
      }
    }
  });

  it('T7: cockedThrow preserves holdUsed before and after hold, with 0 sips', () => {
    const actions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'A' },
      { type: 'addPlayer', id: 'b', name: 'B' },
      { type: 'startRound', starterId: 'a' },
      { type: 'cockedThrow', cocked: [true, false] },
      { type: 'throw', dice: [5, 4] },
      { type: 'cockedThrow', cocked: [false, true] },
      { type: 'throw', dice: [5, 3], heldValue: 5 },
      { type: 'cockedThrow', cocked: [true, true] },
      { type: 'stop' },
    ];
    let state = createGame();
    const events: GameEvent[] = [];
    for (const action of actions) {
      const before = state;
      const res = apply(state, action);
      if (action.type === 'cockedThrow') {
        expect(res.state.round?.turn.holdUsed).toBe(before.round?.turn.holdUsed);
        expect(res.state.round?.turn.countedThrows).toBe(before.round?.turn.countedThrows);
        expect(res.state.round?.turn.validThrows).toBe(before.round?.turn.validThrows);
        expect(res.events).toEqual([
          { type: 'cockedThrow', round: 1, playerId: 'a', cocked: action.cocked },
        ]);
      }
      state = res.state;
      events.push(...res.events);
    }
    expect(replay(actions)).toEqual({ state, events });
    expect(sipsByPlayer(events)).toEqual({});
  });

  it('T2/T4/B2: long 32 streak preserves holdUsed, does not consume throws, and unlocks lucky-32', () => {
    const actions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'A' },
      { type: 'addPlayer', id: 'b', name: 'B' },
      { type: 'startRound', starterId: 'a' },
      { type: 'throw', dice: [6, 3] },
      { type: 'throw', dice: [3, 2], heldValue: 3 },
    ];
    for (let i = 0; i < 20; i++) {
      actions.push({ type: 'throw', dice: [3, 2] });
    }
    actions.push({ type: 'throw', dice: [6, 5] });
    actions.push({ type: 'throw', dice: [4, 2] });

    const { state, events } = replay(actions);
    expect(state.round?.turn.playerId).toBe('b');
    const aThrows = events.filter((e) => e.type === 'thrown' && e.playerId === 'a');
    expect(aThrows.length).toBe(24);
    expect(events.filter((e) => e.type === 'freeThrow').length).toBe(21);
    expect(badgesByPlayer(events)).toEqual({ a: ['lucky-32'] });
  });

  it('T4/T2: holdUsed does not reset after 32 and rejects a second hold', () => {
    const actions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'A' },
      { type: 'addPlayer', id: 'b', name: 'B' },
      { type: 'startRound', starterId: 'a' },
      { type: 'throw', dice: [6, 3] },
      { type: 'throw', dice: [3, 2], heldValue: 3 },
      { type: 'throw', dice: [3, 2] },
    ];
    const before = replay(actions).state;
    expect(before.round?.turn.holdUsed).toBe(true);
    expect(() => apply(before, { type: 'throw', dice: [3, 5], heldValue: 3 })).toThrowError(EngineError);
    try {
      apply(before, { type: 'throw', dice: [3, 5], heldValue: 3 });
    } catch (err) {
      expect((err as EngineError).code).toBe('HOLD_USED');
    }
  });

  it('D4/H1/H3/B5: chained 11 witch dethrones, self-11 preservation, and iron-witch across 10 rounds', () => {
    const actions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'A' },
      { type: 'addPlayer', id: 'b', name: 'B' },
      { type: 'addPlayer', id: 'c', name: 'C' },
      { type: 'startRound', starterId: 'a' },
      { type: 'throw', dice: [1, 1] },
      { type: 'throw', dice: [6, 5] },
      { type: 'stop' },
      { type: 'throw', dice: [1, 1] },
      { type: 'throw', dice: [5, 4] },
      { type: 'stop' },
      { type: 'throw', dice: [1, 1] },
      { type: 'throw', dice: [1, 1] },
      { type: 'stop' },
    ];
    for (let r = 2; r <= 10; r++) {
      actions.push({ type: 'startRound' });
      for (let p = 0; p < 3; p++) {
        actions.push({ type: 'throw', dice: [6, 4] }, { type: 'throw', dice: [5, 3] }, { type: 'stop' });
      }
    }
    const { state, events } = replay(actions);
    expect(state.witch).toEqual({ playerId: 'c', appointedInRound: 1 });
    expect(events.some((e) => e.type === 'drink' && e.reason === 'witchDouble')).toBe(false);
    const toasts = events.filter((e) => e.type === 'drink' && e.reason === 'witchToast');
    expect(toasts.length).toBe(4);
    expect(badgesByPlayer(events).c).toContain('unlucky-11');
    expect(badgesByPlayer(events).c).toContain('iron-witch');
    checkDrinkConservation(events, 'witch-dethrone-chain');
  });

  it('H2/B5: leave resets iron-witch streak across replay and rejoining requires a fresh 10-round streak', () => {
    const actions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'A' },
      { type: 'addPlayer', id: 'b', name: 'B' },
      { type: 'addPlayer', id: 'c', name: 'C' },
      { type: 'startRound', starterId: 'a' },
      { type: 'throw', dice: [1, 1] },
      { type: 'throw', dice: [6, 4] },
      { type: 'stop' },
      { type: 'throw', dice: [6, 5] },
      { type: 'throw', dice: [5, 3] },
      { type: 'stop' },
      { type: 'throw', dice: [6, 5] },
      { type: 'throw', dice: [5, 4] },
      { type: 'stop' },
      { type: 'leave', playerId: 'a' },
      { type: 'startRound' },
      { type: 'throw', dice: [6, 4] },
      { type: 'throw', dice: [5, 3] },
      { type: 'stop' },
      { type: 'throw', dice: [6, 5] },
      { type: 'throw', dice: [5, 4] },
      { type: 'stop' },
      { type: 'rejoin', playerId: 'a' },
    ];
    for (let r = 3; r <= 10; r++) {
      actions.push({ type: 'startRound' });
      for (let p = 0; p < 3; p++) {
        actions.push({ type: 'throw', dice: [6, 4] }, { type: 'throw', dice: [5, 3] }, { type: 'stop' });
      }
    }
    const atRound10 = replay(actions);
    expect(atRound10.state.witch?.playerId).toBe('a');
    expect(badgesByPlayer(atRound10.events).a ?? []).not.toContain('iron-witch');

    actions.push({ type: 'startRound' });
    let activeOrder = replay(actions).state.round!.order;
    for (const pid of activeOrder) {
      if (pid === 'a') {
        actions.push({ type: 'throw', dice: [1, 1] }, { type: 'throw', dice: [6, 4] }, { type: 'stop' });
      } else {
        actions.push({ type: 'throw', dice: [6, 4] }, { type: 'throw', dice: [5, 3] }, { type: 'stop' });
      }
    }
    for (let r = 12; r <= 19; r++) {
      actions.push({ type: 'startRound' });
      for (let p = 0; p < 3; p++) {
        actions.push({ type: 'throw', dice: [6, 4] }, { type: 'throw', dice: [5, 3] }, { type: 'stop' });
      }
    }
    const atRound19 = replay(actions);
    expect(badgesByPlayer(atRound19.events).a ?? []).not.toContain('iron-witch');

    actions.push({ type: 'startRound' });
    activeOrder = replay(actions).state.round!.order;
    for (let p = 0; p < activeOrder.length; p++) {
      actions.push({ type: 'throw', dice: [6, 4] }, { type: 'throw', dice: [5, 3] }, { type: 'stop' });
    }
    const atRound20 = replay(actions);
    expect(badgesByPlayer(atRound20.events).a).toContain('iron-witch');
    checkDrinkConservation(atRound20.events, 'witch-leave-rejoin-b5');
  });

  it('D5/B3: witchDouble on auto-ending 3rd throw of a round emits before turnEnded and roundEnded', () => {
    const actions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'A' },
      { type: 'addPlayer', id: 'b', name: 'B' },
      { type: 'startRound', starterId: 'a' },
      { type: 'throw', dice: [1, 1] },
      { type: 'throw', dice: [2, 2] },
      { type: 'throw', dice: [3, 3] },
      { type: 'throw', dice: [5, 4] },
      { type: 'throw', dice: [6, 4] },
      { type: 'throw', dice: [2, 2] },
      { type: 'startRound' },
      { type: 'throw', dice: [6, 5] },
      { type: 'throw', dice: [6, 4] },
      { type: 'stop' },
      { type: 'throw', dice: [5, 4] },
      { type: 'throw', dice: [6, 3] },
      { type: 'throw', dice: [4, 4] },
    ];
    const { events } = replay(actions);
    const lastRoundEndedIdx = events.map((e) => e.type).lastIndexOf('roundEnded');
    const lastTurnEndedIdx = events.map((e) => e.type).lastIndexOf('turnEnded');
    const lastWitchDoubleIdx = events.reduce(
      (acc, e, idx) => (e.type === 'drink' && e.reason === 'witchDouble' ? idx : acc),
      -1,
    );
    expect(lastWitchDoubleIdx).toBeGreaterThan(-1);
    expect(lastWitchDoubleIdx).toBeLessThan(lastTurnEndedIdx);
    expect(lastTurnEndedIdx).toBeLessThan(lastRoundEndedIdx);
    expect(badgesByPlayer(events).a).toContain('witch-cauldron');
    checkDrinkConservation(events, 'witchDouble-auto-end');
  });

  it('D1/B6: allTwentyOne forces every finishing player to drink and 3 consecutive 21 rounds unlocks high-roller', () => {
    for (const count of [2, 5, 12]) {
      const actions: Action[] = [];
      for (let i = 0; i < count; i++) {
        actions.push({ type: 'addPlayer', id: `p${i}`, name: `P${i}` });
      }
      for (let r = 1; r <= 3; r++) {
        actions.push(r === 1 ? { type: 'startRound', starterId: 'p0' } : { type: 'startRound' });
        for (let i = 0; i < count; i++) {
          actions.push({ type: 'throw', dice: [2, 1] }, { type: 'stop' });
        }
      }
      const { events } = replay(actions);
      const roundEnds = events.filter((e) => e.type === 'roundEnded');
      expect(roundEnds.length).toBe(3);
      for (const re of roundEnds) {
        expect(re.lowest.length).toBe(count);
      }
      const lowestDrinks = events.filter(
        (e): e is Extract<GameEvent, { type: 'drink' }> => e.type === 'drink' && e.reason === 'lowest',
      );
      expect(lowestDrinks.length).toBe(3);
      for (const d of lowestDrinks) {
        expect(d.playerIds.length).toBe(count);
      }
      const badges = badgesByPlayer(events);
      for (let i = 0; i < count; i++) {
        expect(badges[`p${i}`]).toContain('high-roller');
      }
      checkDrinkConservation(events, `all21-${count}`);
    }
  });

  it('D1/R9/R10: fewer than 2 finishing players awards zero lowest-score sips', () => {
    const cases: Action[][] = [
      [
        { type: 'addPlayer', id: 'a', name: 'A' },
        { type: 'addPlayer', id: 'b', name: 'B' },
        { type: 'startRound', starterId: 'a' },
        { type: 'throw', dice: [5, 4] },
        { type: 'throw', dice: [4, 2] },
        { type: 'stop' },
        { type: 'skipTurn' },
      ],
      [
        { type: 'addPlayer', id: 'a', name: 'A' },
        { type: 'addPlayer', id: 'b', name: 'B' },
        { type: 'startRound', starterId: 'a' },
        { type: 'skipTurn' },
        { type: 'skipTurn' },
      ],
      [
        { type: 'addPlayer', id: 'a', name: 'A' },
        { type: 'addPlayer', id: 'b', name: 'B' },
        { type: 'addPlayer', id: 'c', name: 'C' },
        { type: 'startRound', starterId: 'a' },
        { type: 'quit', playerId: 'b' },
        { type: 'quit', playerId: 'c' },
        { type: 'throw', dice: [4, 1] },
        { type: 'throw', dice: [4, 2] },
        { type: 'stop' },
      ],
    ];
    for (const [idx, actions] of cases.entries()) {
      const { state, events } = replay(actions);
      expect(state.round).toBeNull();
      const roundEnd = events.find((e) => e.type === 'roundEnded');
      expect(roundEnd?.lowest, `case ${idx}`).toEqual([]);
      expect(events.some((e) => e.type === 'drink' && e.reason === 'lowest'), `case ${idx}`).toBe(false);
      checkStateInvariants(state, `lt2-${idx}`);
    }
  });

  it('T5/D2: leading-32 cowardice applies only when validThrows === 1', () => {
    const runTurn = (turnActions: Action[]) => {
      const actions: Action[] = [
        { type: 'addPlayer', id: 'a', name: 'A' },
        { type: 'addPlayer', id: 'b', name: 'B' },
        { type: 'startRound', starterId: 'a' },
        ...turnActions,
      ];
      return replay(actions).events;
    };

    const single32 = runTurn([{ type: 'throw', dice: [3, 2] }, { type: 'stop' }]);
    expect(single32.find((e) => e.type === 'turnEnded')?.coward).toBe(true);
    expect(sipsByReason(single32).a?.coward).toBe(1);

    const invalidThen32 = runTurn([{ type: 'invalidThrow' }, { type: 'throw', dice: [3, 2] }, { type: 'stop' }]);
    expect(invalidThen32.find((e) => e.type === 'turnEnded')?.coward).toBe(true);

    const cockedThen32 = runTurn([
      { type: 'cockedThrow', cocked: [true, false] },
      { type: 'throw', dice: [3, 2] },
      { type: 'stop' },
    ]);
    expect(cockedThen32.find((e) => e.type === 'turnEnded')?.coward).toBe(true);

    const two32s = runTurn([{ type: 'throw', dice: [3, 2] }, { type: 'throw', dice: [3, 2] }, { type: 'stop' }]);
    expect(two32s.find((e) => e.type === 'turnEnded')?.coward).toBe(false);
    expect(sipsByReason(two32s).a?.coward).toBeUndefined();

    const thirtyTwoThenNormal = runTurn([
      { type: 'throw', dice: [3, 2] },
      { type: 'throw', dice: [5, 4] },
      { type: 'stop' },
    ]);
    expect(thirtyTwoThenNormal.find((e) => e.type === 'turnEnded')?.coward).toBe(false);

    const normalThen32 = runTurn([
      { type: 'throw', dice: [4, 1] },
      { type: 'throw', dice: [3, 2] },
      { type: 'stop' },
    ]);
    expect(normalThen32.find((e) => e.type === 'turnEnded')?.coward).toBe(false);
  });

  it('B4/B7/P2-02: centurion-100, need-glasses, and absent player drink exclusion', () => {
    const actions: Action[] = [
      { type: 'addPlayer', id: 'a', name: 'A' },
      { type: 'addPlayer', id: 'b', name: 'B' },
      { type: 'addPlayer', id: 'c', name: 'C' },
      { type: 'startRound', starterId: 'a' },
    ];
    for (let i = 0; i < 100; i++) {
      actions.push({ type: 'invalidThrow' });
    }
    actions.push({ type: 'throw', dice: [6, 5] }, { type: 'throw', dice: [6, 4] }, { type: 'stop' });
    actions.push({ type: 'quit', playerId: 'a' });
    actions.push({ type: 'throw', dice: [3, 1] }, { type: 'throw', dice: [1, 1] }, { type: 'stop' });

    const { events } = replay(actions);
    checkNoMidRoundDrinksForAbsent(events, 'p2-02');
    checkDrinkConservation(events, 'centurion-need-glasses');
    const aBadges = badgesByPlayer(events).a ?? [];
    expect(aBadges).toContain('need-glasses');
    expect(aBadges).toContain('centurion-100');
    const points = [0, 5, 10, 50, 105, 150, events.length];
    checkBadgePrefixMonotonicity(events, points, 'centurion-monotonic');
  });

  it('rejects illegal actions with EngineError without mutating input state', () => {
    const base = replay([
      { type: 'addPlayer', id: 'a', name: 'A' },
      { type: 'addPlayer', id: 'b', name: 'B' },
      { type: 'startRound', starterId: 'a' },
    ]).state;
    const snapshot = JSON.stringify(base);
    const badActions: Action[] = [
      { type: 'stop' },
      { type: 'startRound' },
      { type: 'cockedThrow', cocked: [false, false] },
      { type: 'throw', dice: [5, 4], heldValue: 5 },
      { type: 'rejoin', playerId: 'a' },
      { type: 'setSeatOrder', seatOrder: ['b', 'a'] },
    ];
    for (const bad of badActions) {
      expect(() => apply(base, bad)).toThrowError(EngineError);
      expect(JSON.stringify(base)).toBe(snapshot);
    }
  });
});
