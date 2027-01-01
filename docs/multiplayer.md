# Multi-phone (M3)

Decisions from the question rounds with Bjorn (10 Dec 2026).

## Decisions

| Topic | Decision |
|-------|----------|
| Joining | QR code and share link (`/?room=HXKB&k=<invite key>`), or the 4-letter code. Only the QR and link can claim a friend's seat. |
| No phone | Any phone can add guest seats (lobby or in-game menu). A guest belongs to the phone that added it; at the guest's turn that phone shows a full-screen hand-over screen. The owner or the host can remove a guest; a phone that leaves takes its guests along. |
| Profiles | Each phone joins with its own saved profile (name, colour, dice style, faces). |
| Colours | A taken colour cannot join; the joiner picks a free colour first. |
| Host only | Place seats, undo, skip a turn, kick players, start and end the whole game. |
| Others | Can quit; quitting skips their remaining turn this round and removes them from later rounds. |
| Next round | Started by the next starter on their own phone (host as fallback). |
| Watching | Other phones see the throw live from their own seat (step 2). In step 1 they see the result. |
| Disconnect | Others see "reconnecting"; the host gets a Skip button. After 30 seconds without the host, any active player can take over as host. |
| Popups | Witch, 31 and round end appear on every phone. Drinkers are shown with a screen-edge glow in their colour: all edges on their own phone, the edge facing them on other phones. |
| History | Saved on every phone. |
| Rejoin | The app remembers the room and reconnects when reopened. |
| Late join | Joins from the next round (rule R6); the host is prompted to place the chair. |

## Architecture

```
packages/engine   game rules (unchanged API + skipTurn and quit)
packages/room     room logic: protocol types + RoomCore (pure TypeScript, tested with vitest)
apps/worker       Cloudflare Worker: static assets, /api/rooms, Durable Object `Room` (WebSocket hibernation)
apps/web          lobby, online game mode
```

- One Durable Object per room, addressed by its code (`getByName(code)`).
- The Durable Object is authoritative: it keeps the player list, table, and the engine action log, validates every message, applies engine actions and broadcasts a full snapshot plus the new events.
- Phones replay the action log locally with the same engine, so every phone shows the same state.
- Permissions: only the owner of the current player may throw or stop; host-only messages are checked server-side.

## Protocol (JSON over WebSocket, version 4)

Client → server: `hello`, `syncHostRoster`, `addGuest`, `setTable`, `setLocation`, `start`, `action`, `skip`, `undo`, `removePlayer`, `unclaimSeat`, `setCoasterPhoto`, `claimHost`, `quit`, `end`, `dismiss`, `poke`, `throwFrame`, `tableLive`, `visibility`, `pushSubscribe`, `pushUnsubscribe`, `resync`.
Server → client: `welcome`, `snapshot`, `delta`, `presence`, `coasters`, `seatClaimed`, `dismiss`, `poked`, `throwFrame`, `tableLive`, `error`.

### Identity and invites

- `POST /api/rooms` with `hostClientId` returns `{ code, token }`. The host must send that token in every `syncHostRoster` and `hello`.
- Every stored token is always enforced. A client id that equals the host id or another player's id is refused without the matching token.
- Each room has an 8-character `inviteKey`. `GET /api/rooms/:code` returns `hostName`, `location` and `claimableSeats` only with a matching `X-Room-Invite` header. Claiming a seat needs the same key in `hello`.
- The key is part of the snapshot for the host and for members who joined with it. Members who typed only the code do not receive it.
- Sockets receive no room traffic before a successful `hello`.

### Photos, presence and limits

- Coaster photos are never in a snapshot. `coasters` sends all photos once after `welcome` and later only changed ones.
- Roster messages carry only a photo tag. The phone uploads a photo with `setCoasterPhoto` when the room does not have it yet.
- A phone counts as offline after 32 seconds without a `ping` or message, or 90 seconds while its app is hidden.
- `presence` and snapshots carry `hostOfflineSince` and `serverNow`, so phones with a wrong clock still show the takeover button at the right moment.
- A room holds at most 4000 actions; from 3800 the host sees a banner to save and start a fresh room.

See `packages/room/src/protocol.ts` for the exact shapes.

## Steps

1. Rooms, lobby (QR, code, link, guests, seats), synced play with results, host tools, quit. ← now
2. Live throw streaming, reconnect UI, auto-rejoin, history on every phone.
