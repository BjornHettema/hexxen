import { create } from 'zustand';
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import { EngineError, apply, replay, type Action, type GameEvent, type GameState } from '@hexxen/engine';
import type { GameRecord, Profile, TableConfig } from '../lib/types.ts';
import { seatOrder } from '../lib/table.ts';
import { randomInt, uid } from '../lib/random.ts';

interface GameStore {
  record: GameRecord | null;
  state: GameState | null;
  events: GameEvent[];

  lastEvents: GameEvent[];
  seq: number;
  load: () => Promise<void>;
  start: (players: Profile[], table: TableConfig, location?: string) => void;
  dispatch: (action: Action) => GameEvent[] | null;
  undo: () => void;
  clear: () => void;
}

function persist(record: GameRecord | null) {
  if (record) void idbSet('currentGame', record);
  else void idbDel('currentGame');
}

export const useGame = create<GameStore>((set, get) => ({
  record: null,
  state: null,
  events: [],
  lastEvents: [],
  seq: 0,

  async load() {
    const record = await idbGet<GameRecord>('currentGame');
    if (!record) return;
    try {
      const { state, events } = replay(record.actions);
      set({ record, state, events, lastEvents: [], seq: get().seq + 1 });
    } catch {
      persist(null);
    }
  },

  start(players, table, location) {
    const ids = players.map((p) => p.id);
    const order = seatOrder(table, ids);
    const actions: Action[] = [
      ...players.map((p): Action => ({ type: 'addPlayer', id: p.id, name: p.name })),
      { type: 'setSeatOrder', seatOrder: order },
      { type: 'startRound', starterId: order[randomInt(order.length)]! },
    ];
    const cleanLocation = location?.replace(/\s+/g, ' ').trim().slice(0, 48);
    const record: GameRecord = {
      id: uid(),
      startedAt: Date.now(),
      profileIds: ids,
      table,
      ...(cleanLocation ? { location: cleanLocation } : {}),
      actions,
    };
    const { state, events } = replay(actions);
    set({ record, state, events, lastEvents: events, seq: get().seq + 1 });
    persist(record);
  },

  dispatch(action) {
    const { record, state } = get();
    if (!record || !state) return null;
    try {
      const r = apply(state, action);
      const next: GameRecord = { ...record, actions: [...record.actions, action] };
      set({ record: next, state: r.state, events: [...get().events, ...r.events], lastEvents: r.events, seq: get().seq + 1 });
      persist(next);
      return r.events;
    } catch (e) {
      if (e instanceof EngineError) {
        console.warn('[hexxen] action rejected', e.code, e.message, action);
        return null;
      }
      throw e;
    }
  },

  undo() {
    const { record } = get();
    if (!record) return;

    const setupLength = record.profileIds.length + 2;
    if (record.actions.length <= setupLength) return;
    const actions = record.actions.slice(0, -1);
    const { state, events } = replay(actions);
    const next = { ...record, actions };
    set({ record: next, state, events, lastEvents: [], seq: get().seq + 1 });
    persist(next);
  },

  clear() {
    set({ record: null, state: null, events: [], lastEvents: [], seq: get().seq + 1 });
    persist(null);
  },
}));
