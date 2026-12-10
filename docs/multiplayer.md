# Multi-phone (M3)

Decisions from the question rounds with Bjorn (10 Dec 2026).

## Decisions

| Topic | Decision |
|-------|----------|
| Joining | QR code, 4-letter code and a share link (`/?room=HXKB`). |
| No phone | Any phone can add guest seats (lobby or in-game menu). A guest belongs to the phone that added it; at the guest's turn that phone shows a full-screen hand-over screen. The owner or the host can remove a guest; a phone that leaves takes its guests along. |
| Profiles | Each phone joins with its own saved profile (name, colour, dice style, faces). |
| Colours | A taken colour cannot join; the joiner picks a free colour first. |
| Host only | Place seats, undo, skip a turn, kick players, start and end the whole game. |
| Others | Can quit; quitting skips their remaining turn this round and removes them from later rounds. |
| Next round | Started by the next starter on their own phone (host as fallback). |
| Watching | Other phones see the throw live from their own seat (step 2). In step 1 they see the result. |
| Disconnect | Others see "reconnecting"; the host gets a Skip button. |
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

## Protocol (JSON over WebSocket)

Client → server: `hello`, `addGuest`, `setTable`, `start`, `action`, `skip`, `undo`, `removePlayer`, `quit`, `end`.
Server → client: `welcome`, `snapshot`, `events`, `error`.

See `packages/room/src/protocol.ts` for the exact shapes.

## Steps

1. Rooms, lobby (QR, code, link, guests, seats), synced play with results, host tools, quit. ← now
2. Live throw streaming, reconnect UI, auto-rejoin, history on every phone.
