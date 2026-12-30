import { DurableObject } from 'cloudflare:workers';
import {
  CODE_ALPHABET,
  CODE_PATTERN,
  ROOM_PROTOCOL_VERSION,
  RoomCore,
  seatOrderOf,
  type PushSubData,
  type RoomData,
  type RoomInfo,
  type ServerMessage,
} from '@hexxen/room';
import { nextRoundStarter, type GameEvent } from '@hexxen/engine';
import { getVapidConfig, isValidPushSub, sendWebPush, type PushPayload } from './push.ts';
import {
  allowIpRequest,
  allocateRecoveryCode,
  buildPushPayload,
  checkAdminKey,
  checkUtf8ByteLimit,
  consumeRateToken,
  createRateBucket,
  hydrateRoomFromStorage,
  logEvent,
  mergeBadges,
  normalizeRecoveryCode,
  randomCode,
  readBoundedJsonBody,
  sanitizeBadges,
  splitRoomForStorage,
  upgradeLegacyRecordIfNeeded,
  type PlayerRecord,
  type RateBucket,
} from './helpers.ts';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<Room>;
  PLAYERS: KVNamespace;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
  VAPID_SUBJECT?: string;
  FEEDBACK_ADMIN_KEY?: string;
  FEEDBACK_ADMIN_VERIFIER?: string;
}

interface Attachment {
  clientId: string | null;
  hidden?: boolean;
}

interface StoredPushSub {
  subscription: PushSubData;
  lang: 'nl' | 'en';
}

interface FeedbackItem {
  id: string;
  category: 'bug' | 'idea' | 'text';
  message: string;
  author: string;
  createdAt: number;
  context: Record<string, string | number | boolean>;
}

const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const POKE_COOLDOWN_MS = 15_000;
const FEEDBACK_PREFIX = 'feedback:';
const FEEDBACK_CATS = new Set(['bug', 'idea', 'text']);
const MAX_FEEDBACK_LIST = 40;
const MAX_WS_MESSAGE_BYTES = 65_536;
const MAX_JSON_BODY_BYTES = 4096;

let cachedBuildId: string | null = null;

async function loadBuildId(requestUrl: string, env: Env): Promise<string | undefined> {
  if (cachedBuildId) return cachedBuildId;
  try {
    const res = await env.ASSETS.fetch(new Request(new URL('/version.json', requestUrl)));
    if (!res.ok) return undefined;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('json')) return undefined;
    const data = (await res.json()) as { buildId?: unknown };
    if (typeof data.buildId === 'string' && data.buildId) {
      cachedBuildId = data.buildId;
      return cachedBuildId;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function rateLimited(route: string): Response {
  logEvent('http_rate_limited', { route });
  return Response.json({ error: 'Too many requests' }, { status: 429 });
}

function bodyErrorResponse(route: string, parsed: { status: 400 | 413; error: string }): Response {
  if (parsed.status === 413) {
    logEvent('http_payload_too_large', { route });
  }
  return Response.json({ error: parsed.error }, { status: parsed.status });
}

async function handleRegisterPlayer(request: Request, env: Env): Promise<Response> {
  if (!env.PLAYERS) return Response.json({ error: 'Player registry unavailable' }, { status: 503 });
  const parsed = await readBoundedJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!parsed.ok) return bodyErrorResponse('/api/players/register', parsed);
  const body = parsed.body;
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 32) : '';
  const playerId = crypto.randomUUID();
  const recoveryCode = await allocateRecoveryCode(env.PLAYERS);
  if (!recoveryCode) return Response.json({ error: 'No free recovery code' }, { status: 503 });
  const now = Date.now();
  const badges = sanitizeBadges(body.badges);
  const record: PlayerRecord = {
    playerId,
    displayName,
    recoveryCode,
    ...(Object.keys(badges).length > 0 ? { badges } : {}),
    createdAt: now,
    updatedAt: now,
  };
  await Promise.all([
    env.PLAYERS.put(`player:${playerId}`, JSON.stringify(record)),
    env.PLAYERS.put(`code:${recoveryCode}`, playerId),
  ]);
  return Response.json({ ...record, badges });
}

async function handleClaimPlayer(request: Request, env: Env): Promise<Response> {
  if (!env.PLAYERS) return Response.json({ error: 'Player registry unavailable' }, { status: 503 });
  const parsed = await readBoundedJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!parsed.ok) return bodyErrorResponse('/api/players/claim', parsed);
  const body = parsed.body;
  const code = normalizeRecoveryCode(body.code ?? body.recoveryCode);
  if (!code) return Response.json({ error: 'Invalid recovery code' }, { status: 400 });
  const playerId = await env.PLAYERS.get(`code:${code}`);
  if (!playerId) return Response.json({ error: 'Recovery code not found' }, { status: 404 });
  const rawRecord = await env.PLAYERS.get(`player:${playerId}`);
  if (rawRecord) {
    try {
      const record = JSON.parse(rawRecord) as PlayerRecord;
      const current = await upgradeLegacyRecordIfNeeded(record, env.PLAYERS);
      return Response.json({ ...current, badges: sanitizeBadges(current.badges) });
    } catch {
      return Response.json({ playerId, displayName: '', recoveryCode: code, badges: {}, createdAt: 0, updatedAt: 0 });
    }
  }
  return Response.json({ playerId, displayName: '', recoveryCode: code, badges: {}, createdAt: 0, updatedAt: 0 });
}

async function handleSyncPlayerBadges(request: Request, env: Env): Promise<Response> {
  if (!env.PLAYERS) return Response.json({ error: 'Player registry unavailable' }, { status: 503 });
  const parsed = await readBoundedJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!parsed.ok) return bodyErrorResponse('/api/players/badges', parsed);
  const body = parsed.body;
  const playerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';
  const code = normalizeRecoveryCode(body.recoveryCode ?? body.code);
  if (!playerId || !code) return Response.json({ error: 'Invalid player or recovery code' }, { status: 400 });
  const mappedId = await env.PLAYERS.get(`code:${code}`);
  if (!mappedId || mappedId !== playerId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const rawRecord = await env.PLAYERS.get(`player:${playerId}`);
  if (!rawRecord) return Response.json({ error: 'Player not found' }, { status: 404 });
  let record: PlayerRecord;
  try {
    record = JSON.parse(rawRecord) as PlayerRecord;
  } catch {
    return Response.json({ error: 'Corrupt player record' }, { status: 500 });
  }
  const upgraded = await upgradeLegacyRecordIfNeeded(record, env.PLAYERS);
  const incoming = sanitizeBadges(body.badges);
  const merged = mergeBadges(upgraded.badges, incoming);
  const updatedAt = Date.now();
  const next: PlayerRecord = {
    ...upgraded,
    badges: merged,
    updatedAt,
  };
  await env.PLAYERS.put(`player:${playerId}`, JSON.stringify(next));
  return Response.json({ recoveryCode: next.recoveryCode, badges: merged, updatedAt });
}

function sanitizeContext(raw: unknown): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 16) break;
    const key = k.replace(/[^A-Za-z0-9_]/g, '').slice(0, 24);
    if (!key) continue;
    if (typeof v === 'string') out[key] = v.slice(0, 160);
    else if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
    else if (typeof v === 'boolean') out[key] = v;
    else continue;
    count += 1;
  }
  return out;
}

async function handleCreateFeedback(request: Request, env: Env): Promise<Response> {
  if (!env.PLAYERS) return Response.json({ error: 'Feedback storage unavailable' }, { status: 503 });
  const parsed = await readBoundedJsonBody(request, MAX_JSON_BODY_BYTES);
  if (!parsed.ok) return bodyErrorResponse('/api/feedback', parsed);
  const body = parsed.body;
  const category = typeof body.category === 'string' && FEEDBACK_CATS.has(body.category) ? (body.category as FeedbackItem['category']) : 'idea';
  const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1000) : '';
  if (message.length < 3) return Response.json({ error: 'Message too short' }, { status: 400 });
  const author = typeof body.author === 'string' ? body.author.trim().slice(0, 32) : '';
  const now = Date.now();
  const inv = String(Math.max(0, 9999999999999 - now)).padStart(13, '0');
  const shortId = crypto.randomUUID().slice(0, 8);
  const id = `${inv}-${shortId}`;
  const item: FeedbackItem = {
    id,
    category,
    message,
    author,
    createdAt: now,
    context: sanitizeContext(body.context),
  };
  await env.PLAYERS.put(`${FEEDBACK_PREFIX}${id}`, JSON.stringify(item));
  return Response.json({ ok: true, id });
}

async function handleListFeedback(request: Request, env: Env): Promise<Response> {
  if (!env.PLAYERS) return Response.json({ error: 'Feedback storage unavailable' }, { status: 503 });
  if (!(await checkAdminKey(request, env))) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const rawLimit = Number(params.get('limit'));
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(MAX_FEEDBACK_LIST, Math.floor(rawLimit)) : MAX_FEEDBACK_LIST;
  const cursor = params.get('cursor')?.trim() || undefined;
  const listed = await env.PLAYERS.list({ prefix: FEEDBACK_PREFIX, limit, ...(cursor ? { cursor } : {}) });
  const values = await Promise.all(listed.keys.map((k) => env.PLAYERS.get(k.name)));
  const items: FeedbackItem[] = [];
  for (const raw of values) {
    if (!raw) continue;
    try {
      items.push(JSON.parse(raw) as FeedbackItem);
    } catch {
      continue;
    }
  }
  return Response.json({ items, ...(listed.list_complete ? {} : { cursor: listed.cursor }) });
}

async function handleDeleteFeedback(id: string, request: Request, env: Env): Promise<Response> {
  if (!env.PLAYERS) return Response.json({ error: 'Feedback storage unavailable' }, { status: 503 });
  if (!(await checkAdminKey(request, env))) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!/^\d{13}-[0-9a-f]{8}$/.test(id)) return Response.json({ error: 'Invalid id' }, { status: 400 });
  await env.PLAYERS.delete(`${FEEDBACK_PREFIX}${id}`);
  return Response.json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/players/register' && request.method === 'POST') {
      if (!allowIpRequest(request, 'write')) return rateLimited('/api/players/register');
      return handleRegisterPlayer(request, env);
    }

    if (url.pathname === '/api/players/claim' && request.method === 'POST') {
      if (!allowIpRequest(request, 'claim')) return rateLimited('/api/players/claim');
      return handleClaimPlayer(request, env);
    }

    if (url.pathname === '/api/players/badges' && request.method === 'POST') {
      if (!allowIpRequest(request, 'write')) return rateLimited('/api/players/badges');
      return handleSyncPlayerBadges(request, env);
    }

    if (url.pathname === '/api/push/vapid-key' && request.method === 'GET') {
      const vapid = await getVapidConfig(env.PLAYERS, {
        publicKey: env.VAPID_PUBLIC_KEY,
        privateJwk: env.VAPID_PRIVATE_JWK,
        subject: env.VAPID_SUBJECT,
      });
      if (!vapid) return Response.json({ enabled: false }, { status: 503 });
      return Response.json({ enabled: true, publicKey: vapid.publicKey });
    }

    if (url.pathname === '/api/feedback' && request.method === 'POST') {
      if (!allowIpRequest(request, 'write')) return rateLimited('/api/feedback');
      return handleCreateFeedback(request, env);
    }

    if (url.pathname === '/api/feedback' && request.method === 'GET') {
      return handleListFeedback(request, env);
    }

    const fbMatch = url.pathname.match(/^\/api\/feedback\/(\d{13}-[0-9a-f]{8})$/);
    if (fbMatch && request.method === 'DELETE') {
      return handleDeleteFeedback(fbMatch[1]!, request, env);
    }

    if (url.pathname === '/api/version' && request.method === 'GET') {
      const buildId = await loadBuildId(request.url, env);
      return Response.json(
        { protocol: ROOM_PROTOCOL_VERSION, ...(buildId ? { buildId } : {}) },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      if (!allowIpRequest(request, 'write')) return rateLimited('/api/rooms');
      const parsed = await readBoundedJsonBody(request, MAX_JSON_BODY_BYTES, true);
      if (!parsed.ok) return bodyErrorResponse('/api/rooms', parsed);
      const body = parsed.body;
      const hostClientId = typeof body.hostClientId === 'string' && body.hostClientId.length >= 8 && body.hostClientId.length <= 64
        ? body.hostClientId
        : undefined;
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = randomCode(CODE_ALPHABET, 4);
        if (await env.ROOMS.getByName(code).init(code, hostClientId)) return Response.json({ code });
      }
      return Response.json({ error: 'No free room code' }, { status: 503 });
    }

    if (url.pathname === '/api/rooms/promote' && request.method === 'POST') {
      if (!allowIpRequest(request, 'write')) return rateLimited('/api/rooms/promote');
      const parsed = await readBoundedJsonBody(request, 262_144);
      if (!parsed.ok) return bodyErrorResponse('/api/rooms/promote', parsed);
      const body = parsed.body;
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = randomCode(CODE_ALPHABET, 4);
        const res = await env.ROOMS.getByName(code).promote(code, body);
        if (res.ok) return Response.json({ code: res.code, token: res.token });
        if (res.reason === 'invalid') return Response.json({ error: res.error }, { status: 400 });
      }
      return Response.json({ error: 'No free room code' }, { status: 503 });
    }

    const match = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})(\/ws)?$/);
    if (match) {
      const code = match[1]!.toUpperCase();
      if (!CODE_PATTERN.test(code)) {
        return Response.json({ exists: false, protocol: ROOM_PROTOCOL_VERSION }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
      }
      const stub = env.ROOMS.getByName(code);
      if (match[2]) {
        if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected Upgrade: websocket', { status: 426 });
        return stub.fetch(request);
      }
      const [roomInfo, buildId] = await Promise.all([stub.info(), loadBuildId(request.url, env)]);
      const body: RoomInfo = {
        ...roomInfo,
        protocol: ROOM_PROTOCOL_VERSION,
        ...(buildId ? { buildId } : {}),
      };
      return Response.json(body, {
        status: roomInfo.exists ? 200 : 404,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if (url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  private core: RoomCore | null = null;
  private pushSubs: Record<string, StoredPushSub> = {};
  private pokeMap = new Map<string, number>();
  private lastCoastersJson = '';
  private socketLimits = new WeakMap<WebSocket, { relay: RateBucket; dismiss: RateBucket }>();

  private allowSocketEvent(ws: WebSocket, kind: 'relay' | 'dismiss'): boolean {
    let buckets = this.socketLimits.get(ws);
    if (!buckets) {
      buckets = { relay: createRateBucket(60), dismiss: createRateBucket(10) };
      this.socketLimits.set(ws, buckets);
    }
    if (kind === 'relay') return consumeRateToken(buckets.relay, 60, 45);
    return consumeRateToken(buckets.dismiss, 10, 5);
  }

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const [data, coasters, subs] = await Promise.all([
        ctx.storage.get<RoomData>('room'),
        ctx.storage.get<Record<string, string>>('coasters'),
        ctx.storage.get<Record<string, StoredPushSub>>('pushSubs'),
      ]);
      if (data) this.core = new RoomCore(hydrateRoomFromStorage(data, coasters));
      this.lastCoastersJson = JSON.stringify(coasters ?? {});
      if (subs) this.pushSubs = subs;
    });
  }

  async init(code: string, hostClientId?: string): Promise<boolean> {
    if (this.core) return false;
    const data = RoomCore.create(code, Date.now(), hostClientId ?? null);
    await this.ctx.storage.put('room', data);
    this.core = new RoomCore(data);
    this.pushSubs = {};
    this.pokeMap.clear();
    this.lastCoastersJson = '{}';
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
    logEvent('room_created', { code, hasHost: Boolean(hostClientId) });
    return true;
  }

  async promote(
    code: string,
    rawBody: Record<string, unknown>,
  ): Promise<
    | { ok: true; code: string; token: string }
    | { ok: false; reason: 'taken' }
    | { ok: false; reason: 'invalid'; error: string }
  > {
    if (this.core) return { ok: false, reason: 'taken' };
    const promoted = RoomCore.promote({
      code,
      hostClientId: rawBody.hostClientId as string,
      phase: rawBody.phase as 'lobby' | 'playing',
      host: rawBody.host as { id: string; profile: RoomData['players'][number] },
      ...(Array.isArray(rawBody.guests)
        ? { guests: rawBody.guests as { id: string; profile: RoomData['players'][number] }[] }
        : {}),
      table: rawBody.table as RoomData['table'],
      ...(typeof rawBody.location === 'string' ? { location: rawBody.location } : {}),
      ...(Array.isArray(rawBody.actions) ? { actions: rawBody.actions as RoomData['actions'] } : {}),
    });
    if ('error' in promoted) return { ok: false, reason: 'invalid', error: promoted.error };
    const { room, coasters } = splitRoomForStorage(promoted.data);
    const coastersJson = JSON.stringify(coasters);
    const writes: Promise<void>[] = [
      this.ctx.storage.put('room', room),
      this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS),
    ];
    if (Object.keys(coasters).length > 0) {
      writes.push(this.ctx.storage.put('coasters', coasters));
    }
    await Promise.all(writes);
    this.core = new RoomCore(promoted.data);
    this.pushSubs = {};
    this.pokeMap.clear();
    this.lastCoastersJson = coastersJson;
    logEvent('room_promoted', {
      code,
      phase: promoted.data.phase,
      players: promoted.data.players.length,
      actions: promoted.data.actions.length,
    });
    return { ok: true, code, token: promoted.hostToken };
  }

  async info(): Promise<Omit<RoomInfo, 'protocol' | 'buildId'>> {
    if (!this.core) return { exists: false };
    const hostId = this.core.data.hostId;
    const active = this.core.data.players.filter((p) => !p.left);
    const host = active.find((p) => !p.guest && (p.id === hostId || p.ownerId === hostId)) ?? active[0];
    const claimableSeats = active
      .filter((p) => p.guest && p.ownerId === hostId)
      .map((p) => ({ id: p.id, name: p.name, color: p.color }));
    return {
      exists: true,
      phase: this.core.data.phase,
      players: active.length,
      ...(host?.name ? { hostName: host.name } : {}),
      ...(this.core.data.location ? { location: this.core.data.location } : {}),
      takenColors: active.map((p) => p.color),
      ...(claimableSeats.length > 0 ? { claimableSeats } : {}),
    };
  }

  override async fetch(): Promise<Response> {
    if (!this.core) return new Response('Room not found', { status: 404 });
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ clientId: null } satisfies Attachment);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (!this.core || typeof message !== 'string') return;
    const sizeCheck = checkUtf8ByteLimit(message, MAX_WS_MESSAGE_BYTES);
    if (!sizeCheck.ok) {
      logEvent('ws_message_too_large', { code: this.core.data.code, bytes: sizeCheck.bytes });
      this.send(ws, { t: 'error', code: 'BAD_MESSAGE', message: 'Message too large' });
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(message);
    } catch {
      this.send(ws, { t: 'error', code: 'BAD_MESSAGE', message: 'Invalid JSON' });
      return;
    }
    const attachment = (ws.deserializeAttachment() as Attachment | null) ?? { clientId: null };
    const msgType = (parsed as { t?: unknown }).t;
    if (msgType === 'visibility') {
      const hidden = !!(parsed as { hidden?: unknown }).hidden;
      ws.serializeAttachment({ ...attachment, hidden } satisfies Attachment);
      return;
    }
    if (msgType === 'pushSubscribe') {
      if (!attachment.clientId) return;
      const rawSub = (parsed as { subscription?: unknown }).subscription;
      if (!isValidPushSub(rawSub)) return;
      const lang = (parsed as { lang?: unknown }).lang === 'en' ? 'en' : 'nl';
      this.pushSubs[attachment.clientId] = { subscription: rawSub, lang };
      await this.ctx.storage.put('pushSubs', this.pushSubs);
      return;
    }
    if (msgType === 'pushUnsubscribe') {
      if (!attachment.clientId || !(attachment.clientId in this.pushSubs)) return;
      delete this.pushSubs[attachment.clientId];
      await this.ctx.storage.put('pushSubs', this.pushSubs);
      return;
    }
    if (msgType === 'poke') {
      if (!attachment.clientId || this.core.data.phase !== 'playing') return;
      const poker = this.core.data.players.find(
        (p) => !p.left && !p.guest && (p.id === attachment.clientId || p.ownerId === attachment.clientId),
      );
      if (!poker) return;
      const round = this.core.game.round;
      const targetId = round
        ? round.turn.playerId
        : nextRoundStarter(this.core.game, seatOrderOf(this.core.data.table, this.core.game.seatOrder));
      if (!targetId) return;
      const target = this.core.data.players.find((p) => p.id === targetId && !p.left);
      if (!target || target.ownerId === attachment.clientId) return;
      const key = `${round?.number ?? this.core.game.completedRounds}:${targetId}`;
      const now = Date.now();
      const until = this.pokeMap.get(key) ?? 0;
      if (now < until) {
        this.send(ws, { t: 'poked', playerId: targetId, byName: poker.name, sent: false, cooldownMs: until - now });
        return;
      }
      if (!this.pushSubs[target.ownerId]) {
        this.send(ws, { t: 'poked', playerId: targetId, byName: poker.name, sent: false, cooldownMs: 0 });
        return;
      }
      this.pokeMap.set(key, now + POKE_COOLDOWN_MS);
      if (this.pokeMap.size > 16) {
        const oldest = this.pokeMap.keys().next().value;
        if (oldest) this.pokeMap.delete(oldest);
      }
      this.broadcast({ t: 'poked', playerId: targetId, byName: poker.name, sent: true, cooldownMs: POKE_COOLDOWN_MS }, null);
      this.ctx.waitUntil(this.sendPokePush(target.ownerId, target.name, poker.name));
      return;
    }
    if ((msgType === 'throwFrame' || msgType === 'tableLive') && !this.allowSocketEvent(ws, 'relay')) {
      return;
    }
    if (msgType === 'dismiss' && !this.allowSocketEvent(ws, 'dismiss')) {
      return;
    }
    const isWelcomeMsg = msgType === 'hello' || msgType === 'syncHostRoster';
    const prevPhase = this.core.data.phase;
    const result = this.core.handle(attachment.clientId, parsed);

    if (result.error) {
      this.send(ws, { t: 'error', ...result.error });
      return;
    }
    if (isWelcomeMsg && result.welcome) {
      const clientId = (parsed as { clientId: string }).clientId;
      ws.serializeAttachment({ clientId, hidden: false } satisfies Attachment);
    }
    if (result.relay) {
      this.broadcast(result.relay, ws);
      return;
    }
    if (result.resync) {
      this.send(ws, { t: 'snapshot', snapshot: this.core.snapshot(this.connectedIds()), events: [] });
      return;
    }
    if (result.changed) {
      if (prevPhase !== 'ended' && this.core.data.phase === 'ended') {
        logEvent('room_ended', {
          code: this.core.data.code,
          players: this.core.data.players.length,
          actions: this.core.data.actions.length,
        });
      }
      const { room, coasters } = splitRoomForStorage(this.core.data);
      const coastersJson = JSON.stringify(coasters);
      const writes: Promise<void>[] = [
        this.ctx.storage.put('room', room),
        this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS),
      ];
      if (coastersJson !== this.lastCoastersJson) {
        this.lastCoastersJson = coastersJson;
        writes.push(this.ctx.storage.put('coasters', coasters));
      }
      await Promise.all(writes);
    }
    if (result.kick?.length) {
      for (const socket of this.ctx.getWebSockets()) {
        const att = socket.deserializeAttachment() as Attachment | null;
        if (att?.clientId && result.kick.includes(att.clientId)) {
          this.send(socket, { t: 'error', code: 'KICKED', message: 'You were removed from this room' });
          socket.close(4001, 'kicked');
        }
      }
    }
    if (isWelcomeMsg && result.welcome) {
      const connected = this.connectedIds();
      const snapshot = this.core.snapshot(connected);
      this.send(ws, {
        t: 'welcome',
        you: (parsed as { clientId: string }).clientId,
        ...(result.token ? { token: result.token } : {}),
        snapshot,
      });
      if (result.changed) this.broadcast({ t: 'snapshot', snapshot, events: result.events ?? [] }, ws);
      else this.broadcast({ t: 'presence', connected }, ws);
      return;
    }
    if (result.changed) {
      if (result.delta) {
        this.broadcast(
          {
            t: 'delta',
            version: this.core.data.version,
            prevVersion: result.delta.prevVersion,
            undos: this.core.data.undos,
            actions: result.delta.actions,
            events: result.events ?? [],
            connected: this.connectedIds(),
            ...(result.delta.pendingSeats !== undefined ? { pendingSeats: result.delta.pendingSeats } : {}),
          },
          null,
        );
      } else {
        this.broadcast({ t: 'snapshot', snapshot: this.core.snapshot(this.connectedIds()), events: result.events ?? [] }, null);
      }
      if (result.events?.length && Object.keys(this.pushSubs).length > 0) {
        this.ctx.waitUntil(this.notifyAwayPlayers(result.events));
      }
    }
  }

  private async notifyAwayPlayers(events: GameEvent[]): Promise<void> {
    if (!this.core) return;
    const activeClients = new Set<string>();
    for (const socket of this.ctx.getWebSockets()) {
      const att = socket.deserializeAttachment() as Attachment | null;
      if (att?.clientId && !att.hidden) activeClients.add(att.clientId);
    }
    const ownerOf = new Map<string, { ownerId: string; name: string }>();
    for (const p of this.core.data.players) {
      if (!p.left) ownerOf.set(p.id, { ownerId: p.ownerId, name: p.name });
    }
    const turnFor = new Map<string, string>();
    const drinksFor = new Map<string, { name: string; reason: string }[]>();
    for (const e of events) {
      if (e.type === 'turnStarted') {
        const info = ownerOf.get(e.playerId);
        if (info && !activeClients.has(info.ownerId) && this.pushSubs[info.ownerId]) {
          turnFor.set(info.ownerId, info.name);
        }
      } else if (e.type === 'drink' && e.reason !== 'coward' && e.reason !== 'incapable') {
        for (const pid of e.playerIds) {
          const info = ownerOf.get(pid);
          if (info && !activeClients.has(info.ownerId) && this.pushSubs[info.ownerId]) {
            const list = drinksFor.get(info.ownerId) ?? [];
            list.push({ name: info.name, reason: e.reason });
            drinksFor.set(info.ownerId, list);
          }
        }
      }
    }
    const targets = new Set<string>([...turnFor.keys(), ...drinksFor.keys()]);
    if (targets.size === 0) return;
    const vapid = await getVapidConfig(this.env.PLAYERS, {
      publicKey: this.env.VAPID_PUBLIC_KEY,
      privateJwk: this.env.VAPID_PRIVATE_JWK,
      subject: this.env.VAPID_SUBJECT,
    });
    if (!vapid) return;
    const goneEntries: Array<{ id: string; endpoint: string }> = [];
    await Promise.all(
      [...targets].map(async (clientId) => {
        const entry = this.pushSubs[clientId];
        if (!entry) return;
        const endpoint = entry.subscription.endpoint;
        const payload = buildPushPayload(entry.lang, this.core!.data.code, turnFor.get(clientId) ?? null, drinksFor.get(clientId) ?? []);
        if (!payload) return;
        const res = await sendWebPush(entry.subscription, payload, vapid);
        if (!res.ok) {
          logEvent('push_failed', {
            code: this.core!.data.code,
            status: res.status ?? 0,
            gone: Boolean(res.gone),
          });
        }
        if (res.gone) goneEntries.push({ id: clientId, endpoint });
      }),
    );
    let removed = false;
    for (const { id, endpoint } of goneEntries) {
      if (this.pushSubs[id]?.subscription.endpoint === endpoint) {
        delete this.pushSubs[id];
        removed = true;
      }
    }
    if (removed) await this.ctx.storage.put('pushSubs', this.pushSubs);
  }

  private async sendPokePush(ownerId: string, targetName: string, byName: string): Promise<void> {
    if (!this.core) return;
    const entry = this.pushSubs[ownerId];
    if (!entry) return;
    const endpoint = entry.subscription.endpoint;
    const vapid = await getVapidConfig(this.env.PLAYERS, {
      publicKey: this.env.VAPID_PUBLIC_KEY,
      privateJwk: this.env.VAPID_PRIVATE_JWK,
      subject: this.env.VAPID_SUBJECT,
    });
    if (!vapid) return;
    const code = this.core.data.code;
    const payload: PushPayload = {
      title: 'Hexxen',
      body:
        entry.lang === 'nl'
          ? `${byName} port je: jouw beurt, ${targetName}!`
          : `${byName} poked you: it's your turn, ${targetName}!`,
      tag: `hexxen-${code}-turn`,
      url: `/?room=${code}`,
    };
    const res = await sendWebPush(entry.subscription, payload, vapid, 300);
    if (!res.ok) {
      logEvent('push_failed', {
        code,
        status: res.status ?? 0,
        gone: Boolean(res.gone),
      });
    }
    if (res.gone && this.pushSubs[ownerId]?.subscription.endpoint === endpoint) {
      delete this.pushSubs[ownerId];
      await this.ctx.storage.put('pushSubs', this.pushSubs);
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.socketLimits.delete(ws);
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
      else ws.close();
    } catch {
      void 0;
    }
    if (this.core) this.broadcast({ t: 'presence', connected: this.connectedIds(ws) }, ws);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    this.socketLimits.delete(ws);
    logEvent('ws_error', { code: this.core?.data.code ?? 'unknown' });
    try {
      ws.close(1011, 'socket error');
    } catch {
      void 0;
    }
    if (this.core) this.broadcast({ t: 'presence', connected: this.connectedIds(ws) }, ws);
  }

  override async alarm(): Promise<void> {
    const updated = this.core?.data.updatedAt ?? 0;
    if (Date.now() - updated < ROOM_TTL_MS && this.ctx.getWebSockets().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
      return;
    }
    logEvent('room_expired', {
      code: this.core?.data.code ?? 'unknown',
      actions: this.core?.data.actions.length ?? 0,
    });
    for (const socket of this.ctx.getWebSockets()) socket.close(4000, 'room expired');
    await this.ctx.storage.deleteAll();
    this.core = null;
    this.pushSubs = {};
    this.pokeMap.clear();
    this.lastCoastersJson = '';
  }

  private connectedIds(exclude?: WebSocket): string[] {
    const ids = new Set<string>();
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === exclude) continue;
      const att = socket.deserializeAttachment() as Attachment | null;
      if (att?.clientId) ids.add(att.clientId);
    }
    return [...ids];
  }

  private send(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      return;
    }
  }

  private broadcast(msg: ServerMessage, except: WebSocket | null): void {
    const text = JSON.stringify(msg);
    for (const socket of this.ctx.getWebSockets()) {
      if (socket === except) continue;
      try {
        socket.send(text);
      } catch {
        continue;
      }
    }
  }
}
