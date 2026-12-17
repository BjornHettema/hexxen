import { DurableObject } from 'cloudflare:workers';
import { CODE_ALPHABET, CODE_PATTERN, RoomCore, type RoomData, type ServerMessage } from '@hexxen/room';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<Room>;
  PLAYERS: KVNamespace;
}

interface Attachment {
  clientId: string | null;
}

interface PlayerRecord {
  playerId: string;
  displayName: string;
  recoveryCode: string;
  createdAt: number;
  updatedAt: number;
}

const ROOM_TTL_MS = 12 * 60 * 60 * 1000;
const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const RECOVERY_PATTERN = /^HEX-[2-9A-HJ-NP-Z]{4}$/;

function randomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

function randomRecoveryCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const suffix = [...bytes].map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join('');
  return `HEX-${suffix}`;
}

function normalizeRecoveryCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  const full = cleaned.length === 4 ? `HEX-${cleaned}` : cleaned;
  return RECOVERY_PATTERN.test(full) ? full : null;
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await request.json();
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function handleRegisterPlayer(request: Request, env: Env): Promise<Response> {
  if (!env.PLAYERS) return Response.json({ error: 'Player registry unavailable' }, { status: 503 });
  const body = await readJsonBody(request);
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 32) : '';
  const playerId = crypto.randomUUID();
  let recoveryCode: string | null = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = randomRecoveryCode();
    const existing = await env.PLAYERS.get(`code:${candidate}`);
    if (!existing) {
      recoveryCode = candidate;
      break;
    }
  }
  if (!recoveryCode) return Response.json({ error: 'No free recovery code' }, { status: 503 });
  const now = Date.now();
  const record: PlayerRecord = { playerId, displayName, recoveryCode, createdAt: now, updatedAt: now };
  await Promise.all([
    env.PLAYERS.put(`player:${playerId}`, JSON.stringify(record)),
    env.PLAYERS.put(`code:${recoveryCode}`, playerId),
  ]);
  return Response.json(record);
}

async function handleClaimPlayer(request: Request, env: Env): Promise<Response> {
  if (!env.PLAYERS) return Response.json({ error: 'Player registry unavailable' }, { status: 503 });
  const body = await readJsonBody(request);
  const code = normalizeRecoveryCode(body.code ?? body.recoveryCode);
  if (!code) return Response.json({ error: 'Invalid recovery code' }, { status: 400 });
  const playerId = await env.PLAYERS.get(`code:${code}`);
  if (!playerId) return Response.json({ error: 'Recovery code not found' }, { status: 404 });
  const rawRecord = await env.PLAYERS.get(`player:${playerId}`);
  if (rawRecord) {
    try {
      const record = JSON.parse(rawRecord) as PlayerRecord;
      return Response.json(record);
    } catch {
      return Response.json({ playerId, displayName: '', recoveryCode: code, createdAt: 0, updatedAt: 0 });
    }
  }
  return Response.json({ playerId, displayName: '', recoveryCode: code, createdAt: 0, updatedAt: 0 });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/players/register' && request.method === 'POST') {
      return handleRegisterPlayer(request, env);
    }

    if (url.pathname === '/api/players/claim' && request.method === 'POST') {
      return handleClaimPlayer(request, env);
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = randomCode();
        if (await env.ROOMS.getByName(code).init(code)) return Response.json({ code });
      }
      return Response.json({ error: 'No free room code' }, { status: 503 });
    }

    const match = url.pathname.match(/^\/api\/rooms\/([A-Za-z]{4})(\/ws)?$/);
    if (match) {
      const code = match[1]!.toUpperCase();
      if (!CODE_PATTERN.test(code)) return Response.json({ exists: false }, { status: 404 });
      const stub = env.ROOMS.getByName(code);
      if (match[2]) {
        if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected Upgrade: websocket', { status: 426 });
        return stub.fetch(request);
      }
      return Response.json(await stub.info());
    }

    if (url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

export class Room extends DurableObject<Env> {
  private core: RoomCore | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const data = await ctx.storage.get<RoomData>('room');
      if (data) this.core = new RoomCore(data);
    });
  }

  async init(code: string): Promise<boolean> {
    if (this.core) return false;
    const data = RoomCore.create(code);
    await this.ctx.storage.put('room', data);
    this.core = new RoomCore(data);
    await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
    return true;
  }

  async info(): Promise<{ exists: boolean; phase?: string; players?: number }> {
    if (!this.core) return { exists: false };
    return {
      exists: true,
      phase: this.core.data.phase,
      players: this.core.data.players.filter((p) => !p.left).length,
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
    let parsed: unknown;
    try {
      parsed = JSON.parse(message);
    } catch {
      this.send(ws, { t: 'error', code: 'BAD_MESSAGE', message: 'Invalid JSON' });
      return;
    }
    const attachment = (ws.deserializeAttachment() as Attachment | null) ?? { clientId: null };
    const isHello = (parsed as { t?: unknown }).t === 'hello';
    const result = this.core.handle(attachment.clientId, parsed);

    if (result.error) {
      this.send(ws, { t: 'error', ...result.error });
      return;
    }
    if (isHello && result.welcome) {
      const clientId = (parsed as { clientId: string }).clientId;
      ws.serializeAttachment({ clientId } satisfies Attachment);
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
      await this.ctx.storage.put('room', this.core.data);
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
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
    if (isHello && result.welcome) {
      const snapshot = this.core.snapshot(this.connectedIds());
      this.send(ws, { t: 'welcome', you: (parsed as { clientId: string }).clientId, snapshot });
      if (result.changed) this.broadcast({ t: 'snapshot', snapshot, events: result.events ?? [] }, ws);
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
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
      else ws.close();
    } catch {
      return;
    }
    if (this.core) this.broadcast({ t: 'snapshot', snapshot: this.core.snapshot(this.connectedIds(ws)), events: [] }, ws);
  }

  override async alarm(): Promise<void> {
    const updated = this.core?.data.updatedAt ?? 0;
    if (Date.now() - updated < ROOM_TTL_MS && this.ctx.getWebSockets().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS);
      return;
    }
    for (const socket of this.ctx.getWebSockets()) socket.close(4000, 'room expired');
    await this.ctx.storage.deleteAll();
    this.core = null;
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
