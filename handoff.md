# Handoff

_Last updated: 23 Dec 2026_

## Status

- **Shipped and live (M0–M6.9 + Review Waves 1–4):** https://hexxen.bjornhettema.workers.dev (Cloudflare Worker `hexxen` with static assets and Durable Object rooms; Workers Builds auto-deploys on push to `main`).
- **Workspace structure:** `packages/engine` (pure deterministic rules engine), `packages/room` (multiplayer protocol + `RoomCore`), `apps/worker` (Worker API, Durable Object `Room`, KV feedback/identity/push), `apps/web` (Vite 8 + React 19 + react-three-fiber + Rapier, NL/EN PWA).
- **Features live:** single-phone (with up to 5 paused games) and multi-phone online rooms (live ~30 Hz throw streaming, presence, delta sync, private session tokens, offline Poke, opt-in Web Push), Carved Oak & Tarnished Brass 2D/3D UI, round outdoor beer table + decals, custom Photo Coasters, opt-in 8-step 3D tutorial, cross-evening History/Stats with ASCII WhatsApp export, in-app Feedback dialog & fail-closed admin inbox, and `"What's new"` release sheet (`v0.8`).
- **Quality & CI:** `npm run lint` (`scripts/check-conventions.mjs`: zero comments, NL/EN i18n parity, engine purity, Dutch-leak check), `npm run typecheck`, `npm test`, `npm run build:vite` + `wrangler deploy --dry-run`, and 11 Playwright E2E suites (incl. `english-smoke.mjs`) wired in `.github/workflows/ci.yml`.
- **Open items / notes:**
  - Bjorn must set `FEEDBACK_ADMIN_KEY` in Cloudflare Worker secrets for the production Feedback Inbox (`P1-01`).
  - `P2-01` (`T7` crooked-die wording contradiction between `docs/rules-engine.md` and `apps/web/src/content/rules.ts`) is parked until Bjorn decides.
  - Vibration across Android devices with system haptics on remains a separate low-priority investigation track.
  - The Rapier wasm bundle is still inlined inside `vendor-rapier` (~762 KB gzip); `vendor-three` and `vendor-rapier` are split into dedicated chunks with `CacheFirst` runtime caching for art/icons.

## M3 multi-device: status

**On `main` (live):** server side.
- Engine: actions `skipTurn` and `quit` (rules R9, R10), 102 tests.
- `packages/room`: protocol + `RoomCore` (join, colour check, guests, table, start, who may throw, skip, undo, kick, quit, end), 15 tests.
- `apps/worker`: Worker API (`POST /api/rooms`, `GET /api/rooms/:code`, WS `/api/rooms/:code/ws`) + Durable Object `Room` (hibernation, alarm after 12 hours).

**Also on `main` (merged 10 Dec, live):** client side.
- `store/online.ts`: WebSocket, clientId in IndexedDB, optimistic dispatch, snapshot reconcile (otherwise full replay = resync), automatic reconnect, remembers the room and rejoins on open.
- `game/source.ts`: `GameSource` (local or online); `GameScreen` works with both.
- Screens: `OnlineHome` (pick profile, host, enter code, `?room=CODE` link), `Lobby` (QR, code, share link, players with badges/offline, add guest, colour-already-taken picker, table/seats for host, start).
- Online game: phase `watch` (the thrower's dice in 3D from your own seat, with a result card), pass screen for guests, "your turn" notification + vibration, round screen with "waiting for X to start" (host: "start for X"), host menu (skip, table and seats, kick, end game), "leave game" for others, connection banner, ended/kicked screen, notification "new player: place the chair".
- Tested with wrangler dev + 2 headless browsers (host with guest + second phone): lobby, colour taken, start, 7 turns over 2 rounds, popups on both phones. Test script: `/tmp/e2e/online.mjs` (not in the repo).

**Status:** merged to `main` on Bjorn's go-ahead after his own check; single-phone mode retested after the `GameScreen` refactor (full round + round 2 start + menu, OK). Not yet tested: leaving and ending the game from the menu (online). The debug `console.warn` for resync is still in `store/online.ts`.

**Feedback round 10 Dec (evening), done:**
- Camera locks to seat mode while the dice are in hand or rolling (top view only after landing; reset to seat on every new throw).
- Any phone can add a guest (lobby + in-game menu). Guest belongs to that phone; owner or host can remove it; leaving takes your guests along (`packages/room`, 17 tests).
- Drink arrows replaced by edge glow (`EdgeGlows` in `game/Notifications.tsx`).
- Language: NL/UK flag buttons on the home screen (`components/LangFlags.tsx`), removed from settings.
- Dice stay on the table during `turnDone`; online watchers keep seeing the last throw (at the thrower's seat) until the next player throws.
- Reconnect: 8 s connect timeout, ping/pong heartbeat (Durable Object auto-response, no wake-up), probe on wake/focus/pageshow, deleted or ended room detected via `GET /api/rooms/:code` and shown as a screen with a home button; banner gets a home button after 10 s.
- Vibration: cause found: system haptics was off on Bjorn's phone (Honor 400, Chrome). Firefox on Android ignores `navigator.vibrate` silently (detected as unsupported). The settings test shows the browser name.

**Feedback round 10 Dec (late evening), done:**
- Home: **Play** (then choose one phone or several phones, `screens/PlayChoice.tsx`) and **Continue** (local game) / back to online game; players, rules and settings as small buttons.
- Settings: "Show scoreboard" master toggle (`scoreboard.visible`); vibration hint about Android system haptics (Bjorn's Honor 400 had system haptics off).
- Scoreboard: with more than 3 players a compact window of 3 rows (previous, current, next) with a fold-out button.
- Off-table throw plays a short "fail" sound on every phone (`fail()` in `lib/sound.ts`, triggered by the `invalidThrow` event).
- "Stop (laf +1)" replaced by **Passen** with a small red "+1 slok (laf)" line; passing as a coward shows a coward popup (chicken, Continue) on the phone that passed, a toast + glow elsewhere.
- Not yet tested by Bjorn: joining with several phones.

**Feedback round 10 Dec (night), done:**
- Round screen: **End game** button with confirmation (local: anyone; online: host only). Results are saved with a timestamp in IndexedDB (`store/history.ts`, key `history`, max 200, includes the action log for later stats). Online games are saved on every phone when the room ends (`saveFinished` in `store/online.ts`, id `online-<code>-<createdAt>`; snapshots now include `createdAt`).
- **History** screen (`screens/History.tsx`) from the home screen: list + detail table + delete.
- Coward popup plays a chicken cluck (`cluck()`); a 21 plays a fanfare (`fanfare()`) and is circled (`.mex`) on the scoreboard, round screen and result numbers.
- Scoreboard: current player marked with ▶ instead of bold.
- Keep button renamed: NL "Houden", EN "Keep".
- Last player of a round: keep button shows "laagste score!" when keeping makes them lowest (rank compare via `rankValue`); keeping then asks for confirmation (`components/ConfirmSheet.tsx`).

**Feedback round 10 Dec (late night), done:**
- Scoreboard pins the lowest score of the round so far (with who threw it) below the players.
- Off-table throw: big "Van tafel!" popup (`clumsy`) on the thrower's phone; the trombone `fail()` is replaced by `slideWhistle()`.
- Water reminder popup on every phone every N rounds (`settings.waterEvery`: 0/3/5/10, default 5).
- Dice in hand closer together (spacing 0.27 aiming / 0.26 idle, was 0.34 / 0.32).
- Popup sounds now play when each popup appears (`BigMoment`): `witchy()` (eerie, cackle), `glug()` (lowest / full tie), `party()` (31), `cluck()` (coward), `drip()` (water).
- 31 popup: "Alle anderen drinken!" / "Everyone else drinks!".
- Keep confirmation button: "Beurt toch beëindigen" / "End turn anyway".
- Popup backdrop darker so text behind it no longer shows through.

**Small fixes 10 Dec (night):**
- History detail shows a "take a screenshot" hint right after a game was ended (`historyFresh` in the app store).
- Home labels: "Speelgeschiedenis" / "Playing history" and "Opgeslagen spelers" / "Saved players" (profiles screen title too).
- Lobby share sends one text: "Hé! Gebruik deze link om mee te doen in mijn Hexxen-lobby:" + link + code (also when copied).
- Table editor: page scrolls when a swipe starts on the table background (`touch-action: pan-y`); chairs and the resize handle block scrolling with a non-passive `touchstart` listener so dragging still works.

**32 and witch double, 10 Dec (night):**
- 32: toast on every phone ("gratis worp, telt niet mee") with a coin sound, and a gold explanation badge in the thrower's settled view.
- Witch double (D5) in the same batch as the round end (double on the final, auto-ending throw of the last player): shown as a big "Dubbel: X drinkt!" popup before the lowest-score popup. Other witch doubles stay a toast. Tested with rigged dice (crypto stub) in `/tmp/e2e/rigged.mjs`.

**History polish, 10 Dec (night):**
- History table: every column (player, 🍺 sips, 📉 lowest, 🧙 Witch, 👑 21s, 🐔 coward) is sortable; tap again to reverse (`aria-sort` on headers).
- Editable location per saved game (📍, `location` on `HistoryEntry`, `update()` in `store/history.ts`); shown in the list too.

**Roll timeout, drink tune, table alignment, 10 Dec (night):**
- Roll finishes sooner: still for 0.3 s, or "loose" (slow) for 0.35 s after 1.8 s, or a die clipped into the tabletop for 0.4 s (lifted back onto the table), hard cap 3.5 s (was 7 s).
- Lowest / full-tie popup: short marimba-style `drinkTune()` instead of the clink + glugs.
- History table: stat columns centred with tabular numbers, sort arrow no longer shifts the emoji, no colour dots in the table.

**HUD tweaks, 10 Dec (night):**
- 31 popup: thrower sees "Alle anderen drinken!", other phones "Neem een slok!".
- Top-view camera button: SVG of a table seen from above (`TopViewIcon`), chair emoji for back to seat.
- Throw count moved out of the scoreboard into a small ring under the camera button (`ThrowRing`, 1/3–3/3), toggled by the "Worpteller" setting (now outside the scoreboard group). Hold info dropped from the HUD.

**Cleanup and optimization sweep, 10 Dec (night):**
- Removed dead code: unused engine helper `roundParticipants`, web `evenSeats`, 13 unused translation keys, unused CSS (`.turn-info`, duplicate scoreboard and reduced-motion rules).
- `noUnusedLocals` / `noUnusedParameters` on for every package.
- `GameScreen` split: event → popup/toast/sound mapping moved to `game/eventFeed.ts` (6 vitest tests in `apps/web/test`), HUD pieces (`DiceChips`, `TopViewIcon`, `ThrowRing`) to `game/HudParts.tsx`.
- `lib/sound.ts`: one `voice()` helper replaces repeated oscillator code (same sound parameters).
- Performance: memoized seats and sip totals in `GameScreen`; physics velocity read once per die per frame; online, lobby and history screens lazy-loaded (main chunk 368 → 344 kB); 3D bundle prefetched on the play-choice screen.
- `@hexxen/engine` declared as a web dependency (it was only resolved through hoisting).
- Not done (bigger changes, would need a decision): full snapshots are broadcast on every action (could become deltas); Rapier's inlined wasm dominates the 3D chunk (1.86 MB gzip).

**Multi-phone test fixes, 10 Dec (late):** from Bjorn's 3-phone test (sheet "Hexxen multi-phone test sheet", results in `docs/roadmap.md`).
- Host undo now reaches every phone: the room counts undos (`undos` in `RoomData`/snapshot); a client hard-syncs when the count changes. Before, `reconcile` mistook the shorter action list for its own pending moves.
- Local-only sounds: Witch (11), 31, 32 and the lowest-score tune only play on the phone that controls the player concerned (`quiet` on a `Big`, coin only for the thrower). The 21 fanfare stays on all phones.
- One continue button: online, the Witch popup and the lowest-score popup only have a button for the Witch / drinker. Other phones show "Wachten tot X verder gaat…" with a 10 s countdown and close when that player taps (room relays `{ t: 'dismiss', key }`, no state change) or when the countdown ends. Popup keys are `kind:eventIndex`, the same on every phone.
- Witch double: big popup with sound on the Witch's phone every time; a small notice elsewhere.
- No backlog after unlocking: actions that arrive while the page is hidden, within 1.5 s of becoming visible, or in a reconnect welcome are applied quietly (no sounds, popups or toasts).
- Throw ring shows finished throws (1/3 until the second throw lands).
- Watchers' camera turns to the active player's seat when their turn starts; the previous dice stay where they landed.
- Home screen has "Meedoen met een code"; with a remembered online player it joins at once, otherwise the code is filled in on the online screen.
- QR caption "Scan om mee te doen"; table editor keeps one scale up to 140 cm round / 220 cm long, so chairs keep their size; players who left stay greyed in the full scoreboard; stronger edge glow; game-over screen has a backdrop (its `--player` was undefined, which dropped the background); 31 text without "Proost!".
- Tests: room 19, web 9 (history keeps players who left). End-to-end `/tmp/e2e/r7.mjs` (two phones, rigged dice): 11 checks pass.

**11 Dec points:**
- Chairs cannot overlap: `freeSpot` in `lib/table.ts` moves a dragged chair to the nearest free spot (at least chair size + 12 apart); arrow keys hop past neighbours; after a resize, `separateSeats` spreads chairs that ended up on top of each other.
- Table setup: the save card is gone; a save icon in the top bar opens a name dialog and saves right away (✓ for a moment). A saved table is updated with its seats when the game starts.
- After keeping (or the 3rd throw): a score card with a 2 s bar, then the pass screen by itself (tap to skip). Waits while a big popup is open.
- Dice in the hand keep tumbling: while the finger is down, spin builds from the finger's movement plus a drifting random axis, decays slowly and never stops (`DiceRig.tsx`). The hand spin also feeds the throw (capped).
- Throw assist is lighter and is the only mode (`swipeMode` and dev options removed): swipes can aim more sideways, reach a bit further; very fast swipes (`WILD_FROM`) overshoot the table edge, so wild sideways throws go off. Headless test (`/tmp/e2e/r9.mjs`, default 2-player table): gentle and hard straight swipes stayed on (12/12), fast diagonals 2/6 off, wild sideways 6/6 off.
- Language picker in Settings; drink notices and the lowest/witch-double popups name the drinker instead of "Jij"; scoreboard columns have fixed widths and the 21 circle is drawn around the centred number.
- Tests: web 13 (chair placement). End-to-end: `/tmp/e2e/r8.mjs` (one phone, 8 checks), `r9.mjs` (3D swipes), older scripts updated for the auto pass.

**Step 2 (later):** stream the live throw, better per-player "reconnecting" UI, history on every phone.

**Local-first Antigravity workflow setup (11 Dec 2026):**
- Added `AGENTS.md` (< 2 KB always-on rules) and aligned `CLAUDE.md` and `docs/plan.md`.
- Added five custom skills in `.agents/skills/`: `hexxen-dev`, `hexxen-rules-events`, `hexxen-multiplayer`, `hexxen-3d-table`, and `hexxen-bar-ux`.
- Added persistent Playwright E2E harness in `tests/e2e/` (`README.md`, `run.mjs`, `helpers.mjs`, `single-phone.mjs`, `rigged-popups.mjs`, `multi-phone.mjs`), executed via `npm run test:e2e` against `wrangler dev --port 8787` (including deterministic `crypto.getRandomValues` stubbing in `3D off` mode).

**M3 step 2 (11 Dec 2026):**
- Live throw streaming (`packages/room/src/protocol.ts`, `packages/room/src/core.ts`, `apps/worker/src/index.ts`, `apps/web/src/three/throwStream.ts`, `DiceRig.tsx`, `CameraRig.tsx`, `Scene.tsx`, `GameScreen.tsx`): ~30 Hz quantized `DiePose` / `ThrowFrame` ephemeral relay (`throwStart`, `throwFrame`, `throwEnd`), watcher replay from their own seat with jitter buffer interpolation while engine results remain authoritative.
- Presence per player (`game/presence.ts`, `Scoreboard.tsx`, `RoundScreen.tsx`, `Lobby.tsx`, `OnlineHud.tsx`, `GameScreen.tsx`): `offline` / `reconnecting` (NL `verbinden…`) tags on scoreboard, round screen, lobby, kick list, and watch card; host one-tap skip button in `.watch-card` when the active player is offline (no automatic timeout skip).
- Versioned delta updates (`store/onlineSync.ts`, `store/online.ts`, `packages/room`, `apps/worker`): incremental `delta` messages (`prevVersion`, `version`, `undos`, `actions`) with optimistic `pending` matching and automatic `{ t: 'resync' }` -> `snapshot` recovery on version mismatch.
- Long-pause rejoin fixes & verification (`online.ts`, `Lobby.tsx`, `Home.tsx`, `RoundScreen.tsx`, `GameScreen.tsx`): fast expired-room check, unified terminal-error screen across cold reload and active lobby, `RoundScreen` `roundEnded` fallback across cold reload/resync, direct `Home` routing to `onlineGame`/`lobby`, and stale confirm modal cleanup.
- Verification: `npm run typecheck`, `npm test` (102 engine + 29 room + 37 web = 168 Vitest tests), `npm run build`, and `npm run test:e2e` (`single-phone.mjs`, `rigged-popups.mjs`, `multi-phone.mjs`, `m3-step2.mjs`).

**M5 Stats across evenings (17 Dec 2026):**
- Shared visual foundation ("Carved Oak & Tarnished Brass"): self-hosted `Fraunces` (700/800) and `Plus Jakarta Sans` (500/600/700) `.woff2` fonts, semantic oak/brass/enamel CSS tokens (`--bg-room`, `--surface-oak`, `--surface-plaque`, `--surface-well`, `--enamel-*`, `--target: 48px`), `BrassIcons.tsx`, and Workbox precache covering `.webp`, `.png`, `.woff2`, and `.wasm`.
- Silent Cloudflare KV player identity (`apps/worker/src/index.ts`, `wrangler.jsonc`, `apps/web/src/lib/playerIdentity.ts`): `POST /api/players/register` and `POST /api/players/claim` issue a unique `playerId` + short recovery code (`HEX-XXXX`) with zero bar login friction; recovery code & link input surfaced in `Settings.tsx` and `Profiles.tsx`; optional `profileId` carried through `packages/room`, `OnlineHome.tsx`, `GuestForm.tsx`, `online.ts`, and `source.ts`.
- Cross-evening stats (`apps/web/src/store/stats.ts`, `store/history.ts`, `screens/History.tsx`): 4-tier player matching (`alias > profileId > clientId > normalized name`), per-player totals (games, sips, avg/game, lowest, Witch, 21s, coward rate), evening records (most sips, longest game, most 21s), per-location stats (empty grouped under `Zonder locatie` / `No location`), local/online/all filter, player-linking bottom sheet, and export-only pure ASCII monospace WhatsApp text table (`apps/web/src/lib/exportText.ts`, `<= 36` chars/line, zero emojis, no import, no charts).
- Milestone M4 (tracker mode) remains skipped/deferred for now.

**M6 Atmosphere & polish (17 Dec 2026):**
- Art-pack & 2D redesign (`apps/web/public/art/`, `Home.tsx`, `Notifications.tsx`, `RoundScreen.tsx`, `GameScreen.tsx`, and all remaining screens): optimized circular event plaques (`plaque-01-witch.webp`..`plaque-07-twentyone.webp`), `home-backdrop.webp`, maskable PWA icons, oak tabletop albedo & uniform-scaled brass rolling ring inlay; zero Unicode emojis, zero raw hexes in JSX/TSX, zero `.card` stacking (`WitchArt.tsx` retired).
- 3D tavern & beer glasses (`TavernRoom.tsx`, `Scene.tsx`, `TableMesh.tsx`, `BeerGlasses.tsx`, `DiceRig.tsx`, `lib/table.ts`, `lib/sound.ts`): `high` quality renders procedural warm-lantern `PMREMGenerator` IBL, open-topped `<TavernRoom />`, brass borders/iron corner brackets, 16-segment transparent beer glasses with coasters, and Witch's seat purple-enamel candle/brass ring; `low` stays plain (no room/IBL/brackets/shadows) while keeping simplified 8-segment opaque beer glasses with identical Rapier colliders so crooked-die physics stay consistent. Die landing in a glass triggers `splash()`, 8-droplet foam burst, `toast.inGlass`, and `invalidThrow` (+1 sip, clumsy popup). Dice styles kept strictly to Standard, Casino, and Stone (no extra styles added yet).
- Crooked die ("scheef", rule `T7`): added `{ type: 'cockedThrow', cocked }` in `@hexxen/engine` (`docs/rules-engine.md`, `turn.test.ts`), `@hexxen/room`, `source.ts`, `online.ts`, `eventFeed.ts` (silent minor toast, 0 sips), and `GameScreen.tsx` (explicit `pendingHold` ref so single-die crooked rethrow returns only the crooked die to hand while the flat die stays fixed and `holdUsed` is preserved).
- Custom coaster & tabletop decal templates added under `docs/templates/`.
- Verification: `npm run typecheck`, `npm test` (108 engine + 32 room + 56 web = 196 Vitest tests), `npm run build` (PWA 43 precache entries), and E2E suite registered in `tests/e2e/run.mjs` (`single-phone.mjs`, `rigged-popups.mjs`, `multi-phone.mjs`, `m3-step2.mjs`, `history-stats.mjs`, `m6-table.mjs`).

**Post-60-round session (19 Dec 2026):**
- Phase 1 (bug fixes & UX): fixed `.hud-top .hud-right` selector and concentric `.throw-ring svg`, replaced literal `☰` with shared `MenuLinesIcon`, started `ThrowRing` at `0/3` before throw 1, aligned `.sb-lowest-score` under the `.score` column grid (leaving `.sips` clear), disabled `Keep` while a die is selected for reroll (`rerollCount === 1` or `!keepMode && rerollCount === 2`), added rolled dice + double score + 700 ms reveal delay (skipped in `3D off`) to `witchDouble` popups, added `catchUpDrinksFor` consolidated `"While you were away"` popup across quiet reconnect and cold reload via persisted `seenEvents:${code}`, added `allTwentyOne` golden fullscreen celebration + `allTwentyOneFanfare()`, updated EN `"Coward"` phrasing to `"Chicken out"` (`Chk` in ASCII export; NL `"Laf"` kept), and added `reloadApp()` button in `GameMenu` and `Settings`.
- Phase 2 (Location & TTL): bumped Worker `ROOM_TTL_MS` from 12h to 24h (delete immediately on expiry); added `location` to `RoomData`/`RoomSnapshot`, `setLocation` host message, `TableConfig`, `GameRecord`, `buildEntry`, shared `LocationField` with recent-location chips in `SetupTable`, `Lobby`, and `OnlineHud` menu.
- Phase 3 (realtime table sync): added ephemeral `tableLive` relay (`mode: 'hand' | 'rolling' | 'settled'`, `dice`, `inHand`, `selected`, `aiming`, `cue`, `splashPos`) in `@hexxen/room`, `online.ts`, `source.ts`, `GameScreen.tsx`, `Scene.tsx`, and `DiceRig.tsx` so watchers see live hand pickup/aiming, tapped-die glow, and roll/clink/splash cues.
- Phase 4 (Web Push & feedback): added `apps/web/public/push-sw.js` (`importScripts` in VitePWA `workbox`), zero-dep Web Crypto RFC 8291/8292 `apps/worker/src/push.ts` with auto-bootstrapped KV VAPID keys, `GET /api/push/vapid-key`, DO `pushSubscribe`/`pushUnsubscribe`/`visibility` + `notifyAwayPlayers` in `waitUntil`, `apps/web/src/lib/push.ts` + opt-in toggles in `Settings` and `Lobby`; added KV-backed `POST/GET/DELETE /api/feedback` + `FeedbackDialog` (in `Home`, `Settings`, `GameMenu`) and `FeedbackAdminDialog` (Markdown copy & delete in `Settings`).
- Verification: `npm run typecheck`, `npm test` (108 engine + 34 room + 62 web = 204 Vitest tests incl. `pushCrypto.test.ts`), `npm run build` (PWA 44 precache entries), and new E2E script `tests/e2e/post-60-fixes.mjs` registered in `tests/e2e/run.mjs`.

**M6.5 V1 Frontend & Menu Overhaul (21 Dec 2026):**
- Bottom sheets & dialogs (`apps/web/src/components/Sheet.tsx`, `apps/web/src/lib/topLayer.ts`, `apps/web/src/components/ConfirmSheet.tsx`, `apps/web/src/styles.css`): full-viewport top-layer `<dialog>` primitive (`position: fixed; inset: 0; width: 100%; height: 100%`) with bottom-anchored drawer, drag handle, safe-area inset, drag-to-dismiss on `.sheet-drag-zone` / scrolled-to-top `.sheet-scroll`, `e.target === dialog` backdrop dismissal, `dialog.open` stale-close guard, `onClickCapture` suppression only when a drag actually occurred, and `@starting-style` + `closeTopLayer` slide transitions (reduced-motion safe). Migrated all 6 modal dialogs (`GameMenu`, `TableDialog`, `ProfileDialog` with render-time `prevOpen` draft reset, `SaveTableDialog`, `FeedbackDialog`, `FeedbackAdminDialog`) and replaced all 7 `window.confirm()` calls (`GameMenu.tsx`, `OnlineHud.tsx`, `Lobby.tsx`, `Profiles.tsx`) with `<ConfirmSheet />`.
- Menu & HUD overhaul (`apps/web/src/game/GameMenu.tsx`, `apps/web/src/game/OnlineHud.tsx`, `apps/web/src/components/BrassIcons.tsx`): thumb-zone bottom sheet with Carved-Oak Menu Groups (`.menu-group` + `.menu-item`), quick-action strip (Undo / Rules / Settings), online Host/Room group (Table & chairs, Location, Add guest, Manage players sub-view), App group (Send feedback, Reload app), separated footer danger action, and smooth sub-views (`Rules`, `Settings`, `Manage players`).
- Navigation & Back gesture (`apps/web/src/store/app.ts`, `apps/web/src/App.tsx`, `apps/web/src/game/GameScreen.tsx`, `apps/web/test/navigation.test.ts`): synced screen and sheet depth with `history.pushState` / `popstate` (deep-link `?room=CODE` safe, LIFO sheet-first dismiss, active-game stay-on-screen guard), added `endedRef` guard so local `endGame()` never races `showHistory()` into `go('home')`, caught `startViewTransition` `ready`/`finished` rejections in `topLayer.ts`, and added `10` Vitest tests in `navigation.test.ts`.
- Visual polish across all 9 screens (`components/ui.tsx`, `styles.css`, `i18n/index.ts`, `screens/*.tsx`, `App.tsx`, `GameScreen.tsx`): sticky glass-oak `TopBar` (`ArrowBackIcon`, `48px | 1fr | 48px` grid), polished `Segmented`, hover/active/focus-visible states, `text-box: trim-both cap alphabetic`, themed `scrollbar-color` & `::selection`, spacing/CTA hierarchy pass across all 9 screens, and Carved-Oak `<Suspense>` loading fallbacks.
- E2E harness (`tests/e2e/ui-polish.mjs`, `tests/e2e/post-60-fixes.mjs`, `tests/e2e/run.mjs`): added `ui-polish.mjs` covering overflow, `>=48px` touch targets, Esc/backdrop/swipe/Back sheet dismiss, all `ConfirmSheet` flows, scrolled Rules drag-non-dismiss, stacked `FeedbackDialog` + `GameMenu` sheets, active-game Back guard, deep-link `?room=ZZZZ` Back, `TableDialog`, and `Manage players`; made `post-60-fixes.mjs` detect whichever phone starts first (`witchPage` vs `otherPage`) before rigging dice queues, eliminating the 50/50 `RoomCore.start()` flake.
- Verification: `npm run typecheck`, `npm test` (108 engine + 34 room + 72 web = 214 Vitest tests), `npm run build` (PWA 44 precache entries), and `npm run test:e2e` (all 8 Playwright suites green: `single-phone`, `rigged-popups`, `multi-phone`, `m3-step2`, `history-stats`, `m6-table`, `post-60-fixes`, `ui-polish`).

**M6.6 Post-M6.5 bug fixes & build stamp (21 Dec 2026):**
- Realistic small-table throw arc (`apps/web/src/three/DiceRig.tsx`): widened `clampToTable` (`0.85` round / `0.86` rect), relaxed `carry` (`0.84` / `0.92`), scaled `wildFrom` by `seatDistance`, and scaled flight duration `T` with horizontal travel distance `horizDist` so small tables flick forward low instead of lobbing vertically.
- Soft edge-glow & HUD readability (`apps/web/src/styles.css`, `GameScreen.tsx`, `RoundScreen.tsx`): removed `0px`-blur solid `inset` perimeter lines from `.edge-glow` / `.edge-glow.self`, added dark stroke (`paint-order: stroke fill`) and tight drop shadow to `.result` / `.watch-result .result`, and enlarged `.plaque-badge-21` to `132×132 px` (`108×108 px` in `.turn-done-pop`).
- Reload confirmation & build version stamp (`apps/web/vite.config.ts`, `apps/web/src/vite-env.d.ts`, `Settings.tsx`, `GameMenu.tsx`, `i18n/index.ts`): gated both `Reload app` buttons behind `<ConfirmSheet tone="primary" />`, injected `__APP_VERSION__` (`v0.7 · <sha> · <YYYY-MM-DD HH:mm> UTC`), and displayed it via `<BuildVersionLine />` at the bottom of Settings and in-game Settings.
- Verification: `npm run typecheck`, `npm test` (108 engine + 34 room + 72 web = 214 Vitest tests), `npm run build` (PWA 44 precache entries), and `npm run test:e2e` (all 8 suites green, incl. `.build-version`, Reload confirm sheets, `.plaque-badge-21` width >= 120, and soft `.edge-glow` box-shadow assertions).

**M6.7 3D table realism, outdoor round beer table & custom coasters/decals (21 Dec 2026):**
- 3D tabletop upgrades (`apps/web/src/three/TableMesh.tsx`, `BeerGlasses.tsx`): deeper carved-oak relief (`bumpScale: 0.068`, knot rings, pores, companion `roughnessMap`) and flush `0.028`-thick 3D center mat over recessed rectangular oak deck (`y = -0.028`, collider flat at `y = 0` to preserve rule `T7` crooked-die physics); flat outdoor standing/bistro round beer table (`OUTDOOR_TOP_THICKNESS = 0.14`, rolled steel rim, tubular steel base) with selectable circular decals.
- Drop-in art libraries (`apps/web/src/lib/artCatalog.ts`, `apps/web/public/art/coasters/`, `apps/web/public/art/table-decals/`, `docs/templates/README.md`): 4 starter `512×512` coasters (`classic-brass`, `witch-brew`, `golden-21`, `tavern-hops`, `19–25 KB` each) and 4 starter `1024×1024` decals (`hexxen-crest`, `pilsner-crown`, `sunburst-21`, `chalk-ring`, `31–82 KB` each, plus `none`).
- Live Photo Coaster & multiplayer sync (`apps/web/src/components/CoasterCropSheet.tsx`, `ProfileDialog.tsx`, `GuestForm.tsx`, `SetupTable.tsx`, `RoomTable.tsx`, `packages/room/src/protocol.ts`, `core.ts`, `apps/web/src/lib/types.ts`, `game/players.ts`, `game/source.ts`, `store/online.ts`, `game/GameScreen.tsx`, `three/types.ts`): camera/gallery upload, pan/zoom/`90°` rotate cropper, `Circle` vs `Rounded square` mask & `256×256` WebP export (`<= 28 KB`), sanitized room sync (`coasterId`, `coasterShape`, `coasterPhoto <= 38_000`, `decalId`), and normalized-UV extruded rounded-square 3D beer-mat geometry.
- Verification: `npm run typecheck`, `npm test` (108 engine + 35 room + 72 web = 215 Vitest tests), `npm run build` (PWA 52 precache entries), and `npm run test:e2e` (all 9 Playwright suites green incl. new `tests/e2e/m67-coasters.mjs`).

**M6.8 Paused single-phone games & opt-in 3D tutorial (21 Dec 2026):**
- Multi-game paused store & sheets (`apps/web/src/lib/types.ts`, `store/game.ts`, `App.tsx`, `components/PausedGamesSheet.tsx`, `screens/Home.tsx`, `game/GameMenu.tsx`, `game/GameScreen.tsx`, `test/pausedGames.test.ts`): keeps up to 5 paused single-phone games in IndexedDB (`pausedGames`, auto-migrating legacy `currentGame`, conditional persist on migration/prune, and `loaded` boot gate in `App.tsx`); adds `LocalExitSheet` (Pause, End & save to history, Discard) and `PausedGamesListSheet` (direct resume for 1 game, `Continue (N)` list for 2–5).
- Opt-in 8-step playable 3D tutorial (`apps/web/src/tutorial/steps.ts`, `tutorial/TutorialScreen.tsx`, `store/app.ts`, `App.tsx`, `screens/Home.tsx`, `screens/Rules.tsx`, `i18n/index.ts`, `test/tutorial.test.ts`): lazy-loaded `'tutorial'` screen launched from Home and Rules (never auto-opens), running an isolated 2-player sandbox on `<Scene />` (plus `3D off` mode) through `Hold 1 die`, `21`, `32`, `11 Witch`, `Witch double`, `31`, `Chicken out`, and `Round end` with zero writes to `pausedGames`, `History`, or KV stats.
- E2E updates (`tests/e2e/m68-paused-tutorial.mjs`, `m6-table.mjs`, `ui-polish.mjs`, `run.mjs`): added full M6.8 coverage, hardened `m6-table.mjs` against tab overlap and non-exact button matching, and made `m68-paused-tutorial.mjs` check `aria-checked` before selecting returning players.
- Verification: `npm run typecheck` (0 errors across all 4 workspaces), `npm test` (108 engine + 35 room + 76 web = 219 Vitest tests), `npm run build` (PWA 53 precache entries), and all 10 Playwright E2E suites green (`single-phone`, `rigged-popups`, `multi-phone`, `m3-step2`, `history-stats`, `m6-table`, `m67-coasters`, `m68-paused-tutorial`, `post-60-fixes`, `ui-polish`).

**M6.9 21 Dec playtest & feedback fixes (23 Dec 2026):**
- Batch 1 (`123cf85`): leading-`32` cowardice rule alignment (`docs/rules-engine.md` `T5`/`D2`, `packages/engine/src/game.ts`, `GameScreen.tsx`, `turn.test.ts`, `eventFeed.test.ts`); Tutorial button removed from Home (Rules-only); deterministic kinematic auto-throw matching step text in `DiceRig.tsx` + `TutorialScreen.tsx` (removed swipe & manual Throw buttons); `LocalExitSheet` simplified to **Save & Quit** (`primary` confirm) and **End & Quit** (`danger` confirm) with no Cancel button; sibling `EditIcon` profile edit buttons in `SetupPlayers.tsx` and selected-profile edit in `OnlineHome.tsx`; selected round-table decal rendered in shared 2D `TableEditor.tsx`.
- Batch 2 (`42443f4`): grounded coasters/glasses/seat markers using `tableSurfaceY` (`-0.028` oak deck, `0` center mat/round table), warm cardboard coaster edge material + opaque `#291e15` backing composite, beer/foam shadows, tighter dynamic shadow frustum, and deterministic natural placement avoiding center-mat straddling (`lib/table.ts`, `BeerGlasses.tsx`, `TableMesh.tsx`, `Scene.tsx`, `table.test.ts`); replaced volatile `CanvasTexture` dice faces & stone texture with `Uint8Array`-backed `THREE.DataTexture`, added `polygonOffsetUnits: -4`, and enforced explicit transparent `renderOrder` (`diceAssets.ts`, `DiceRig.tsx`, `DieGlow.tsx`, `BeerGlasses.tsx`); stopped Settings overlay light-brown flash (`styles.css` removed `::backdrop` blur and `.menu-subview` `both` fill mode, `Scene` `frameloop="never"` when covered, suppressed `<EdgeGlows>` & background `BigMoment` `autoFocus`, expanded `Sheet.tsx` `.sheet-scroll` drag exclusions).
- Batch 3: synchronous graceful `leave(sendQuit?)` in `store/online.ts`, removed `150ms` delays in `Lobby.tsx` & `OnlineHud.tsx`, synchronous backward `go()` & `setHistoryId(null)` with `ignorePopCount` in `store/app.ts`, and `onlineIdle` empty-screen guard in `App.tsx`; `ROOM_PROTOCOL_VERSION = 2` + `VERSION_MISMATCH` + `version.json` (excluded from Workbox precache) + `/api/version` + enriched `/api/rooms/:code` (`no-store`) + SW activation wait & 15s loop-guarded `autoRefreshForBuildMismatch` + `vite:preloadError` recovery; Carved-Oak `<InviteJoinSheet />` popup on `/?room=CODE` (preserving direct rejoin when `saved?.code === linked`); `{ t: 'poke' }` / `{ t: 'poked' }` 15s per-turn cooldown + Web Push nudge in `.watch-card` for all watching players; heads-up `push-sw.js` closing prior same-tag alerts with `renotify: true`, `silent: false`, `vibrate: [200, 100, 240]`, and `300s` default push TTL. Item #15 (profile event badges) remains parked in Backlog.
- Verification: zero comments across `apps packages tests`, `npm run typecheck`, `npm test` (111 engine + 36 room + 80 web = 227 Vitest tests), `npm run build` (`dist/version.json` emitted and absent from `dist/sw.js` precache), and all 10 Playwright E2E suites green (incl. updated `m68-paused-tutorial.mjs` and `ui-polish.mjs` testing `InviteJoinSheet`, `/api/rooms/:code` `buildId`/`protocol`, host+joiner Lobby leave, and non-host offline Poke).

**Review Wave 1 + "What's new" (`v0.8`, 23 Dec 2026):**
- `P1-01` fail-closed admin auth (`apps/worker/src/helpers.ts`, `apps/worker/src/index.ts`, `FeedbackAdminDialog.tsx`): header-only `X-Admin-Key`, SHA-256 + `timingSafeEqual` (XOR fallback in Node), removed `?key=`, masked password input. Note: Bjorn must set `FEEDBACK_ADMIN_KEY` in Cloudflare Worker secrets.
- `P1-02` Web Push SSRF allowlist (`apps/worker/src/push.ts`, `apps/web/test/pushCrypto.test.ts`): `isAllowedPushEndpoint` allows only HTTPS official browser push services (FCM, Mozilla, Apple, WNS, Samsung), default port, no userinfo/IP literals.
- `P1-03` & `P1-04` room session tokens & strict turn action parsing (`packages/room/src/protocol.ts`, `core.ts`, `apps/web/src/store/online.ts`, `App.tsx`, `vite.config.ts`): bumped `ROOM_PROTOCOL_VERSION = 3`, private `tokens` map on `RoomData` stripped from `snapshot()`, returned only in `welcome` and persisted in IDB `onlineRoom`, required on existing-player `hello` (`AUTH_FAILED`), deleted on lobby removal; `parseTurnAction()` strips extra properties before persisting `RoomData.actions` or broadcasting `delta`.
- `P1-07` DO storage safety (`packages/room/src/core.ts`, `apps/worker/src/helpers.ts`, `apps/worker/src/index.ts`): strips `coasterPhoto` when `player.left = true`, caps room players (`MAX_ROOM_PLAYERS = 32` with pruning) and actions (`MAX_ROOM_ACTIONS = 4000`), stores active photo coasters under separate DO key `'coasters'` (written only when changed), resets `pushSubs`, `pokeMap`, and `lastCoastersJson` in `init()` and `alarm()`.
- `P3-01` & `P3-04` 3D crash guard & recovery (`DiceRig.tsx`, `Scene.tsx`, `GameScreen.tsx`, `TutorialScreen.tsx`): guards null `w.values` via `readTop(quat).value`; handles `webglcontextlost`/`restored` with auto-remount and session-only 2D fallback (`effectiveQuality` never overwrites saved `settings.quality`).
- `"What's new"` sheet (`content/whatsNew.ts`, `components/WhatsNewSheet.tsx`, `store/data.ts`, `App.tsx`, `screens/Settings.tsx`, `i18n/index.ts`): `v0.8` sheet auto-opens once per release on Home for returning players only (fresh installs mark current version seen), includes `"Don't show automatically on future updates"` checkbox, manual Settings entry, and suppresses during `?room=CODE` invites or active room rejoins.
- E2E harness (`tests/e2e/helpers.mjs`, `post-60-fixes.mjs`, `ui-polish.mjs`): passes `FEEDBACK_ADMIN_KEY` to `wrangler dev`, asserts `401` without auth or with `?key=`, asserts `protocol === 3` and `v0.8` stamp, and verifies `WhatsNewSheet` end-to-end.
- Verification: `npm run typecheck`, `npm test` (111 engine + 40 room + 80 web + 4 worker = 235 Vitest tests), `npm run build` (53 precache entries), `npx wrangler deploy --dry-run` (70.38 KiB / 17.38 KiB gzip), and all 10 Playwright E2E suites green (`CHROMIUM_PATH=/usr/bin/google-chrome`).

**Review Wave 2 (23 Dec 2026):**
- `P2-02` & `P2-03` (`docs/rules-engine.md`, `packages/engine/src/game.ts`, `packages/engine/test/lifecycle.test.ts`): `presentInRound()` excludes `'absent'` players from `31`, `11` (`witchToast`), and `witchDouble` mid-round drinks while keeping completed scores for `D1`; `advance()` skips the `lowest` drink when `round.results.length < 2`.
- `P2-05` & `P1-14` (`packages/engine/src/game.ts`, `rounds.test.ts`, `packages/room/src/core.ts`, `core.test.ts`, `apps/worker/src/index.ts`, `apps/web/src/game/source.ts`, `RoundScreen.tsx`, `GameScreen.tsx`, `store/online.ts`): exported `nextRoundStarter(state, seatOrder?)` and wired it with desired `seatOrderOf(...)` across room `startRound` authorization, between-round `poke`, `startRole`, `RoundScreen`, and `GameScreen` (`viewerId` / `holderId` fallback).
- `P1-15` (`apps/web/src/store/online.ts`): `checkMissedOnWelcome` skips persisting `seenEvents:${code}` and advancing `persistedSeenCount` while `document.visibilityState !== 'visible'`; `dispatch()` gates optimistic `startRound` with `nextRoundStarter` + `isHost`.
- `P4-01` & bonus `21` copy fix (`apps/web/src/tutorial/TutorialScreen.tsx`, `apps/web/src/i18n/index.ts`): locked Tutorial Step 0 die selection to index `1` (the `4` die) and updated NL/EN `tutorial.s2.body` and `tutorial.s8.body` to remove the Mexxen 2-sip claim.
- `P4-02` (`apps/web/src/store/game.ts`, `apps/web/src/game/source.ts`): unified local undo boundary with `canUndoActions` (`firstStart = actions.findIndex(a => a.type === 'startRound')`, `UNDOABLE`, paired `setSeatOrder` pop).
- `P4-03` (`apps/web/src/store/history.ts`, `apps/web/test/history.test.ts`): deduplicated concurrent `load()` calls and merged pre-load `add`/`update`/`remove`/`setAlias`/`removeAlias` mutations cleanly on resolution (persisting back if dirty).
- `P4-05` (`apps/web/src/game/GameScreen.tsx`): reused `myScore` instead of 4 redundant `scoreOf(values[0], values[1])` calls (`lastToGo` left untouched).
- `P2-01` (`content/rules.ts` / `docs/rules-source-nl.md`) left untouched (parked per Bjorn).
- Verification: zero comments across `apps packages tests`, `npm run typecheck`, `npm test` (114 engine + 41 room + 81 web + 4 worker = 240 Vitest tests), `npm run build` (53 precache entries), `npx wrangler deploy --dry-run` (71.18 KiB / 17.56 KiB gzip), and all 10 Playwright E2E suites green (`CHROMIUM_PATH=/usr/bin/google-chrome`).

**Review Wave 3A (23 Dec 2026):**
- Engine (`docs/rules-engine.md`, `packages/engine/src/game.ts`, `test/lifecycle.test.ts`, `test/turn.test.ts`, `test/scenario.test.ts`): `P2-04` single-clone `replay()` via extracted `runAction` + `globalThis.structuredClone` (JSON fallback for non-DOM runtimes), `P2-06` `H3` calendar-round doc note, `P2-07` non-finite `seatIndex` guard, `P2-08` removed dead `cockedThrow` guard, `P2-09` edge-case tests (`rejoin`, `addPlayer`, `setSeatOrder`, malformed `cockedThrow`, unknown action), `P2-10` updated `rules-engine.md` reference note.
- Room & Protocol (`packages/room/src/protocol.ts`, `core.ts`, `test/core.test.ts`): `P1-10` `presence` server message, `P1-12` `sameProfile()` skipping version bump on unchanged reconnect `hello`, `P1-13` atomic `hello`/`addGuest`/`remove` running `runEngine` before mutating players/seats/tokens/kicked.
- Worker & Push (`apps/worker/src/helpers.ts`, `push.ts`, `index.ts`, `test/worker.test.ts`): `P1-06` HTTP `404` on missing `/api/rooms/:code`, `P1-08` 64 KB WS message cap + per-socket token-bucket rate limits (`relay`/`dismiss`) + `webSocketError`, `P1-10`/`P1-12` `presence` broadcasts + unconditional `webSocketClose` broadcast, `P1-11` cursor/limit pagination capped at `40`, `P1-18` in-memory VAPID cache (env key + `WeakMap<KvStore>`), `P1-19` `AbortSignal.timeout(5000)` + endpoint-checked `pushSubs` deletion, `P1-21` multi-guest distinct-name `buildPushPayload` + hostname-only warning logs.
- Client & Push SW (`apps/web/src/store/online.ts`, `InviteJoinSheet.tsx`, `OnlineHome.tsx`, `lib/push.ts`, `public/push-sw.js`, `test/pushSw.test.ts`, `tests/e2e/helpers.mjs`, `tests/e2e/ui-polish.mjs`): `P1-06` `404`-aware JSON room fetches, `P1-10` `presence` handling + `msg.t !== 'error'` guard, `P1-16` merged `visibilitychange` listener + debounced `wakeTimer` + deduplicated `loadSeenCount`, `P1-17` `4001` kick cleanup, `P1-18` byte-for-byte VAPID key check + resubscribe, `P1-20` `isSafePath` rejecting `//` URLs + `client.navigate()` on `notificationclick`, expected 404 ignore filter for intentional `/?room=ZZZZ` checks in `ui-polish.mjs`.
- Verification: zero real comments in changed code/tests, `npm run typecheck`, `npm test` (121 engine + 43 room + 83 web + 7 worker = 254 Vitest tests), `npm run build` (53 precache entries), `npx wrangler deploy --dry-run` (75.60 KiB / 18.78 KiB gzip), and all 10 Playwright E2E suites green (`CHROMIUM_PATH=/usr/bin/google-chrome`).

**Review Wave 3B (23 Dec 2026):**
- 3D lifecycle & perf (`DieGlow.tsx`, `diceAssets.ts`, `TableMesh.tsx`, `TavernRoom.tsx`, `BeerGlasses.tsx`, `DiceRig.tsx`, `throwStream.ts`, `Scene.tsx`): `P3-02` component-scoped material & cloned/label texture disposal + bounded FNV-1a LRU coaster cache (`MAX_COASTER_CACHE = 24`); `P3-03` `ImageData` pixel loops for `outdoorTopTexture`, `oakReliefTexture`, and `wallTexture` + `if (isRound) return null` guard on `woodBundle`; `P3-05` `<Physics paused={props.phase === 'settled'}>`, translucent clearcoat `casino` dice (dropped `transmission`), hidden `DieGlow` early return & conditional `<pointLight>`, and `<instancedMesh>` batching for 12 corner rivets, 6 bottles, and 6 barrel hoops; `P3-06` zero-closure `for` loops in `DiceRig` `useFrame`, hoisted `readQ`, and read-head `StreamPlayer`; `P3-10` hoisted `seatDotGeo`/`witchSeatRingGeo` (glass `"Plons!"` physics unchanged); `P3-11` memoized `watch`/`onSplash` and un-exported internal thickness/height constants.
- Audio, haptics, PWA & HTML (`lib/sound.ts`, `lib/haptics.ts`, `vite.config.ts`, `index.html`): `P3-07` `ctx.state !== 'running'` resume + per-context cached `clack`/`splash` noise buffers with varied `playbackRate`; `P3-08` `isIos()`-guarded `iosSwitch()` with synchronous first pulse; `P3-09` Workbox `CacheFirst` runtime caches (`hexxen-art`, `hexxen-icons`) + Vite 8 `rolldownOptions.output.codeSplitting` (`vendor-three`, `vendor-rapier`), trimming precache from 53 entries (`7488.43 KiB`) to 39 entries (`6233.69 KiB`) with zero chunk warnings and `version.json` excluded; `P3-11` added `mobile-web-app-capable`.
- Frontend (`i18n/index.ts`, `store/stats.ts`, `lib/exportText.ts`, `screens/History.tsx`, `game/Notifications.tsx`, `styles.css`, `store/online.ts`, `screens/Lobby.tsx`, `screens/Settings.tsx`, `FeedbackAdminDialog.tsx`, `store/history.ts`, `test/history.test.ts`, `store/game.ts`, `TableEditor.tsx`, `OnlineHud.tsx`, `GameScreen.tsx`): `P4-04`/`P4-11` localized `formatDuration`, `emptyLabel`, and all export strings via `translate()` and removed unused `game.cocked`; `P4-06`/`P4-10` top-layer native `<dialog>` `BigMoment` with guarded `onCancel` and `onDoneRef`; `P4-07` `bufferedAmount` flush polling on quit + ref-managed timeout cleanup across `GameScreen`, `Lobby`, `History`, `FeedbackAdminDialog`, and `Settings`; `P4-08` batched `setAliases` (+ Vitest) and debounced local paused-game IDB writes (`350ms`) with immediate flush on lifecycle transitions, `visibilitychange` (hidden), and `pagehide`; `P4-09` `useId()` `TableEditor` gradient and single consolidated host `<TableDialog>`.
- Verification: zero real comments in changed code/tests, `npm run typecheck` (4/4 workspaces clean), `npm test` (121 engine + 43 room + 84 web + 7 worker = 255 Vitest tests), `npm run build` (39 precache entries, `version.json` excluded, `hexxen-art`/`hexxen-icons` present, zero warnings), `npx wrangler deploy --dry-run` (75.60 KiB / 18.78 KiB gzip), and all 10 Playwright E2E suites green (`CHROMIUM_PATH=/usr/bin/google-chrome`).

## Review Wave 4 (23 Dec 2026)

- `P1-22` (`apps/worker/src/helpers.ts`, `apps/worker/src/index.ts`, `apps/worker/test/worker.test.ts`): unbiased rejection-sampling `randomCode()` for room and recovery codes with unit tests.
- `P5-01` (`.github/workflows/ci.yml`): GitHub Actions CI running `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build:vite`, `npx wrangler deploy --dry-run`, plus Chromium E2E job uploading failure screenshots.
- `P5-02` (`scripts/check-conventions.mjs`, `package.json`): `npm run lint` enforcing zero comments across `apps/`, `packages/`, `tests/`, and `scripts/`, NL/EN i18n key parity, `@hexxen/engine` purity, and Dutch-leak checks.
- `P5-03` (`tests/e2e/english-smoke.mjs`): English (`en-GB`) end-to-end smoke test covering setup, Location, turns, popup draining, History detail, and English ASCII WhatsApp export.
- `P5-05` (`tests/e2e/helpers.mjs`): capped Wrangler dev log buffer at 200 chunks, replaced fixed `waitForTimeout(80)` in `maybeConfirmKeepLowest` with `confirmBtn.waitFor`, and added `saveFailureScreenshot`.
- `P5-06` (`package.json`, `apps/web/package.json`, `package-lock.json`): added `build:vite` to avoid double `tsc` in E2E/CI and aligned `"@hexxen/room": "*"` (synced lockfile cleanly so `npm ci` passes).
- `P5-08` (`README.md`, `tests/e2e/README.md`, `handoff.md`): refreshed repo docs, E2E suite list (11 suites), and top status header.
- Lightweight `tests/e2e/run.mjs` upgrade (skipped `P5-04`/`P5-07` rewrite/renames): runs all 11 suites without aborting on first failure, prints timed PASS/FAIL summary, sets `E2E_ARTIFACTS_DIR`, and builds via `build:vite`.
- Verification: `npm run lint` PASS, `npm run typecheck` (4/4 workspaces clean), `npm test` (121 engine + 43 room + 84 web + 9 worker = 257 Vitest tests), `npm run build` (39 precache entries, 6233.69 KiB, zero warnings), `npx wrangler deploy --dry-run` (75.69 KiB / 18.85 KiB gzip), and all 11 Playwright E2E suites green (`CHROMIUM_PATH=/usr/bin/google-chrome`).

## Next step

- **Action needed from Bjorn:**
  1. Set `FEEDBACK_ADMIN_KEY` in Cloudflare Worker secrets so the fail-closed Feedback Inbox works in production (`P1-01`).
  2. Decide `P2-01` (`T7` crooked-die wording contradiction between `docs/rules-engine.md` and `apps/web/src/content/rules.ts`).
- When Bjorn approves next features: begin **Forward Advisory Stage 1** (Screen Wake Lock, WebAudio compressor + 8-sound preview board, haptic diagnostic, 18–20 Hz interpolated `throwFrame` streaming) in `docs/roadmap.md`.
