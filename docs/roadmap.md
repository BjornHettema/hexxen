# Hexxen roadmap

The single task list for this project. Any assistant picking up work should read this file, then `CLAUDE.md` (conventions, checks, deploy) and `handoff.md` (detailed log of what changed and why).

Last updated: 11 Dec 2026.

## How to use this file

- Work top to bottom: milestones are in priority order. Inside a milestone, tasks are roughly in build order.
- Tick a box (`- [x]`) when a task is done, tested and pushed to `main`. Add the date.
- New ideas go to **Backlog**, not into a milestone, until Bjorn picks them.
- Bjorn often sends feedback as a list of small points and says "do not build until I say build". Collect those under **Inbox** first, then build them together when he says so.
- When a decision is needed, ask Bjorn. Do not guess on product questions; the open questions are listed per milestone.

## The project in five lines

- **What:** a phone web app (PWA) for Hexxen, a bar variant of the dice drinking game Mexxen. Digital 3D dice when nobody brought dice, and (planned) a tracker mode for real dice.
- **Who:** Bjorn (product owner, tests on an Android phone, Honor 400 + Chrome). He does not read code.
- **Live:** https://hexxen.bjornhettema.workers.dev, auto-deployed from `main` by Cloudflare Workers Builds.
- **Stack:** npm workspaces. `packages/engine` (pure TypeScript rules, actions in, state + events out), `packages/room` (multiplayer protocol and room logic), `apps/worker` (Cloudflare Worker + Durable Object per room), `apps/web` (Vite + React + react-three-fiber + Rapier, NL/EN).
- **Rules:** `docs/rules.md` (card), `docs/rules-engine.md` (interpretations with rule codes; every code has a test).

## Done

- **M0** Repo, docs, engine basics. 10 Dec 2026
- **M1** Complete rules engine with tests. 10 Dec 2026
- **M2** Playable on one phone: profiles, table editor, 3D dice with physics, camera, scoreboard, popups, sounds, vibration, rules screen, PWA. 10 Dec 2026
- **M3 step 1** Multi-phone play: rooms on Cloudflare, join by QR/code/link, lobby, extra players on any phone, host tools (skip, kick, undo, end), synced game, watch view, reconnect. 10 Dec 2026
- **M3 step 2** Multi-phone finished (11 Dec 2026): live ~30 Hz throw streaming replayed from each watcher's seat with authoritative engine results, per-player `offline`/`reconnecting` presence tags on scoreboard/round/lobby/watch card plus host one-tap skip (no automatic timeout skip), versioned incremental `delta` broadcasts with `resync` -> `snapshot` recovery, and long-pause rejoin fixes + E2E verification (`m3-step2.mjs`). Details in `handoff.md`.
- **Multi-phone test fixes** (10 Dec 2026): host undo syncs to every phone, local-only sounds (11, 31, 32, drink tune), one continue button for the Witch/drinker with a 10 s "waiting for X" countdown elsewhere, Witch double popup for the Witch, quiet catch-up after unlocking, throw ring counts finished throws, watcher camera turns to the active player, join with code from home, QR caption, steady chair size, left players kept in the scoreboard, stronger glow, game-over backdrop. Details in `handoff.md`.
- **11 Dec points** (11 Dec 2026): chairs cannot overlap, table save button in the top corner, score shows 2 s after keeping and the game moves on by itself, dice tumble freely while held, language in Settings, names instead of "Jij" in drink notices, 21 circle centred and in line, light assist made lighter (Settings switch removed). Several games at once: answered yes. Details in `handoff.md`.
- **Feedback rounds** (10 Dec 2026, all built and live): edge glow instead of arrows, Play/Continue home, playing history with sortable stats and location, end game with saved results, keep/lowest confirm, 21/32/31/witch-double/coward/clumsy/water popups and sounds, compact scoreboard with pinned lowest score, throw counter ring, flags for language, cleanup and optimization sweep. Details in `handoff.md`.

## Inbox (collected feedback, not built yet)

_Empty._ Add Bjorn's points here when he says not to build yet.

Low priority, separate track (Bjorn asked to keep it apart):
- [ ] **Vibration works on no phone** in the 3-phone test (test #12, #51), Android with system haptics on included. Investigate on its own later.

Not tested yet: iPhone haptics (#46), iPhone home-screen app (#49).

## Milestone M3 step 2: multi-phone, finished

Goal: playing with several phones at the bar feels as good as one phone.

- [x] **Real multi-phone test with Bjorn** (2026-12-10, 3 phones incl. an iPhone). Joining, lobby, popups, reconnect and history work; the fixes it found are built (see Done).
- [x] **Live throw streaming** (11 Dec 2026). The thrower's phone records quantized ~30 Hz dice poses (`ThrowFrame` / `DiePose`) and streams them ephemerally; watchers replay the trajectory from their own seat via a jitter buffer while the engine result stays authoritative.
- [x] **Presence per player** (11 Dec 2026). Shows `offline` / `reconnecting` next to players on the scoreboard, round screen, lobby, kick list, and watch card. Host gets a one-tap "skip" button in the watch card when the current player is offline (no automatic timeout skip).
- [x] **Delta updates** (11 Dec 2026). Room broadcasts versioned incremental `delta` messages (`prevVersion`, `version`, `undos`, `actions`) after actions; clients match optimistic pending actions and automatically send `{ t: 'resync' }` to recover via full `snapshot` on version mismatch.
- [x] **Rejoin after a long pause** (11 Dec 2026). Fast expired-room check, unified terminal-error screen across cold reload and active lobby, `RoundScreen` `roundEnded` fallback across cold reload/resync, direct `Home` routing to `onlineGame`/`lobby`, stale confirm modal cleanup, and automated verification in `tests/e2e/m3-step2.mjs`.

Decided: disconnected players are only skipped by the host (no automatic timeout skip).

## Milestone M4: tracker mode (real dice)

Goal: play with real dice; the app does the bookkeeping (sips, Witch, 31, 32, lowest, coward) and keeps stats.

- [ ] **Input screen.** Per throw, one tap on a grid with the 21 possible scores (21, 66, 65 … 11), plus "off the table" and "keep/end turn". Optional "held one die" toggle (stats only). Undo always available.
- [ ] **Reuse the game flow.** Same players, table setup, scoreboard, popups and round screen as the 3D mode; only the throw input differs. The engine needs no change: `throw` actions with dice values derived from the tapped score.
- [ ] **Mode choice.** On the play-choice screen: 3D dice or real dice. Remember the last choice.
- [ ] **Multi-phone tracker.** Decided earlier: either everyone enters their own throws, or one scorekeeper. Ask Bjorn which to build first.
- [ ] **Quick vs extended input.** Decided earlier that it is switchable: quick (only the final score per turn) or extended (every throw). Confirm with Bjorn before building quick mode, because quick mode cannot detect doubles, 31 or 11 during the turn.

Open questions for Bjorn: one scorekeeper or everyone on their own phone; is quick mode still wanted.

## Milestone M5: stats across evenings

Goal: History becomes worth opening.

- [ ] **Per saved player totals** across all saved games: sips, times lowest, Witch appointments, 21s, coward rate, games played, average sips per game.
- [ ] **Records:** most sips in one evening, longest game, most 21s.
- [ ] **Per location** (location is already saved per game).
- [ ] **Export/import** of history as a file, so it survives a new phone.
- [ ] Charts only where they add something (use the `dataviz` skill).

Note: online games are saved with room player ids, not saved-profile ids. Matching players across games needs a rule (by name, or link a room player to a saved profile on join). Ask Bjorn.

## Milestone M6: atmosphere and polish

Goal: it looks and feels like a tavern.

- [ ] Room around the table (walls, warm light), still fast on mid-range phones; the low-quality setting stays plain.
- [ ] More dice styles beyond Standard, Casino and Stone.
- [ ] A beer glass at each seat that dice can hit; brings back crooked dice ("scheef") as a real event.
- [ ] Small easter eggs (ask Bjorn for ideas).

## Milestone M7 (optional): Play Store app

- [ ] Wrap the PWA as an Android app (Trusted Web Activity) with the `pwa2play` skill. Needs a Play developer account from Bjorn.

## Backlog (not planned yet)

- [x] **Persistent E2E test harness in `tests/e2e/`** (11 Dec 2026): Playwright + `wrangler dev` suite (`single-phone.mjs`, `rigged-popups.mjs`, `multi-phone.mjs`, `m3-step2.mjs`, `run.mjs`, `README.md`), run via `npm run test:e2e`.
- The 3D bundle is ~1.9 MB gzip, mostly Rapier's inlined WebAssembly. A non-inlined build would load faster.
- Sounds were never heard by an assistant (headless tests have no audio). Ask Bjorn for feedback per sound: witch, 31, drink tune, coward, clumsy, water, 21, 32.
- The off-table (clumsy) popup was seen once in a real physics test but has no forced test.
- Vibration on Android needs system haptics on; already explained in Settings.

## Known decisions (do not undo without asking)

- No comments in code; everything in English except the UI translation files (`CLAUDE.md`).
- Dutch is the default UI language; English via the flags on the home screen or in Settings.
- Throwing: light assist only (decided 11 Dec). Normal swipes land on the table; very fast or sideways swipes can go off it. No physics switch in Settings.
- After keeping, the score shows for 2 seconds, then the game moves on; the "Geef de telefoon aan X" screen stays when the next player is on the same phone.
- Drink notices use the player's name, never "Jij"; "Jij bent de Heks!" and "Jij gooide 31." stay.
- Vibration only on hand-over, end of round and special popups.
- Big popups wait for a tap (Continue / Cheers); small notices disappear by themselves. Online, the Witch popup and the lowest-score popup only have a button on the Witch's / drinker's phone; other phones wait for that tap, at most 10 s, with a countdown.
- Sounds for 11, 31, 32 and the drink tune play only on the phone of the player concerned; 21 plays everywhere.
- Witch double: big popup only on the Witch's phone, a small notice on the others.
- 31: only the thrower sees "Everyone else drinks!", other phones "Take a sip!".
- Edge glow instead of arrows: the drinker's phone glows on all edges, other phones on the edge facing the drinker.
- Players without a phone can be added on any phone ("extra player on this phone"); the host places chairs.
- Disconnected players in online games are only skipped manually by the host via the one-tap skip button (no automatic timeout skip).
