# Hexxen roadmap

The single task list for this project. Any assistant picking up work should read this file, then `CLAUDE.md` (conventions, checks, deploy) and `handoff.md` (detailed log of what changed and why).

Last updated: 10 Dec 2026.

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
- **Feedback rounds** (10 Dec 2026, all built and live): edge glow instead of arrows, Play/Continue home, playing history with sortable stats and location, end game with saved results, keep/lowest confirm, 21/32/31/witch-double/coward/clumsy/water popups and sounds, compact scoreboard with pinned lowest score, throw counter ring, flags for language, cleanup and optimization sweep. Details in `handoff.md`.

## Inbox (collected feedback, not built yet)

From Bjorn's first real multi-phone test (2026-12-10: Android host, Android player with an extra player, iPhone player; 42 of 57 steps worked). Source: the Claude Sheet "Hexxen multi-phone test sheet". Not built yet: wait for "build".

Blocker
- [ ] **Host undo does not reach the other phones** (test #39). Cause found: `reconcile` in `apps/web/src/store/online.ts` returns early when the server's action list is a prefix of the local one (`common === server.length`), which is meant for optimistic actions not yet acknowledged. After an undo the server list is shorter, so clients keep the undone throw until the next divergence. Fix: tell undo apart from pending optimistic actions (track pending count on the client, or a server version/undo counter in the snapshot), then hard-sync; online `onUndo` in `GameScreen.tsx` must also reset dice and phase like the local one.

Sounds and popups
- [ ] **Local-only sounds** (#19, #20, #21, #23): drink tune only on the drinker's phone; 31 tune only on the thrower's phone; Witch sound only on the phone of whoever threw 11; 32 coin only on the thrower's phone. The 21 fanfare stays on all phones.
- [ ] **One continue button per popup** (#54, #55): the Witch popup has a continue button only for the new Witch; the end-of-round "X drinks" popup only for the drinker. On other phones the popup has no button and closes when that player taps continue. Needs a small broadcast message through the room (not an engine action). One-phone mode stays as it is.
- [ ] **Witch double gets a big popup with sound** for the Witch every time (#22), not only at the end of a round.
- [ ] **31 popup text** (#20): drop "Proost!/Cheers!" from `big.thirtyOneYou`; the button already says it.
- [ ] **Stronger edge glow** on all phones (#19).
- [ ] **No sound backlog after unlocking** (#31): when a phone catches up after being locked or offline, apply the missed actions silently (no sounds, no old popups); only new events play.

Turns and camera
- [ ] **Throw ring counts finished throws** (#16): 1/3 stays until the second throw lands; now it jumps to 2/3 right after the first throw (`ThrowRing n={countedThrows + 1}` in `GameScreen.tsx`).
- [ ] **Watcher camera turns to the active player at turn start** (#13), not only once their dice land.

Lobby and joining
- [ ] **Join from the home screen** (#3): a direct "join with code" entry, without going through Spelen → Meerdere telefoons.
- [ ] **Caption under the QR code**, e.g. "Scan om mee te doen" (#2).
- [ ] **Chair size stays the same** when the table is resized a lot (#10).

End of game
- [ ] **Players who left stay in the final score sheet** and history (#42).
- [ ] **"Het spel is afgelopen" overlay gets a dark backdrop** (#43); now it is white text over the last screen.

Low priority, separate track
- [ ] **Vibration works on no phone** (#12, #51), Android with system haptics on included. Investigate on its own later.

Not tested yet: iPhone haptics (#46), iPhone home-screen app (#49).

## Milestone M3 step 2: multi-phone, finished

Goal: playing with several phones at the bar feels as good as one phone.

- [x] **Real multi-phone test with Bjorn** (2026-12-10, 3 phones incl. an iPhone). Joining, lobby, popups, reconnect and history work; fixes are in the Inbox above. Build those before the rest of this milestone.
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
- Big popups wait for a tap (Continue / Cheers); small notices disappear by themselves.
- 31: only the thrower sees "Everyone else drinks!", other phones "Take a sip!".
- Edge glow instead of arrows: the drinker's phone glows on all edges, other phones on the edge facing the drinker.
- Players without a phone can be added on any phone ("extra player on this phone"); the host places chairs.
