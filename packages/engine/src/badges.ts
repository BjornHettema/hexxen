import type { GameEvent, PlayerId, WitchState } from './types.ts';

export type BadgeId =
  | 'unlucky-11'
  | 'lucky-32'
  | 'witch-cauldron'
  | 'centurion-100'
  | 'iron-witch'
  | 'high-roller'
  | 'need-glasses'
  | 'apprentice'
  | 'daredevil';

export const BADGE_IDS: readonly BadgeId[] = [
  'unlucky-11',
  'lucky-32',
  'witch-cauldron',
  'centurion-100',
  'iron-witch',
  'high-roller',
  'need-glasses',
  'apprentice',
  'daredevil',
];

const BADGE_SET = new Set<string>(BADGE_IDS);

export function isBadgeId(value: unknown): value is BadgeId {
  return typeof value === 'string' && BADGE_SET.has(value);
}

export interface EarnedBadgeEvent {
  playerId: PlayerId;
  badgeId: BadgeId;
  eventIndex: number;
}

export function earnedBadgeEvents(events: readonly GameEvent[]): EarnedBadgeEvent[] {
  const participants = new Set<PlayerId>();
  for (const e of events) {
    if (
      e.type === 'playerAdded' ||
      e.type === 'turnStarted' ||
      e.type === 'turnEnded' ||
      e.type === 'thrown' ||
      e.type === 'invalidThrow' ||
      e.type === 'cockedThrow'
    ) {
      participants.add(e.playerId);
    } else if (e.type === 'roundStarted') {
      for (const id of e.order) participants.add(id);
    } else if (e.type === 'roundEnded') {
      for (const r of e.results) participants.add(r.playerId);
    }
  }
  if (participants.size < 2) return [];

  const out: EarnedBadgeEvent[] = [];
  const awarded = new Set<string>();
  const award = (playerId: PlayerId, badgeId: BadgeId, eventIndex: number) => {
    const key = `${playerId}:${badgeId}`;
    if (awarded.has(key)) return;
    awarded.add(key);
    out.push({ playerId, badgeId, eventIndex });
  };

  let witch: WitchState | null = null;
  let activeTurnPlayer: PlayerId | null = null;
  let activeTurn32s = 0;
  let holding21: PlayerId | null = null;
  const witchOwnDoubles = new Map<PlayerId, number>();
  const totalSips = new Map<PlayerId, number>();
  const streak21 = new Map<PlayerId, number>();
  const roundInvalids = new Map<PlayerId, number>();

  for (let i = 0; i < events.length; i++) {
    const e = events[i]!;
    switch (e.type) {
      case 'roundStarted':
        roundInvalids.clear();
        holding21 = null;
        break;
      case 'turnStarted':
        activeTurnPlayer = e.playerId;
        activeTurn32s = 0;
        holding21 = null;
        break;
      case 'cockedThrow':
        if (holding21 === e.playerId) award(e.playerId, 'daredevil', i);
        break;
      case 'invalidThrow': {
        if (holding21 === e.playerId) award(e.playerId, 'daredevil', i);
        const next = (roundInvalids.get(e.playerId) ?? 0) + 1;
        roundInvalids.set(e.playerId, next);
        if (next >= 3) award(e.playerId, 'need-glasses', i);
        break;
      }
      case 'thrown':
        if (holding21 === e.playerId) award(e.playerId, 'daredevil', i);
        if (e.score === 21) holding21 = e.playerId;
        if (e.score === 32) {
          if (activeTurnPlayer !== e.playerId) {
            activeTurnPlayer = e.playerId;
            activeTurn32s = 0;
          }
          activeTurn32s += 1;
          if (activeTurn32s >= 3) award(e.playerId, 'lucky-32', i);
        }
        break;
      case 'turnEnded':
        if (e.score === 11 && !e.coward) award(e.playerId, 'unlucky-11', i);
        if (activeTurnPlayer === e.playerId) {
          activeTurnPlayer = null;
          activeTurn32s = 0;
        }
        holding21 = null;
        break;
      case 'witchAppointed':
        if (!witch || witch.playerId !== e.playerId) {
          witch = { playerId: e.playerId, appointedInRound: e.round };
        }
        break;
      case 'playerStatusChanged':
        if (e.status === 'absent' && witch?.playerId === e.playerId) witch = null;
        break;
      case 'playerQuit':
        if (witch?.playerId === e.playerId) witch = null;
        break;
      case 'drink':
        if (e.reason === 'witchDouble' && e.causedBy !== null && e.playerIds.includes(e.causedBy)) {
          const next = (witchOwnDoubles.get(e.causedBy) ?? 0) + 1;
          witchOwnDoubles.set(e.causedBy, next);
          if (next >= 3) award(e.causedBy, 'witch-cauldron', i);
        }
        for (const id of e.playerIds) {
          const next = (totalSips.get(id) ?? 0) + e.sips;
          totalSips.set(id, next);
          if (next >= 100) award(id, 'centurion-100', i);
        }
        break;
      case 'roundEnded': {
        if (witch && e.round - witch.appointedInRound + 1 >= 10) {
          award(witch.playerId, 'iron-witch', i);
        }
        const hit21 = new Set<PlayerId>();
        for (const r of e.results) {
          if (r.score === 21) hit21.add(r.playerId);
        }
        for (const id of streak21.keys()) {
          if (!hit21.has(id)) streak21.set(id, 0);
        }
        for (const id of hit21) {
          const next = (streak21.get(id) ?? 0) + 1;
          streak21.set(id, next);
          if (next >= 3) award(id, 'high-roller', i);
        }
        break;
      }
      default:
        break;
    }
  }

  return out;
}

export function badgesByPlayer(events: readonly GameEvent[]): Record<PlayerId, BadgeId[]> {
  const rank = new Map<BadgeId, number>(BADGE_IDS.map((id, idx) => [id, idx]));
  const grouped = new Map<PlayerId, BadgeId[]>();
  for (const item of earnedBadgeEvents(events)) {
    const list = grouped.get(item.playerId) ?? [];
    list.push(item.badgeId);
    grouped.set(item.playerId, list);
  }
  const out: Record<PlayerId, BadgeId[]> = {};
  for (const [id, list] of grouped.entries()) {
    out[id] = [...list].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
  }
  return out;
}
