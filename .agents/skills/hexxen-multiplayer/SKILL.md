---
name: hexxen-multiplayer
description: Maintains Hexxen multiplayer room protocol, Cloudflare Durable Object WebSocket hibernation, ephemeral relays, and client reconciliation.
---

# Hexxen Multiplayer, Durable Object & Sync

## Room Protocol & Core (`packages/room`)

- `packages/room/src/protocol.ts` defines the wire contract:
  - `ClientMessage` (`hello`, `addGuest`, `setTable`, `start`, `action`, `skip`, `undo`, `removePlayer`, `quit`, `end`, `dismiss`)
  - `ServerMessage` (`welcome`, `snapshot`, `dismiss`, `error`)
  - `RoomData`, `RoomSnapshot`, `RoomErrorCode`, `MAX_PLAYERS = 12`, `CODE_ALPHABET`, `CODE_PATTERN` (`/^[A-HJ-NP-Z]{4}$/`).
- `packages/room/src/core.ts` (`RoomCore`) owns validation, turn ownership, and engine execution:
  - Input sanitizers/helpers: `parseProfile`, `parseTable`, `seatOrderOf`, `freeSeat`.
  - `TURN_ACTIONS` (`throw`, `invalidThrow`, `stop`) require `ownerId === clientId` for the active turn player; `startRound` allows the `lastRoundFinalPlayer`'s owner or the host.
  - `UNDOABLE` (`throw`, `invalidThrow`, `stop`, `skipTurn`, `startRound`): `undo()` slices `this.data.actions`, increments `this.data.undos`, and replays state via `replay(this.data.actions)`.

## Durable Object WebSocket Hibernation (`apps/worker/src/index.ts`)

- `Room` extends `DurableObject<Env>` with SQLite storage migration `v1`.
- Constructor sets `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))` so client heartbeats do not wake the hibernated DO.
- Per-socket identity is stored with `ws.serializeAttachment({ clientId })` and read with `ws.deserializeAttachment()` across hibernation wakes (`webSocketMessage`, `webSocketClose`, `connectedIds`).
- `ROOM_TTL_MS = 12 * 60 * 60 * 1000` (12 hours): `init()` and persisted mutations refresh `ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS)`. `alarm()` closes sockets with `4000` and calls `ctx.storage.deleteAll()` once idle past TTL.

## Ephemeral Relays vs Persisted State

- Persisted mutations (`result.changed === true`) increment `this.data.version`, update `updatedAt`, write `ctx.storage.put('room', this.data)`, refresh the 12h alarm, and broadcast `snapshot`.
- Ephemeral relays (`result.relay`, currently `{ t: 'dismiss', key }` and planned M3 step 2 live throw trajectory frames) broadcast via `this.broadcast(result.relay, ws)` and return immediately **without** modifying `this.data.actions`, `this.data.version`, or `ctx.storage.put`.

## Client Sync & Reconnect (`apps/web/src/store/online.ts`)

- `useOnline` manages connection lifecycle (`CONNECT_TIMEOUT_MS = 8000`, `PING_EVERY_MS = 15000`, `DEAD_AFTER_MS = 40000`, `WAKE_PROBE_MS = 4000`) and wakes on `visibilitychange`, `online`, `pageshow`, and `focus`.
- **Reconciliation (`reconcile`)**:
  - If local state is empty, `snapshot.undos !== get().undos`, or local actions diverge from server actions, run `hardSync(snapshot)` (full `replay` + increments `resync`, resets `dismissed`).
  - Otherwise apply only trailing server actions via `apply()`, setting `quiet: catchUp || catchingUp()`.
  - `catchingUp()` stays true while `document.visibilityState !== 'visible'` or within `CATCH_UP_MS = 1500` of returning visible so phone wake-ups do not replay old popups/sounds.
- **Optimistic dispatch**: `dispatch(action)` validates turn ownership locally, applies the batch (`setSeatOrder` + `action` on `startRound` if needed) immediately, and sends `{ t: 'action', action }`. Server rejections trigger `hardSync`.
- **Finished game history**: `saveFinished(snapshot)` records completed rooms once using `onlineHistoryId(snapshot)` (`online-${code}-${createdAt}`).

## M3 Step 2 Delta Protocol Contract

When upgrading `ServerMessage` from full snapshots after every action to delta updates:
- Keep the delta shape additive (`version` + new `actions` slice + `events` + `connected`).
- Client checks `msg.version === localVersion + 1` and `undos` parity; any version gap, `undos` change, or `apply` failure falls back cleanly to requesting/reconciling a full `RoomSnapshot` via `hardSync`.
