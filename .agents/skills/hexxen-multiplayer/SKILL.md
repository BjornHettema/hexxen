---
name: hexxen-multiplayer
description: Maintains Hexxen multiplayer room protocol v3, Cloudflare Durable Object WebSocket hibernation, private session tokens, separate coasters storage, delta/resync recovery, and client reconciliation.
---

# Hexxen Multiplayer, Durable Object & Sync

## Room Protocol & Core (`packages/room`)

- `packages/room/src/protocol.ts` (`ROOM_PROTOCOL_VERSION = 3`) defines the wire contract:
  - `ClientMessage` (`hello`, `addGuest`, `setTable`, `setLocation`, `start`, `action`, `skip`, `undo`, `removePlayer`, `quit`, `end`, `dismiss`, `poke`, `throwFrame`, `tableLive`, `visibility`, `pushSubscribe`, `pushUnsubscribe`, `resync`)
  - `ServerMessage` (`welcome`, `snapshot`, `presence`, `delta`, `dismiss`, `poked`, `throwFrame`, `tableLive`, `error`)
  - `ProfileSpec` carries `name`, `color`, `diceStyle`, `pipStyle`, optional `profileId`, `coasterId`, `coasterShape`, `coasterPhoto`, and `badges?: BadgeId[]`.
  - `RoomData`, `RoomSnapshot`, `RoomErrorCode`, `MAX_PLAYERS = 12`, `CODE_ALPHABET`, `CODE_PATTERN` (`/^[A-HJ-NP-Z]{4}$/`).
- `packages/room/src/core.ts` (`RoomCore`) owns validation, private token auth, turn ownership, and engine execution:
  - Input sanitizers: `parseProfile` (including `badges` sanitization against `BADGE_IDS`), `parseTable`, `parseTurnAction`, `parseThrowFrame`, `parseTableLive`, `seatOrderOf`, `freeSeat`.
  - `TURN_ACTIONS` (`throw`, `invalidThrow`, `cockedThrow`, `stop`) require `ownerId === clientId` for the active turn player; `startRound` allows the `lastRoundFinalPlayer`'s owner or the host.
  - `UNDOABLE` (`throw`, `invalidThrow`, `cockedThrow`, `stop`, `skipTurn`, `startRound`): `undo()` slices `this.data.actions`, increments `this.data.undos`, and replays state via `replay(this.data.actions)`.

## Durable Object WebSocket Hibernation (`apps/worker/src/index.ts`)

- `Room` extends `DurableObject<Env>` with SQLite storage migration `v1`.
- Constructor sets `ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))` so client heartbeats do not wake the hibernated DO.
- Per-socket identity is stored with `ws.serializeAttachment({ clientId, hidden })` and read with `ws.deserializeAttachment()` across hibernation wakes.
- `ROOM_TTL_MS = 24 * 60 * 60 * 1000` (24 hours): `init()` and persisted mutations refresh `ctx.storage.setAlarm(Date.now() + ROOM_TTL_MS)`. `alarm()` closes sockets with `4000` and calls `ctx.storage.deleteAll()` once idle past TTL.
- **Separate coaster storage**: `splitRoomForStorage` / `hydrateRoomFromStorage` (`apps/worker/src/helpers.ts`) persist `coasterPhoto` payloads under DO key `'coasters'` independently from `'room'`, avoiding rewriting large base64 images on every turn action.
- **Atomic promotion & seat claiming**: `POST /api/rooms/promote` (`RoomCore.promote`) persists `'room'` and `'coasters'` atomically to DO SQLite before returning `{ code, token }`. `hello.claimSeatId` keeps `p.id` stable for deterministic engine replay while transferring `p.ownerId` to the claiming phone's `clientId`.

## Ephemeral Relays & Rate Limits vs Persisted State

- Persisted mutations (`result.changed === true`) increment `this.data.version`, update `updatedAt`, persist to DO storage, refresh the 24h alarm, and broadcast `delta` (or full `snapshot` when structural changes occur).
- Ephemeral relays (`result.relay`: `dismiss`, `throwFrame`, `tableLive`) are token-bucket rate-limited per socket (`allowSocketEvent`), broadcast via `this.broadcast(result.relay, ws)`, and return immediately **without** touching DO storage.
- `MAX_WS_MESSAGE_BYTES = 65_536` guards socket ingress.

## Client Sync & Reconnect (`apps/web/src/store/online.ts`, `onlineSync.ts`)

- `useOnline` manages connection lifecycle, session tokens (`token` on `welcome` / `hello`), build-mismatch refresh guards, and wake probes on `visibilitychange`, `online`, `pageshow`, and `focus`.
- **Delta reconciliation**: `applyDelta` verifies `prevVersion === localVersion`, `undos` parity, and valid action replay; any mismatch triggers `{ t: 'resync' }` -> `reconcileSnapshot` / `buildHardSync`.
- **Quiet catch-up**: Suppresses old popups/sounds during wake/reconnect and summarizes missed drinks via `catchUpDrinksFor`.
- **Finished game history**: Records completed rooms once using `onlineHistoryId(snapshot)` (`online-${code}-${createdAt}`), triggering badge reconciliation.
- **Mid-turn `controlsCurrent` watch handover**: `apps/web/src/game/GameScreen.tsx` must watch `controlsCurrent = !!current && src.controls(current)` so mid-turn seat claims immediately transition the previous phone to `'watch'`.
- **View-Transition vs `leave()` race safety**: `document.startViewTransition` runs its state-update callback asynchronously while `useOnline.getState().leave()` flips `onlineIdle` synchronously. Always transition to `'history'` before/atomically with `leave()` and guard `apps/web/src/App.tsx`'s `onlineIdle -> go('home')` effect so `"View results"` never dumps players on Home.
