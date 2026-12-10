# Hexxen app: plan

Status: M0–M2 done (10 Dec 2026). M3 multi-device step 1 live (10 Dec 2026), see `handoff.md`. Decisions from the question rounds with Bjorn. **Details of the play experience: [`design-v1.md`](design-v1.md).**

## Why

Someone forgot the dice, or you want to keep stats. Hexxen on your phone:

1. **Digital:** realistic 3D dice on a shared virtual tavern table.
2. **Tracker:** you throw real dice, the app calculates everything and keeps stats.

## Product decisions

| Topic | Decision |
|-------|----------|
| Platform | Web app (PWA). Open via link/QR, add to home screen, no app store. |
| 3D | Real physics. Dice can fall off the table (= incapable). Crooked dice come later (with glasses on the table). |
| Devices | **Default: everyone on their own phone**, synced live. Alternative: pass 1 phone around. |
| Throwing | Dice float "in your hand"; holding pulls them to your finger, swipe up throws. Then highlight dice → "Again", or nothing → "Stop". |
| Camera | **Seat mode** (your screen looks from your real place at the table) and **top view**. |
| Setup | Players → table (round/rectangular + size slider, save) → host drags seats along the edge. Determines cameras and turn order. |
| Atmosphere | Tavern, a bit D&D. v1: only the table, realistic; quality high/low/3D off. Environment later. No dice tray. |
| Personalisation | Per player: colour, dice style (v1: Standard, Casino, Stone), faces (pips/numbers). |
| Tracker input | Tap a number per throw (grid with 21 scores). Switchable quick/extended. With multi-device: everyone enters their own throws, or 1 scorekeeper. Always undo. |
| Storage | Local on the phone with history: saved player profiles, review evenings, export. |
| Language | Dutch + English, switched with flag buttons on the home screen. |
| v1 extras | Drink notifications (animation + screen-edge glow in the drinker's colour: all edges on the drinker's phone, the edge facing the drinker on other phones), live sip counter (can be turned off), scoreboard with toggleable parts, sound + vibration, fair-play Witch check, rules screen. |
| Repo | `BjornHettema/hexxen`, public. |
| Hosting | Cloudflare: Pages (app) + Worker with Durable Objects (rooms). |

## Architecture

Monorepo with npm workspaces:

```
packages/engine   pure TypeScript, no DOM. All game rules. Shared by app and server.
apps/web          Vite + React + TypeScript PWA. 3D table, UI, tracker, stats.
apps/rooms        Cloudflare Worker + Durable Object per room (WebSockets).
```

### Engine (`packages/engine`)

- Follows [`rules-engine.md`](rules-engine.md) rule by rule, with tests per rule code.
- State machine: game → round → turn → throw.
- Input = actions (`addPlayer`, `leave`, `rejoin`, `setSeatOrder`, `startRound`, `throw` with optional `heldValue`, `invalidThrow`, `stop`). Output = new state + events (`drink`, `witchAppointed`, `roundEnded`, `fairPlayWarning`, ...).
- State is plain data (serializable): easy to sync, store and replay.
- Knows nothing about 3D or the network. Only receives "throw = 4 and 2, valid".

### 3D table (`apps/web`)

- **react-three-fiber** for the scene, **Rapier** (via `@react-three/rapier`) for physics. Dice textures and wood are generated with canvas (no downloads, works offline).
- Tavern table, dice go straight onto the tabletop. Off the table = invalid. Table shape comes from the table editor.
- Swipe → impulse + spin on the dice. After they stop: read the top face. Off the table → invalid.
- Dice styles per player: v1 Standard, Casino, Stone (medieval); more later. Faces: pips or numbers.
- Camera: seat mode (camera at the seat position of the dot, looking at the centre of the table) and top view. When passing around, the camera moves to the seat of whoever's turn it is.

### Multi-device (`apps/rooms`)

- Room with short code + QR. A Durable Object holds the real game state (the engine runs there).
- **Sharing the throw:** the thrower's phone computes the physics and records the trajectory (position + rotation per die per frame). It sends trajectory + outcome to the room. The room applies the engine and forwards. Other phones replay the trajectory from their own camera. So everyone sees exactly the same throw.
- Trust: group of friends, so the thrower is authoritative for the physics. Anti-cheat is not a goal.
- Reconnecting after screen off: the room sends the full state again.

### Storage (local)

- IndexedDB: player profiles (name, colour, dice style, faces), tables (name, shape, size, seat positions), evenings (event log).
- Stats are computed from the event log: sips per reason, times lowest, Witch appointments and rounds, 21s, 31s, 32 streaks, cowardice, incapable, average score, doubles.
- Export/import as JSON.

### Known limitations

- Vibration: works in Android browsers; iPhone Safari does not support the Vibration API.
- Multi-device needs internet (mobile data is enough). 1-phone mode and tracker work offline.

## Roadmap

| Milestone | Contents |
|-----------|----------|
| **M0** | Repo, docs, engine basics (score, ranking, magic throws). ✅ 10 Dec |
| **M1** | Engine complete: turn/round state machine, all sip events, Witch, fair play, joining/leaving. Full tests. ✅ 10 Dec |
| **M2** | **First playable version (1 phone, 3D).** Web shell (PWA, NL/EN), profiles, setup (players → table → seats), saving tables, 3D table + 3 dice styles, hand throw + highlight/again/stop, camera, quality high/low/off, scoreboard, notifications, rules screen. Then: online via Cloudflare Pages and **first test on a phone**. |
| **M3** | Multi-device rooms on Cloudflare: QR join, host places seats, throw replay, 4th-wall notifications between phones, reconnecting. (Moved forward at Bjorn's request, 10 Dec.) Step 1 (rooms, lobby, guests, synced game, host tools) built 10 Dec; step 2: stream the live throw, reconnect UI, history. |
| **M4** | Tracker (number input) + local stats and history. |
| **M5** | Polish: environment/atmosphere, more dice styles, glasses on the table + crooked dice, easter eggs. Maybe later: AR (Android), Play Store version. |

## Skills and tools per phase

| Phase | Skills |
|-------|--------|
| Always for code | `headroom`, `code-graph`, `engineering:code-review` |
| M1 engine | `engineering:testing-strategy` |
| M2 UI/3D | `modern-web-guidance` (mandatory for HTML/CSS/JS), `frontend-design`, `design-taste-frontend`, `ui-ux-pro-max`, `design-motion-principles`, `design:ux-copy` (NL/EN texts), `design:accessibility-review` (contrast in a dark bar) |
| M4 stats | `dataviz` |
| M3 rooms | `engineering:system-design`, `engineering:architecture` (ADR for sync); Cloudflare plugin (installed: durable-objects, wrangler, workers-best-practices); also for the Pages deploy in M2 |
| Docs | `engineering:documentation` |
| Working method | `skill-creator`: make a `hexxen-dev` skill (setup, testing, push workflow) once M1 is done |
