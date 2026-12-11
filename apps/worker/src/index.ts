import { DurableObject } from 'cloudflare:workers';
import { CODE_ALPHABET, CODE_PATTERN, RoomCore, type RoomData, type ServerMessage } from '@hexxen/room';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<Room>;
}

interface Attachment {
  clientId: string | null;
}

const ROOM_TTL_MS = 12 * 60 * 60 * 1000;

function randomCode(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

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
