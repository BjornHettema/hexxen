import { create } from 'zustand';
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import { EngineError, apply, replay, type Action, type GameEvent, type GameState } from '@hexxen/engine';
import {
  seatOrderOf,
  type ClientMessage,
  type ProfileSpec,
  type RoomErrorCode,
  type RoomSnapshot,
  type ServerMessage,
} from '@hexxen/room';
import type { Profile } from '../lib/types.ts';

export type OnlineStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface OnlineError {
  code: RoomErrorCode | 'NETWORK' | 'NOT_FOUND';
  message: string;
  takenColors?: string[];
}

interface SavedRoom {
  code: string;
  profile: ProfileSpec;
}

interface OnlineStore {
  clientId: string | null;
  code: string | null;
  profile: ProfileSpec | null;
  status: OnlineStatus;
  joined: boolean;
  snapshot: RoomSnapshot | null;
  actions: Action[];
  state: GameState | null;
  events: GameEvent[];
  lastEvents: GameEvent[];
  seq: number;
  resync: number;
  error: OnlineError | null;
  init: () => Promise<SavedRoom | null>;
  createRoom: () => Promise<string | null>;
  join: (code: string, profile: ProfileSpec) => void;
  retryColor: (color: string) => void;
  send: (msg: ClientMessage) => void;
  dispatch: (action: Action) => GameEvent[] | null;
  leave: () => void;
  clearError: () => void;
}

const TURN_ACTIONS = new Set<Action['type']>(['throw', 'invalidThrow', 'stop']);

let socket: WebSocket | null = null;
let wanted = false;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function profileSpec(p: Profile): ProfileSpec {
  return { name: p.name, color: p.color, diceStyle: p.diceStyle, pipStyle: p.pipStyle };
}

export function roomLink(code: string): string {
  return `${location.origin}/?room=${code}`;
}

function socketUrl(code: string): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${code}/ws`;
}

function fullReplay(actions: Action[]): { state: GameState | null; events: GameEvent[] } {
  if (actions.length === 0) return { state: null, events: [] };
  return replay(actions);
}

export const useOnline = create<OnlineStore>((set, get) => {
  const rawSend = (msg: ClientMessage) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  };

  const hello = () => {
    const { clientId, profile } = get();
    if (clientId && profile) rawSend({ t: 'hello', clientId, profile });
  };

  const hardSync = (snapshot: RoomSnapshot) => {
    console.warn('[hexxen] resync', get().actions.length, snapshot.actions.length);
    const { state, events } = fullReplay(snapshot.actions);
    set({
      actions: snapshot.actions,
      state,
      events,
      lastEvents: [],
      seq: get().seq + 1,
      resync: get().resync + 1,
    });
  };

  const reconcile = (snapshot: RoomSnapshot) => {
    const local = get().actions;
    const server = snapshot.actions;
    if (local.length === 0 || !get().state) {
      if (server.length > 0 || get().state) hardSync(snapshot);
      return;
    }
    let common = 0;
    while (common < local.length && common < server.length && same(local[common], server[common])) common++;
    if (common === local.length) {
      if (server.length === local.length) return;
      let state = get().state!;
      const fresh: GameEvent[] = [];
      try {
        for (const a of server.slice(common)) {
          const r = apply(state, a);
          state = r.state;
          fresh.push(...r.events);
        }
      } catch {
        hardSync(snapshot);
        return;
      }
      set({ actions: server, state, events: [...get().events, ...fresh], lastEvents: fresh, seq: get().seq + 1 });
      return;
    }
    if (common === server.length) return;
    hardSync(snapshot);
  };

  const persist = (room: SavedRoom | null) => {
    if (room) void idbSet('onlineRoom', room);
    else void idbDel('onlineRoom');
  };

  const stopSocket = () => {
    wanted = false;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    const s = socket;
    socket = null;
    if (s && s.readyState <= WebSocket.OPEN) s.close(1000, 'leave');
  };

  const onMessage = (msg: ServerMessage) => {
    if (msg.t === 'welcome') {
      const { code, profile } = get();
      set({ joined: true, error: null, snapshot: msg.snapshot });
      if (code && profile) persist({ code, profile });
      reconcile(msg.snapshot);
      return;
    }
    if (msg.t === 'snapshot') {
      if (!get().joined) return;
      set({ snapshot: msg.snapshot });
      reconcile(msg.snapshot);
      return;
    }
    const error: OnlineError = msg.takenColors
      ? { code: msg.code, message: msg.message, takenColors: msg.takenColors }
      : { code: msg.code, message: msg.message };
    console.warn('[hexxen] server error', msg.code, msg.message);
    set({ error });
    if (msg.code === 'KICKED' || (msg.code === 'ROOM_ENDED' && !get().joined)) {
      stopSocket();
      persist(null);
      set({ status: 'closed' });
      return;
    }
    if ((msg.code === 'ENGINE' || msg.code === 'NOT_YOUR_TURN' || msg.code === 'WRONG_PHASE') && get().snapshot) {
      hardSync(get().snapshot!);
    }
  };

  const connect = () => {
    const code = get().code;
    if (!code || socket) return;
    wanted = true;
    set({ status: retries > 0 ? 'reconnecting' : 'connecting' });
    const s = new WebSocket(socketUrl(code));
    socket = s;
    s.onopen = () => {
      if (socket !== s) return;
      retries = 0;
      set({ status: 'open' });
      hello();
    };
    s.onmessage = (e) => {
      if (socket !== s || typeof e.data !== 'string') return;
      try {
        onMessage(JSON.parse(e.data) as ServerMessage);
      } catch (err) {
        console.warn('[hexxen] bad server message', err);
      }
    };
    s.onclose = (e) => {
      if (socket !== s) return;
      socket = null;
      if (!wanted || e.code === 4000 || e.code === 4001) {
        set({ status: 'closed' });
        if (e.code === 4000) persist(null);
        return;
      }
      retries += 1;
      set({ status: 'reconnecting' });
      retryTimer = setTimeout(connect, Math.min(8000, 400 * 2 ** Math.min(retries, 5)));
    };
  };

  if (typeof window !== 'undefined') {
    const wake = () => {
      if (!wanted || document.visibilityState !== 'visible') return;
      if (socket && socket.readyState <= WebSocket.OPEN) return;
      socket = null;
      if (retryTimer) clearTimeout(retryTimer);
      connect();
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);
  }

  return {
    clientId: null,
    code: null,
    profile: null,
    status: 'idle',
    joined: false,
    snapshot: null,
    actions: [],
    state: null,
    events: [],
    lastEvents: [],
    seq: 0,
    resync: 0,
    error: null,

    async init() {
      let clientId = await idbGet<string>('clientId');
      if (!clientId) {
        clientId = crypto.randomUUID();
        await idbSet('clientId', clientId);
      }
      set({ clientId });
      return (await idbGet<SavedRoom>('onlineRoom')) ?? null;
    },

    async createRoom() {
      try {
        const res = await fetch('/api/rooms', { method: 'POST' });
        if (!res.ok) throw new Error(String(res.status));
        const { code } = (await res.json()) as { code: string };
        return code;
      } catch (e) {
        set({ error: { code: 'NETWORK', message: String(e) } });
        return null;
      }
    },

    join(code, profile) {
      stopSocket();
      retries = 0;
      set({
        code: code.toUpperCase(),
        profile,
        joined: false,
        snapshot: null,
        actions: [],
        state: null,
        events: [],
        lastEvents: [],
        error: null,
        seq: get().seq + 1,
        resync: get().resync + 1,
      });
      connect();
    },

    retryColor(color) {
      const profile = get().profile;
      if (!profile) return;
      set({ profile: { ...profile, color }, error: null });
      hello();
    },

    send(msg) {
      rawSend(msg);
    },

    dispatch(action) {
      const { state, snapshot, clientId, actions } = get();
      if (!state || !snapshot || !clientId || snapshot.phase !== 'playing') return null;
      if (TURN_ACTIONS.has(action.type)) {
        const current = state.round?.turn.playerId;
        const owner = snapshot.players.find((p) => p.id === current)?.ownerId;
        if (owner !== clientId) return null;
      }
      const batch: Action[] = [];
      if (action.type === 'startRound') {
        const desired = seatOrderOf(snapshot.table, state.seatOrder);
        if (!same(desired, state.seatOrder)) batch.push({ type: 'setSeatOrder', seatOrder: desired });
      }
      batch.push(action);
      let next = state;
      const fresh: GameEvent[] = [];
      try {
        for (const a of batch) {
          const r = apply(next, a);
          next = r.state;
          fresh.push(...r.events);
        }
      } catch (e) {
        if (e instanceof EngineError) {
          console.warn('[hexxen] action rejected', e.code, e.message, action);
          return null;
        }
        throw e;
      }
      set({
        actions: [...actions, ...batch],
        state: next,
        events: [...get().events, ...fresh],
        lastEvents: fresh,
        seq: get().seq + 1,
      });
      rawSend({ t: 'action', action });
      return fresh;
    },

    leave() {
      stopSocket();
      persist(null);
      set({
        code: null,
        joined: false,
        snapshot: null,
        actions: [],
        state: null,
        events: [],
        lastEvents: [],
        status: 'idle',
        error: null,
        seq: get().seq + 1,
        resync: get().resync + 1,
      });
    },

    clearError() {
      set({ error: null });
    },
  };
});
