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
- **Multi-phone test fixes** (10 Dec 2026): host undo syncs to every phone, local-only sounds (11, 31, 32, drink tune), one continue button for the Witch/drinker with a 10 s "waiting for X" countdown elsewhere, Witch double popup for the Witch, quiet catch-up after unlocking, throw ring counts finished throws, watcher camera turns to the active player, join with code from home, QR caption, steady chair size, left players kept in the scoreboard, stronger glow, game-over backdrop. Details in `handoff.md`.
- **Feedback rounds** (10 Dec 2026, all built and live): edge glow instead of arrows, Play/Continue home, playing history with sortable stats and location, end game with saved results, keep/lowest confirm, 21/32/31/witch-double/coward/clumsy/water popups and sounds, compact scoreboard with pinned lowest score, throw counter ring, flags for language, cleanup and optimization sweep. Details in `handoff.md`.

## Inbox (collected feedback, not built yet)

Bjorn's points of 11 Dec 2026. Not built yet: wait for "build".

- [ ] **Chairs cannot overlap** when placing them in the table editor (Bjorn wrote "tables"; confirm he means chairs).
- [ ] **Saving a table layout:** the save box in the table setup is hidden below the fold. Replace it with a small save button in the top corner; tapping it asks for a name and saves (`screens/SetupTable.tsx`).
- [ ] **No double tap after keeping:** after "Houden", show a popup with the player's score for 2 seconds, then go on to the next player by itself. Today: the `turnDone` card with a "Geef door aan X" button, then the pass screen (`GameScreen.tsx`). The pass screen when the next player is on the same phone stays (confirm).
- [ ] **Dice spin freely while held:** rotation in the hand now looks locked or damped; while the finger moves, the dice should tumble with the movement so the throw feels more random (`three/DiceRig.tsx`, hand phase).
- [ ] **Language switch in Settings too** (keep the flags on the home screen).
- [ ] **Names instead of "Jij"** for whoever has to drink (`Notifications.tsx`: drink arrow and "Jij!"). Ask whether "Jij bent de Heks!" and "Jij gooide 31." should change too.
- [ ] **Scoreboard 21 circle:** the 21 is not centred in its circle, and the circle sits out of line with the other players' scores (`.scoreboard .score.mex` in `styles.css`).
- [ ] **Throw physics decision:** Bjorn leans to "small assist" (today's default, "Licht geholpen"), not final. When decided: keep one mode and drop the Settings switch, and decide whether wild swipes can still go off the table.

Answered: several games can run at the same time (each online game is its own room with its own code; one phone holds one online game and one one-phone game at a time).

Low priority, separate track (Bjorn asked to keep it apart):
- [ ] **Vibration works on no phone** in the 3-phone test (test #12, #51), Android with system haptics on included. Investigate on its own later.

Not tested yet: iPhone haptics (#46), iPhone home-screen app (#49).

## Milestone M3 step 2: multi-phone, finished

Goal: playing with several phones at the bar feels as good as one phone.

- [x] **Real multi-phone test with Bjorn** (2026-12-10, 3 phones incl. an iPhone). Joining, lobby, popups, reconnect and history work; the fixes it found are built (see Done).
- [ ] **Live throw streaming.** The thrower's phone records the dice path (position + rotation per die, e.g. 30 samples per second) and sends it with the throw; other phones replay it from their own seat instead of only showing the result. Today watchers see the dice appear at the result (`watch` phase in `three/DiceRig.tsx`). The engine result stays authoritative; the path is cosmetic.
- [ ] **Presence per player.** Show "offline" / "reconnecting" next to a player on the scoreboard and the round screen (the room already sends `connected`). Host gets a one-tap "skip" when the current player is offline.
- [ ] **Delta updates.** The room now broadcasts the full snapshot (all actions) after every action. Send only new actions plus a version number; fall back to a full snapshot when a client's version does not match. Server: `packages/room/src/core.ts`, `apps/worker/src/index.ts`. Client: `reconcile` in `apps/web/src/store/online.ts`.
- [ ] **Rejoin after a long pause.** Already handled for expired rooms; verify on a real phone that coming back after 30+ minutes lands in the right screen.

Open questions for Bjorn: should a disconnected player be skipped automatically after a timeout, or only by the host?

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

- Move the end-to-end test scripts (now in `/tmp/e2e` of the build session, lost between sessions) into the repo, e.g. `tests/e2e`, with a short README. They use Playwright + `wrangler dev`; `rigged.mjs` shows how to force dice values by stubbing `crypto.getRandomValues`.
- The 3D bundle is ~1.9 MB gzip, mostly Rapier's inlined WebAssembly. A non-inlined build would load faster.
- Sounds were never heard by an assistant (headless tests have no audio). Ask Bjorn for feedback per sound: witch, 31, drink tune, coward, clumsy, water, 21, 32.
- The off-table (clumsy) popup was seen once in a real physics test but has no forced test.
- Vibration on Android needs system haptics on; already explained in Settings.

## Known decisions (do not undo without asking)

- No comments in code; everything in English except the UI translation files (`CLAUDE.md`).
- Dutch is the default UI language; English via the flag on the home screen.
- Vibration only on hand-over, end of round and special popups.
- Big popups wait for a tap (Continue / Cheers); small notices disappear by themselves. Online, the Witch popup and the lowest-score popup only have a button on the Witch's / drinker's phone; other phones wait for that tap, at most 10 s, with a countdown.
- Sounds for 11, 31, 32 and the drink tune play only on the phone of the player concerned; 21 plays everywhere.
- Witch double: big popup only on the Witch's phone, a small notice on the others.
- 31: only the thrower sees "Everyone else drinks!", other phones "Take a sip!".
- Edge glow instead of arrows: the drinker's phone glows on all edges, other phones on the edge facing the drinker.
- Players without a phone can be added on any phone ("extra player on this phone"); the host places chairs.
