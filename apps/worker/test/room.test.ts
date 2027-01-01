import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProfileSpec, RoomSnapshot, ServerMessage } from '@hexxen/room';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

vi.stubGlobal('WebSocketRequestResponsePair', class {});

const { default: worker, Room } = await import('../src/index.ts');
const { derivePbkdf2Verifier, resetWorkerRateLimits } = await import('../src/helpers.ts');

const HOST = 'host-client-1';
const BAS = 'bas-client-22';
const CAS = 'cas-client-333';
const PHOTO_A = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ';
const PHOTO_B = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvBBBBBBfQ';

const profile = (name: string, color: string, extra: Partial<ProfileSpec> = {}): ProfileSpec => ({
  name,
  color,
  diceStyle: 'standard',
  pipStyle: 'pips',
  ...extra,
});

class FakeSocket {
  sent: ServerMessage[] = [];
  closed: number | null = null;
  attachment: unknown = { clientId: null };
  pingAt: number | null = null;
  send(text: string) {
    if (this.closed !== null) throw new Error('closed');
    this.sent.push(JSON.parse(text) as ServerMessage);
  }
  close(code = 1000) {
    this.closed = code;
  }
  serializeAttachment(value: unknown) {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment() {
    return structuredClone(this.attachment);
  }
  of<T extends ServerMessage['t']>(t: T) {
    return this.sent.filter((m): m is Extract<ServerMessage, { t: T }> => m.t === t);
  }
  last<T extends ServerMessage['t']>(t: T) {
    return this.of(t).at(-1);
  }
}

class FakeState {
  store = new Map<string, unknown>();
  sockets: FakeSocket[] = [];
  storage = {
    get: async (key: string) => structuredClone(this.store.get(key)),
    put: async (key: string, value: unknown) => void this.store.set(key, structuredClone(value)),
    delete: async (key: string) => this.store.delete(key),
    deleteAll: async () => this.store.clear(),
    setAlarm: async (at: number) => void (this.alarmAt = at),
  };
  alarmAt = 0;
  ready: Promise<unknown> = Promise.resolve();
  setWebSocketAutoResponse() {}
  blockConcurrencyWhile(fn: () => Promise<unknown>) {
    this.ready = fn();
  }
  getWebSockets() {
    return this.sockets.filter((s) => s.closed === null);
  }
  waitUntil() {}
  getWebSocketAutoResponseTimestamp(ws: FakeSocket) {
    return ws.pingAt === null ? null : new Date(ws.pingAt);
  }
}

type RoomInstance = InstanceType<typeof Room>;

async function boot(state: FakeState): Promise<RoomInstance> {
  const room = new Room(state as never, {} as never);
  await state.ready;
  return room;
}

async function talk(room: RoomInstance, ws: FakeSocket, msg: Record<string, unknown>) {
  await room.webSocketMessage(ws as never, JSON.stringify(msg));
}

function open(state: FakeState): FakeSocket {
  const ws = new FakeSocket();
  state.sockets.push(ws);
  return ws;
}

async function drop(room: RoomInstance, ws: FakeSocket) {
  ws.closed = 1006;
  await room.webSocketClose(ws as never, 1006, '');
}

function fakeEnv(extra: Record<string, unknown> = {}) {
  const rooms = new Map<string, Promise<RoomInstance>>();
  const states = new Map<string, FakeState>();
  const kv = new Map<string, string>();
  const byName = (name: string) => {
    if (!rooms.has(name)) {
      const state = new FakeState();
      states.set(name, state);
      rooms.set(name, boot(state));
    }
    const room = rooms.get(name)!;
    return {
      init: async (...a: Parameters<RoomInstance['init']>) => (await room).init(...a),
      fetch: async () => ((await room).core ? { status: 101 } : new Response('Room not found', { status: 404 })),
      info: async (...a: Parameters<RoomInstance['info']>) => (await room).info(...a),
    };
  };
  const env = {
    ASSETS: { fetch: async () => new Response('{"buildId":"b1"}', { headers: { 'content-type': 'application/json' } }) },
    ROOMS: { getByName: byName },
    PLAYERS: {
      get: async (k: string) => kv.get(k) ?? null,
      put: async (k: string, v: string) => void kv.set(k, v),
      delete: async (k: string) => void kv.delete(k),
      list: async () => ({ keys: [], list_complete: true }),
    },
    ...extra,
  };
  return { env, rooms, states };
}

const call = (env: unknown, path: string, init: RequestInit = {}) =>
  worker.fetch(new Request(`https://hexxen.example${path}`, init) as never, env as never);

async function createRoom() {
  const ctx = fakeEnv();
  const res = await call(ctx.env, '/api/rooms', { method: 'POST', body: JSON.stringify({ hostClientId: HOST }) });
  const { code, token } = (await res.json()) as { code: string; token: string };
  const room = await ctx.rooms.get(code)!;
  const state = ctx.states.get(code)!;
  return { ...ctx, code, token, room, state };
}

async function lobbyWithGuest() {
  const ctx = await createRoom();
  const host = open(ctx.state);
  await talk(ctx.room, host, {
    t: 'syncHostRoster',
    clientId: HOST,
    token: ctx.token,
    host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
    guests: [{ id: 'prof-bram', profile: profile('Bram', '#c4473a', { coasterPhoto: PHOTO_A }) }],
  });
  const key = host.last('welcome')!.snapshot.inviteKey!;
  return { ...ctx, host, key };
}

beforeEach(() => {
  resetWorkerRateLimits();
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('S-2 draft host hijack over the socket', () => {
  it('returns the host token only from room creation and answers AUTH_FAILED to an impostor', async () => {
    const { room, state, token } = await createRoom();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const attacker = open(state);
    await talk(room, attacker, { t: 'hello', clientId: HOST, profile: profile('Mallory', '#4f8fd6') });
    await talk(room, attacker, { t: 'syncHostRoster', clientId: HOST, host: null, guests: [] });
    await talk(room, attacker, { t: 'end' });
    expect(attacker.of('error').map((e) => e.code)).toEqual(['AUTH_FAILED', 'AUTH_FAILED', 'NOT_JOINED']);
    expect(attacker.of('welcome')).toHaveLength(0);
    expect(JSON.stringify(attacker.sent)).not.toContain(token);
  });

  it('sends no room traffic to sockets that never said hello', async () => {
    const { room, state, host } = await lobbyWithGuest();
    const lurker = open(state);
    await talk(room, host, { t: 'setLocation', location: 'De Hoek' });
    expect(host.last('snapshot')?.snapshot.location).toBe('De Hoek');
    expect(lurker.sent).toEqual([]);
  });
});

describe('S-1 invite key', () => {
  it('hides claimable seats, host name and location from public lookups', async () => {
    const { env, code, key, room, host } = await lobbyWithGuest();
    await talk(room, host, { t: 'setLocation', location: 'De Hoek' });
    for (const headers of [{}, { 'X-Room-Invite': 'AAAAAAAA' }]) {
      const body = (await (await call(env, `/api/rooms/${code}`, { headers })).json()) as Record<string, unknown>;
      expect(Object.keys(body).sort()).toEqual(['buildId', 'exists', 'phase', 'players', 'protocol', 'takenColors']);
    }
    const invited = (await (await call(env, `/api/rooms/${code}`, { headers: { 'X-Room-Invite': key } })).json()) as Record<string, unknown>;
    expect(invited).toMatchObject({
      hostName: 'Anna',
      location: 'De Hoek',
      claimableSeats: [{ id: 'prof-bram', name: 'Bram', color: '#c4473a' }],
    });
  });

  it('rejects keyless claims, notifies the host of a valid claim, and undoes it with unclaimSeat', async () => {
    const { room, state, host, key } = await lobbyWithGuest();
    const bas = open(state);
    const claim = { t: 'hello', clientId: BAS, profile: profile('Bas', '#4f8fd6'), claimSeatId: 'prof-bram' };
    await talk(room, bas, claim);
    expect(bas.last('error')?.code).toBe('SEAT_TAKEN');
    await talk(room, bas, { ...claim, inviteKey: key });
    expect(bas.last('welcome')?.you).toBe(BAS);
    expect(host.of('seatClaimed')).toEqual([{ t: 'seatClaimed', seatId: 'prof-bram', name: 'Bas', previousName: 'Bram' }]);
    expect(bas.of('seatClaimed')).toHaveLength(0);

    await talk(room, host, { t: 'unclaimSeat', playerId: 'prof-bram' });
    expect(bas.last('error')?.code).toBe('KICKED');
    expect(bas.closed).toBe(4001);
    const seat = host.last('snapshot')!.snapshot.players.find((p) => p.id === 'prof-bram');
    expect(seat).toMatchObject({ name: 'Bram', ownerId: HOST, guest: true, left: false });
    expect(host.last('coasters')?.photos).toEqual({ 'prof-bram': PHOTO_A });
  });

  it('delivers a missed claim notice once when the host comes back', async () => {
    const { room, state, host, key, token } = await lobbyWithGuest();
    await drop(room, host);
    const bas = open(state);
    await talk(room, bas, { t: 'hello', clientId: BAS, profile: profile('Bas', '#4f8fd6'), claimSeatId: 'prof-bram', inviteKey: key });
    const hello = { t: 'hello', clientId: HOST, token, profile: profile('Anna', '#d9a441') };
    const back = open(state);
    await talk(room, back, hello);
    expect(back.of('seatClaimed')).toHaveLength(1);
    const again = open(state);
    await talk(room, again, hello);
    expect(again.of('seatClaimed')).toHaveLength(0);
  });

  it('withholds the invite key from members who joined with only the room code', async () => {
    const { room, state, host, key } = await lobbyWithGuest();
    const cas = open(state);
    await talk(room, cas, { t: 'hello', clientId: CAS, profile: profile('Cas', '#5bb37a') });
    await talk(room, host, { t: 'setLocation', location: 'De Hoek' });
    await talk(room, cas, { t: 'resync' });
    expect(cas.last('welcome')?.snapshot.inviteKey).toBeUndefined();
    expect(JSON.stringify(cas.sent)).not.toContain(key);
    expect(host.last('snapshot')?.snapshot.inviteKey).toBe(key);
  });

  it('adds and persists an invite key for rooms stored before protocol 4', async () => {
    const { state } = await lobbyWithGuest();
    const old = state.store.get('room') as Record<string, unknown>;
    delete old.inviteKey;
    await boot(state);
    expect((state.store.get('room') as { inviteKey?: string }).inviteKey).toMatch(/^[2-9A-Z]{8}$/);
  });
});

describe('S-4 and S-5 rate limits', () => {
  it('answers 429 after 20 public room lookups and isolates other addresses', async () => {
    const { env, code } = await createRoom();
    const headers = { 'CF-Connecting-IP': '9.9.9.9' };
    const statuses: number[] = [];
    for (let i = 0; i < 25; i++) statuses.push((await call(env, `/api/rooms/${code}`, { headers })).status);
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(20).every((s) => s === 429)).toBe(true);
    expect((await call(env, `/api/rooms/${code}`, { headers: { 'CF-Connecting-IP': '8.8.4.4' } })).status).toBe(200);
  });

  it('answers 429 after 5 wrong admin keys on list and delete together', async () => {
    const { env } = fakeEnv({ FEEDBACK_ADMIN_KEY: 'right' });
    const headers = { 'X-Admin-Key': 'wrong' };
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await call(env, '/api/feedback', { headers })).status);
    for (let i = 0; i < 3; i++) {
      statuses.push((await call(env, '/api/feedback/0000000000000-deadbeef', { method: 'DELETE', headers })).status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429]);
    expect((await call(env, '/api/feedback', { headers: { 'X-Admin-Key': 'right' } })).status).toBe(429);
  });

  it('does not lock out the real admin while cleaning up many items', async () => {
    const { env } = fakeEnv({ FEEDBACK_ADMIN_KEY: 'right' });
    for (let i = 0; i < 12; i++) {
      const res = await call(env, '/api/feedback/0000000000000-deadbeef', { method: 'DELETE', headers: { 'X-Admin-Key': 'right' } });
      expect(res.status).toBe(200);
    }
  });

  it('ignores the fast key completely once a PBKDF2 verifier is configured', async () => {
    const salt = new Uint8Array(new ArrayBuffer(16)).fill(7);
    const verifier = await derivePbkdf2Verifier('strong', salt, 10000);
    for (const [FEEDBACK_ADMIN_VERIFIER, key, status] of [
      [verifier, 'weak', 401],
      [verifier, 'strong', 200],
      ['broken', 'weak', 401],
    ] as const) {
      const { env } = fakeEnv({ FEEDBACK_ADMIN_KEY: 'weak', FEEDBACK_ADMIN_VERIFIER });
      expect((await call(env, '/api/feedback', { headers: { 'X-Admin-Key': key } })).status).toBe(status);
    }
  });
});

describe('room socket lookups', () => {
  it('limits guessing codes over the socket address but never limits real joins', async () => {
    const { env, code } = await createRoom();
    const headers = { 'CF-Connecting-IP': '7.7.7.7', Upgrade: 'websocket' };
    for (let i = 0; i < 40; i++) expect((await call(env, `/api/rooms/${code}/ws`, { headers })).status).toBe(101);
    const other = code === 'ZZZZ' ? 'YYYY' : 'ZZZZ';
    const statuses: number[] = [];
    for (let i = 0; i < 24; i++) statuses.push((await call(env, `/api/rooms/${other}/ws`, { headers })).status);
    expect(statuses.slice(0, 20).every((s) => s === 404)).toBe(true);
    expect(statuses.slice(20).every((s) => s === 429)).toBe(true);
  });
});

describe('S-6 coaster channel', () => {
  it('sends photos once after welcome and only changed photos later', async () => {
    const { room, state, host } = await lobbyWithGuest();
    const bas = open(state);
    await talk(room, bas, { t: 'hello', clientId: BAS, profile: profile('Bas', '#4f8fd6') });
    expect(bas.of('coasters')).toEqual([{ t: 'coasters', photos: { 'prof-bram': PHOTO_A } }]);
    const hostBefore = host.of('coasters').length;
    await talk(room, host, { t: 'addGuest', profile: profile('Cas', '#5bb37a', { coasterPhoto: PHOTO_B }) });
    const guestId = host.last('snapshot')!.snapshot.players.find((p) => p.name === 'Cas')!.id;
    expect(bas.last('coasters')?.photos).toEqual({ [guestId]: PHOTO_B });
    await talk(room, host, { t: 'setLocation', location: 'Bar' });
    expect(host.of('coasters')).toHaveLength(hostBefore + 1);

    for (const ws of [bas, host]) {
      const snapshots: RoomSnapshot[] = [...ws.of('snapshot'), ...ws.of('welcome')].map((m) => m.snapshot);
      expect(snapshots.length).toBeGreaterThan(0);
      expect(JSON.stringify(snapshots)).not.toContain('data:image');
    }
  });
});

describe('G-1 host takeover', () => {
  async function playing() {
    const ctx = await lobbyWithGuest();
    const bas = open(ctx.state);
    await talk(ctx.room, bas, { t: 'hello', clientId: BAS, profile: profile('Bas', '#4f8fd6') });
    await talk(ctx.room, ctx.host, { t: 'start' });
    return { ...ctx, bas };
  }

  it('refuses claimHost while the host is connected or offline for less than 30 seconds', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { room, host, bas } = await playing();
    await talk(room, bas, { t: 'claimHost' });
    expect(bas.last('error')?.code).toBe('HOST_ACTIVE');
    await drop(room, host);
    expect(bas.last('presence')).toMatchObject({ hostOfflineSince: 1_000_000, serverNow: 1_000_000 });
    vi.setSystemTime(1_029_999);
    await talk(room, bas, { t: 'claimHost' });
    expect(bas.of('error').map((e) => e.code)).toEqual(['HOST_ACTIVE', 'HOST_ACTIVE']);
    expect(bas.last('snapshot')?.snapshot.hostId).toBe(HOST);
  });

  it('transfers the room at 30 seconds, also after a Durable Object restart', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { room, state, host, bas, token } = await playing();
    await drop(room, host);
    const revived = await boot(state);
    vi.setSystemTime(1_030_000);
    await talk(revived, bas, { t: 'claimHost' });
    expect(bas.last('snapshot')?.snapshot).toMatchObject({ hostId: BAS, hostOfflineSince: null });
    expect(state.store.has('hostOfflineSince')).toBe(false);
    expect((state.store.get('room') as { hostId: string }).hostId).toBe(BAS);

    const back = open(state);
    await talk(revived, back, { t: 'hello', clientId: HOST, token, profile: profile('Anna', '#d9a441') });
    expect(back.last('welcome')?.snapshot.hostId).toBe(BAS);
    await talk(revived, back, { t: 'end' });
    expect(back.last('error')?.code).toBe('NOT_HOST');
  });

  it('clears the offline clock when the host returns and needs every host socket gone', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { room, state, host, bas, token } = await playing();
    const second = open(state);
    const hello = { t: 'hello', clientId: HOST, token, profile: profile('Anna', '#d9a441') };
    await talk(room, second, hello);
    await drop(room, host);
    expect(bas.last('presence')?.hostOfflineSince).toBeNull();
    await drop(room, second);
    vi.setSystemTime(1_060_000);
    await talk(room, open(state), hello);
    await talk(room, bas, { t: 'claimHost' });
    expect(bas.last('error')?.code).toBe('HOST_ACTIVE');
  });

  async function runAlarms(room: RoomInstance, state: FakeState, until: number, pinging: FakeSocket[]) {
    let guard = 0;
    while (state.alarmAt <= until && guard++ < 100) {
      vi.setSystemTime(state.alarmAt);
      for (const ws of pinging) ws.pingAt = Date.now() - 1_000;
      await room.alarm();
    }
    vi.setSystemTime(until);
    for (const ws of pinging) ws.pingAt = until - 1_000;
  }

  it('notices a dead host phone whose connection never closed', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { room, state, host, bas } = await playing();
    host.pingAt = 1_010_000;
    await runAlarms(room, state, 1_041_000, [bas]);
    expect(bas.of('presence').some((m) => m.hostOfflineSince !== null)).toBe(false);
    await runAlarms(room, state, 1_050_000, [bas]);
    expect(bas.last('presence')).toMatchObject({ hostOfflineSince: 1_010_000, connected: [BAS] });
    await talk(room, bas, { t: 'claimHost' });
    expect(bas.last('snapshot')?.snapshot.hostId).toBe(BAS);
  });

  it('gives a host with a hidden app 90 seconds and recovers when the phone answers again', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { room, state, host, bas } = await playing();
    await talk(room, host, { t: 'visibility', hidden: true });
    await runAlarms(room, state, 1_080_000, [bas]);
    await talk(room, bas, { t: 'claimHost' });
    expect(bas.last('error')?.code).toBe('HOST_ACTIVE');
    await runAlarms(room, state, 1_100_000, [bas]);
    expect(bas.last('presence')?.hostOfflineSince).toBe(1_000_000);
    await talk(room, host, { t: 'visibility', hidden: false });
    expect(bas.last('presence')).toMatchObject({ hostOfflineSince: null });
  });

  it('keeps an empty room until 24 hours after the last change and then deletes it', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { room, state, host, bas } = await playing();
    await drop(room, host);
    await drop(room, bas);
    const day = 24 * 60 * 60 * 1000;
    vi.setSystemTime(1_000_000 + day - 60_000);
    await room.alarm();
    expect(state.store.has('room')).toBe(true);
    expect(state.alarmAt).toBe(1_000_000 + day);
    vi.setSystemTime(state.alarmAt);
    await room.alarm();
    expect(state.store.size).toBe(0);
  });

  it('refuses sockets that are not an active player', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const { room, state, host, bas } = await playing();
    const lurker = open(state);
    await talk(room, bas, { t: 'quit' });
    await drop(room, host);
    vi.setSystemTime(1_090_000);
    await talk(room, lurker, { t: 'claimHost' });
    await talk(room, bas, { t: 'claimHost' });
    expect(lurker.last('error')?.code).toBe('NOT_JOINED');
    expect(bas.last('error')?.code).toBe('NOT_JOINED');
  });
});
