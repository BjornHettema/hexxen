# Hexxen roadmap

The single task list for this project. Any assistant picking up work should read this file, then `CLAUDE.md` (conventions, checks, deploy), `docs/v1-plan.md` (V1 master plan), `docs/v2-research.md` (6-track V1.0 → V2 research dossier), and `handoff.md` (detailed log of what changed and why).

Last updated: 1 Jan 2027 (Wave A + Wave B built on branch `review/wave-a-b`, waiting for review).

## How to use this file

- Work top to bottom: milestones are in priority order. Inside a milestone, tasks are roughly in build order.
- Tick a box (`- [x]`) when a task is done, tested and pushed to `main`. Add the date.
- New ideas go to **Backlog**, not into a milestone, until Bjorn picks them.
- Bjorn often sends feedback as a list of small points and says "do not build until I say build". Collect those under **Inbox** first, then build them together when he says so.
- When a decision is needed, ask Bjorn. Do not guess on product questions; the open questions are listed per milestone.

## The project in five lines

- **What:** a phone web app (PWA) for Hexxen, a bar variant of the dice drinking game Mexxen, with digital 3D dice on a shared table.
- **Who:** Bjorn (product owner, tests on an Android phone, Honor 400 + Chrome). He does not read code.
- **Live:** https://hexxen.bjornhettema.workers.dev, auto-deployed from `main` by Cloudflare Workers Builds.
- **Design:** [Hexxen Design Hub](https://www.figma.com/design/0a8zX4l6a3eqQVpAK8SPix) (tokens, components, `361×720` screens, M7 Play Store kit, coasters/decals/badges studio) & [Hexxen1](https://www.figma.com/make/cgrq8Vm8yjy4v7gMZrWraD/Hexxen1) (Figma Make code sandbox).
- **Stack:** npm workspaces. `packages/engine` (pure TypeScript rules, actions in, state + events out), `packages/room` (multiplayer protocol and room logic), `apps/worker` (Cloudflare Worker + Durable Object per room), `apps/web` (Vite + React + react-three-fiber + Rapier, NL/EN).
- **Rules:** `docs/rules.md` (card), `docs/rules-engine.md` (interpretations with rule codes; every code has a test).

## Done

- **M0** Repo, docs, engine basics. 10 Dec 2026
- **M1** Complete rules engine with tests. 10 Dec 2026
- **M2** Playable on one phone: profiles, table editor, 3D dice with physics, camera, scoreboard, popups, sounds, vibration, rules screen, PWA. 10 Dec 2026
- **M3 step 1** Multi-phone play: rooms on Cloudflare, join by QR/code/link, lobby, extra players on any phone, host tools (skip, kick, undo, end), synced game, watch view, reconnect. 10 Dec 2026
- **M3 step 2** Multi-phone finished (11 Dec 2026): live ~30 Hz throw streaming replayed from each watcher's seat with authoritative engine results, per-player `offline`/`reconnecting` presence tags on scoreboard/round/lobby/watch card plus host one-tap skip (no automatic timeout skip), versioned incremental `delta` broadcasts with `resync` -> `snapshot` recovery, and long-pause rejoin fixes + E2E verification (`m3-step2.mjs`). Details in `handoff.md`.
- **M5** Stats across evenings (17 Dec 2026): silent Cloudflare KV player ID + short recovery code for phone linking, 4-tier player matching (`alias > profileId > clientId > normalized name`), per-player totals (games, sips, avg/game, lowest, Witch, 21s, coward rate), evening records, per-location stats, export-only pure ASCII WhatsApp table (`<= 36` chars/line, zero emojis, no import, no charts), Carved Oak & Tarnished Brass visual foundation, and E2E (`history-stats.mjs`). Details in `handoff.md`.
- **M6** Atmosphere & polish (17 Dec 2026): Carved Oak & Tarnished Brass redesign across all 2D screens and popups (zero Unicode emojis, zero `.card` stacking), optimized art pack (`home-backdrop.webp`, circular event plaques `01`–`07`, maskable PWA icons, oak tabletop albedo & uniform-scaled center brass inlay), 3D `<TavernRoom />` + warm-lantern procedural IBL in `high` quality (plain in `low`), seat beer glasses with identical Rapier colliders across `high`/`low` + `glassClink`/`splash` + 8-droplet foam burst + Witch's seat relic candle/ring, crooked die ("scheef", rule `T7`) single-die free rethrow preserving `holdUsed`, custom coaster & tabletop decal templates in `docs/templates/`, and E2E (`m6-table.mjs`). No extra dice styles added yet beyond Standard, Casino, and Stone. Details in `handoff.md`.
- **Post-60-round session (19 Dec 2026):** Fixed right-side HUD button column & `ThrowRing` alignment (now starts at `0/3`), aligned scoreboard lowest score under the Score column, disabled `Keep` when a die is selected for reroll, added rolled dice + score & brief reveal pause to the Witch-double popup, added consolidated `"While you were away"` drink catch-up popup across reconnect/cold reload, added all-players-21 fullscreen golden celebration + fanfare, updated EN `"Coward"` phrasing to `"Chicken out"` (NL `"Laf"` unchanged), added PWA Reload app button in Menu & Settings, added separate pre-game Location field synced online with recent chips & table pre-fill, bumped multi-phone room inactivity TTL from 12h to 24h (delete immediately on expiry), extended ephemeral realtime sync (`tableLive` for hand aiming, single-die pickup, tapped-die glow, and roll cues), added opt-in Web Push notifications (`push-sw.js` + zero-dep Web Crypto Worker sender), and added KV-backed in-app Feedback dialog + Feedback inbox. Details in `handoff.md`.
- **M6.5** V1 Frontend & Menu Overhaul (21 Dec 2026): reusable top-layer `<Sheet />` bottom sheets (drag-to-dismiss, `closedby="any"` + backdrop-click fallback, `@starting-style` + `closeTopLayer` transitions, stale-close guard), migrated all 6 modal dialogs (`GameMenu`, `TableDialog`, `ProfileDialog`, `SaveTableDialog`, `FeedbackDialog`, `FeedbackAdminDialog`), replaced all 7 `window.confirm()` calls with `<ConfirmSheet />`, redesigned `GameMenu` + `OnlineHud` as thumb-zone grouped Carved-Oak panels with quick-action strip and sub-views (`Rules`, `Settings`, `Manage players`), synced navigation & Android Back gesture with `history.pushState`/`popstate` (sheet-first dismiss, active-game stay-on-screen guard) + progressive directional `startViewTransition`, polished sticky symmetric glass-oak `TopBar` + `Segmented` + `text-box` alignment + themed scrollbars/selection across all 9 screens, added Carved-Oak `<Suspense>` loading fallbacks, and added `tests/e2e/ui-polish.mjs` (+ made `post-60-fixes.mjs` starter-order deterministic). Details in `handoff.md`.
- **M6.6** Post-M6.5 bug fixes & build stamp (21 Dec 2026): scaled 3D throw flight time `T` with horizontal travel distance and relaxed assistive braking for realistic small-table throws (`DiceRig.tsx`), removed hard `0px`-blur rectangular border from `.edge-glow` / `.edge-glow.self` (`styles.css`), added dark contrast stroke/shadow to rolled `.result` numbers, enlarged `.plaque-badge-21` to `132×132 px` (`108×108 px` in `.turn-done-pop`), gated both `Reload app` buttons behind `<ConfirmSheet tone="primary" />`, and injected `__APP_VERSION__` (version, short commit SHA, UTC build timestamp) at the bottom of Settings and in-game Settings. Details in `handoff.md`.
- **M6.7** 3D table realism, outdoor round beer table & custom coasters/decals (21 Dec 2026): deepened carved-oak relief + flush-collider `2.8 mm` 3D center mat preserving `T7` crooked-die physics (`TableMesh.tsx`), styled round tables as flat outdoor standing/bistro beer tables with steel rim & X-frame base, added `artCatalog.ts` + 4 starter round-table decals & 4 starter player coasters (drop-in ready), added live **Photo Coaster** (`CoasterCropSheet.tsx`: camera/gallery upload, pan/zoom/`90°` rotate, `Circle` vs `Rounded square` crop, `256×256` WebP `<= 28 KB`, multi-phone sync, matching 3D disc / rounded-square cardboard mesh in `BeerGlasses.tsx`), and added `tests/e2e/m67-coasters.mjs`. Details in `handoff.md`.
- **M6.8** Paused single-phone games & opt-in 3D tutorial (21 Dec 2026): multi-game paused list in IndexedDB (`pausedGames`, capped at 5, auto-migrating legacy `currentGame`), 3 local exit actions (**Pause (continue later)**, **End & save to history**, **Discard**) via `<LocalExitSheet />`, direct Home resume for 1 game or `<PausedGamesListSheet />` (`Continue (N)`) for 2–5, opt-in playable 8-step 3D tutorial (`TutorialScreen.tsx`, `tutorial/steps.ts`) launched from Home and Rules with zero writes to `pausedGames`, `History`, or KV stats, and `tests/e2e/m68-paused-tutorial.mjs`. Details in `handoff.md`.
- **M6.9** 21 Dec playtest & feedback fixes (23 Dec 2026): 14 items from single-phone & `TSRN` 45-round playtest shipped in 3 batches — tutorial auto-throw matching text (#1), tutorial button moved strictly to Rules (#2), local leave-game menu simplified to **Save & Quit** / **End & Quit** with confirmations and no Cancel (#3), editable player profiles in `SetupPlayers` & `OnlineHome` (#4), round-table decal in 2D `TableEditor` preview (#5), grounded natural coasters with cardboard sides & tighter shadows (#6), synchronous online leave fixing empty lobby screen (#7), `ROOM_PROTOCOL_VERSION` + `version.json` + `vite:preloadError` stale PWA mismatch recovery (#8), Carved-Oak `<InviteJoinSheet />` popup on `?room=CODE` (#9), offline turn **Poke** button with 15s cooldown & Web Push nudge (#10), heads-up non-silent vibrating Web Push with 300s TTL (#11), `THREE.DataTexture` dice pips preventing faceless dice (#12), Settings overlay flicker fixes (#13), and leading-`32` cowardice rule alignment (#14). Item #15 (profile event badges) parked in Backlog. Details in `handoff.md`.
- **Review Wave 1 + "What's new" (`v0.8`)** (23 Dec 2026): fail-closed header-only SHA-256 + `timingSafeEqual` admin auth (`P1-01`, `type="password"` input), HTTPS official browser push endpoint allowlist (`P1-02`), private per-player room session tokens (`P1-03`, `ROOM_PROTOCOL_VERSION = 3`), strict `parseTurnAction` sanitization (`P1-04`), `coasterPhoto` stripping on `left` + separate DO `'coasters'` storage key + player/action caps (`P1-07`), `DiceRig` null `watch.values` crash guard (`P3-01`), session-only `webglcontextlost`/`restored` recovery (`P3-04`), Worker unit tests (`apps/worker/test/worker.test.ts`), and `<WhatsNewSheet />` (returning users only, once per release, mute checkbox, manual Settings entry, suppressed on `?room=CODE` invites). Details in `handoff.md`.
- **Review Wave 2** (23 Dec 2026): excluded mid-round quitters from `31`/`11`/`witchDouble` drinks (`P2-02`), skipped lowest-score drink when `< 2` players finished with a score (`P2-03`), exported `nextRoundStarter(state, seatOrder?)` for `R8` clockwise round-start & between-round Poke (`P2-05`/`P1-14`), deferred `seenEvents` persist while hidden & gated optimistic `startRound` (`P1-15`), locked Tutorial Step 1 to die `4` and fixed Steps 2 & 8 `21` copy to Hexxen's 1-sip rule (`P4-01`), unified dynamic `startRound` local undo boundary (`P4-02`), merged pre-load `useHistory` mutations safely (`P4-03`), and deduplicated 4× `scoreOf` in `GameScreen` (`P4-05`). `P2-01` (`T7` wording in `content/rules.ts`) parked. Details in `handoff.md`.
- **Review Wave 3A** (23 Dec 2026): HTTP `404` on missing `/api/rooms/:code` (`P1-06`), WS message size cap + per-socket token-bucket rate limiting + `webSocketError` (`P1-08`), lightweight `presence` broadcasts + unconditional `webSocketClose` broadcast (`P1-10`), feedback KV pagination capped at 40 (`P1-11`), no-op reconnect `hello` skipping version/DO writes (`P1-12`), atomic `RoomCore` `hello`/`addGuest`/`remove` (`P1-13`), merged `visibilitychange` + debounced `wakeTimer` + deduplicated `seenEvents` IDB load (`P1-16`), `4001` kick cleanup (`P1-17`), VAPID key mismatch resubscribe & Worker VAPID cache (`P1-18`), `AbortSignal.timeout(5000)` + endpoint-checked push cleanup (`P1-19`), `push-sw.js` protocol-relative URL guard + client `navigate()` (`P1-20`), multi-guest push copy & hostname-only warning logs (`P1-21`), single-clone `replay()` via `structuredClone` (`P2-04`), `H3` calendar-round doc note (`P2-06`), non-finite `seatIndex` guard (`P2-07`), dead `cockedThrow` guard removal (`P2-08`), engine edge-case tests (`P2-09`), and `rules-engine.md` comment-wording update (`P2-10`). Details in `handoff.md`.
- **Review Wave 3B** (23 Dec 2026): GPU material/texture disposal + bounded FNV-1a coaster LRU cache (`P3-02`), `ImageData` pixel loops + round-table `woodMat` guard (`P3-03`), paused Rapier when `settled`, translucent clearcoat `casino` dice, hidden `DieGlow` light gating, and `InstancedMesh` rivets/bottles/hoops (`P3-05`), zero-closure `DiceRig` `useFrame`, reused `readQ`, and read-head `StreamPlayer` (`P3-06`), `AudioContext` `!== 'running'` resume + cached noise buffers (`P3-07`), `isIos()`-guarded sync-first haptic pulse (`P3-08`), Workbox `CacheFirst` art/icon runtime caching + Vite 8 `vendor-three`/`vendor-rapier` chunk split (precache 53 → 39 entries, zero warnings, `P3-09`), hoisted seat marker geometries (`P3-10`), memoized `watch`/`onSplash`, `mobile-web-app-capable`, un-exported internal constants (`P3-11`), localized duration & WhatsApp exports (`P4-04`), removed unused `game.cocked` (`P4-11`), top-layer `<dialog>` `BigMoment` with `onDoneRef` (`P4-06`/`P4-10`), `bufferedAmount` quit flush & ref-managed timers (`P4-07`), batched `setAliases` & debounced local IDB writes (`P4-08`), and `useId()` `TableEditor` gradient + single consolidated `TableDialog` (`P4-09`). `P4-12` (`styles.css` split) skipped. Details in `handoff.md`.
- **Review Wave 4** (23 Dec 2026): unbiased rejection-sampling `randomCode` + Worker tests (`P1-22`), GitHub Actions CI running `lint`, `typecheck`, `test`, `build:vite`, `wrangler deploy --dry-run`, and Chromium E2E with failure screenshot uploads (`P5-01`), `scripts/check-conventions.mjs` + `npm run lint` enforcing zero comments, NL/EN i18n parity, engine purity, and Dutch-leak checks (`P5-02`), `tests/e2e/english-smoke.mjs` (`P5-03`), capped Wrangler logs + deterministic `confirmBtn.waitFor` in `helpers.mjs` (`P5-05`), `build:vite` avoiding double `tsc` + aligned `"@hexxen/room": "*"` + lockfile sync (`P5-06`), refreshed `README.md`, `tests/e2e/README.md`, and `handoff.md` header (`P5-08`), and lightweight `tests/e2e/run.mjs` upgrade (runs all 11 suites with timed summary and failure screenshots). `P5-04`/`P5-07` skipped. Details in `handoff.md`.
- **23 Dec production feedback bug fixes** (27 Dec 2026): reconciled rule `T5`/`D2` so `32` counts as a physical valid roll toward the 2-roll stop minimum (`[32, stop]` = cowardice, `[32, X, stop]` = free), fixed `WhatsNewSheet` opt-out checkbox single-line alignment on `361 px` screens, renamed History `"Evenings"`/`"Avonden"` strings to `"Games"`/`"Spellen"`, and renamed `LocalExitSheet` actions to **Continue later** / **End game** (NL **Later verder** / **Spel beëindigen**). Details in `handoff.md`.
- **Forward Advisory Stage 1 — Bar-table polish & endurance** (27 Dec 2026): Screen Wake Lock during active game/lobby/tutorial with Settings toggle (default On) and visibility recovery, shared WebAudio master bus (`185 Hz` high-pass + compressor + `witchy` 2nd-harmonic boost) with collapsible 8-sound preview board in Settings, honest 3-state vibration diagnostic (`sent` / `blocked` / `unsupported`) + toggle confirmation pulse, and `19.2 Hz` (`52 ms`) cubic-Hermite interpolated `throwFrame` streaming (~37% fewer DO WebSocket frames). Details in `handoff.md`.
- **V1 Research Dossier, Skills Refresh & Profile Badge System (`B1..B5`)** (27 Dec 2026): saved `docs/v1-research.md`, locked V1 decisions in `docs/v1-plan.md` (Capacitor over TWA for future `M7`, M4 deferred), refreshed all 5 `.agents/skills/hexxen-*` skills, added `hexxen-badges-identity`, installed `threejs-aaa-vfx-builder`/`threejs-debug-profiler`/`threejs-qa-release`, and shipped Profile Badges `B1..B5` (`unlucky-11`, `lucky-32`, `witch-cauldron`, `centurion-100`, `iron-witch`). Details in `handoff.md`.
- **V1 Release Wave (`B6..B7`, `P2-01`, battery saver, Unified Table Lobby, Tavern Milestones, PNG Recap Card)** (28 Dec 2026): added `high-roller` (`B6`: 3 consecutive rounds ending on `21`) and `need-glasses` (`B7`: 3 `invalidThrow` events in one round) medallions (`X / 7`), aligned crooked-die `T7` wording (`0` sips, free single-die rethrow), enabled on-demand 3D rendering (`frameloop="demand"` + `invalidate()` wake bridges), shipped offline-first Unified Table Lobby with atomic `POST /api/rooms/promote`, mid-game QR promotion (`RoomInviteSheet`), and seat claiming (`claimSeatId` + live handover to `'watch'`, `tests/e2e/unified-lobby.mjs`), added Round 50 & Round 100 Tavern Milestones (warmer lantern lighting, hearth rim & 4s reduced-motion-safe `HearthEmbers`, engraved tarnished-brass `L · 50` / `C · 100` tabletop ring, History `.marathon-pill`, deduplicated `badgeChime`), and added client-side `1080×1350` Carved-Oak WhatsApp PNG Recap Card (`recapCard.ts`, Web Share Level 2 files + PNG download fallback, verified in `badges.mjs`). Details in `handoff.md`.
- **Post-V1 Quality, Always-Ready QR Lobby, Settings Overhaul, Bundle Diet & Server Hardening** (29 Dec 2026): added phone-first `/learn` rule (`AGENTS.md`, `CLAUDE.md`) and synced all 6 `.agents/skills/hexxen-*` skills; eliminated duplicate Rapier WASM (`vendor-three` `3,193.91 kB` -> `956.61 kB`, `vendor-rapier` `2,236.40 kB`, PWA precache `6,293 KiB` -> `4,295.82 KiB` / `38 entries`), deleted dead screens (`SetupPlayers.tsx`, `SetupTable.tsx`, `OnlineHome.tsx`), fixed the `"View results"` `startViewTransition` vs `leave()` race (`pendingTargetScreen`), and permanently dropped `M4` Real-Dice Tracker; redesigned Settings (`FB-29-2`) into 4 bar-priority sections with collapsed `"Test sound & vibration"` & `"Link from another phone"` disclosures and a slimmed in-game view (sections 1 & 2 + `BuildVersionLine`); shipped Always-Ready 24h QR Table Lobby (`FB-29-1`) with auto-provisioned room & compact `.play-qr-bar` (tap-to-enlarge `RoomInviteSheet`, 4-letter code, Share button), `syncHostRoster` protocol support, draft-room stashing with silent solo Back exit, wake lock on `play`, offline fallback, and aligned `soloPhoneOnline` turn/viewer/badge/menu behavior; shipped `P1-05` Worker hardening (`4 KB` JSON body caps/`413`, per-IP token-bucket rate limits/`429`) and `HEX-XXXX-XXXX` auto-upgrade keeping `code:HEX-XXXX` permanently in KV as a backup alias; bumped build stamp and `"What's new"` release sheet to **`v0.9`**. Details in `handoff.md`.
- **29 Dec 7-item feedback wave** (29 Dec 2026): scaled 3D beer glasses & coasters ~1.6× (`GLASS_HEIGHT = 1.22`, `GLASS_RADIUS = 0.43`, adjusted `glassLayout` clearances) to match readable dice; fixed Dutch button text overflow across Home/Game/Settings/Segmented/Paused sheets at `361×720` (with 48px minimum inline target on `.segmented button`); removed duplicate `"Badges"` heading in `ProfileTrophySheet` and tightened `Profiles` rows with compact `.icon-btn` Edit/Delete and `.profile-badge-count` pill (`X/8`); kept 4-letter room code cleanly on one line in `.play-qr-bar` and `.lobby-code`; removed text share buttons everywhere (deleted `exportText.ts`, kept PNG scorecard share only); and added `B8` **`apprentice`** (*Apprentice / Leerling*) badge + expanded the interactive tutorial to 10 steps (Step 1 select/create player, Step 2 offline `DEMO` QR lobby & `TableEditor` preview, Steps 3–10 scripted dice scenarios awarding `apprentice` on completion). Details in `handoff.md`.
- **V1.0 — Reliability & Sensory Fixes** (29 Dec 2026): added client `actionId` idempotent deduplication in `packages/room` (`recentActionIds` capped at 64, stripped from snapshots), client outbox replay on `welcome` + full-jitter reconnect backoff (`reconnectDelayMs`) in `apps/web`, global passive `pointerdown` `AudioContext` unlock + `visibilitychange` `resumeAudio()` fixing silent `'watch'` mode, single synchronous `userActivation`-guarded iOS `<input switch>` haptic pulse, and zero-PII Cloudflare Workers Observability (`"observability": { "enabled": true }` + `logEvent` structured JSON logs). Details in `handoff.md`.
- **QA & Red-Team `/swarm` Foundation Kit** (30 Dec 2026): added collision-free dynamic HTTP + DevTools `--inspector-port` allocation in `tests/e2e/helpers.mjs`, standalone `npm run test:chaos` runner (`tests/chaos/run.mjs`), and auto-discovered `.agents/skills/hexxen-qa-swarm/` skill (`SKILL.md`, `worker-briefs.md`, `rubric-and-report.md`) for parallel 6-worker + verifier game critique and adversarial testing. Details in `handoff.md`.
- **Full QA, Critique & Red-Team `/swarm` Audit (Mode A)** (30 Dec 2026): ran all 5 specialists + independent verifier against isolated local servers, landed 5 permanent fuzz/chaos suites (`9fcfc58`, 329/329 Vitest tests, 13/13 E2E green), and published `docs/qa-audit-report.md` (**0 `S0`**, **3 `S1`**, **9 `S2`**, **9 `S3`**, plus **4 `C1`–`C3`** UX critiques awaiting Bjorn's pick; zero production code edits). Details in `handoff.md`.
- **QA Fix & Polish Wave (All 4 Batches, 25 Items)** (30 Dec 2026): shipped all 21 audit defects (`S1-1..S1-3`, `S2-1..S2-9`, `S3-1..S3-9`) and 4 approved UX polish picks (`C1-1A`, `C1-2A`, `C2-1A/B`, `C3-1`) across commits `43ee77b`, `58203c0`, `efcdb8b`, and `ff0f3d9` — `B5` streak reset on `leave`, `RoomCore` `Object.hasOwn` guards & cleared `badges` deletion, UTF-8 WS cap, hardened IndexedDB loaders (`storage-pwa.mjs` 100% green), safe `i18n` fallback, deduplicated PWA precache (`33 entries`), overlap-free 50 cm 12p `glassLayout`, guarded `useSwipe`, instanced `BeerGlasses` (`<100` draw calls at 12p `high`), `0 FPS` idle `DieGlow`, zero-leak quality-switch texture disposal, brighter high-quality rim light, scrollable 12p landscape scoreboard, landscape `BigMoment` CTA fit, Carved-Oak `type="text"` inputs, unburied `.toasts` behind `BigMoment`, restored `'settled'` phase on mid-turn `claimSeatId`, `>= 48px` `.resize-handle` & `maxLength=16`, `500ms` queued `BigMoment` delay, streamlined 0-profile QR `InviteJoinSheet`, brass-accented fallback `Gooi` button, and NL `"3D-weergave"`. Verified: 354/354 Vitest, 3/3 chaos, 13/13 E2E. Details in `handoff.md`.
- **PWA stale-cache recovery & white-screen prevention** (30 Dec 2026): added `apps/web/public/_headers` (`no-cache`/`no-store` for HTML, SW, `version.json`, and manifest; `immutable` for `/assets/*`), rotated Workbox `cacheId` to `'hexxen-v2'`, purged stuck legacy `workbox-precache-v2*` caches on SW `activate` (navigating open same-origin clients once without touching IndexedDB), added inline dark `#120d0a` fallback styles + pre-React script/CSS load-failure recovery & 8 s fallback card in `index.html`, added React `ErrorBoundary` + `hardReloadCaches()` with NL/EN i18n keys, and wrapped `useData`/`useGame`/`useHistory`/`useOnline.init` IndexedDB boot reads in `try/catch` (incl. `onlineRoom` validation). Verified: 369/369 Vitest, 3/3 chaos, 13/13 E2E. Details in `handoff.md`.
- **Multi-phone test fixes** (10 Dec 2026): host undo syncs to every phone, local-only sounds (11, 31, 32, drink tune), one continue button for the Witch/drinker with a 10 s "waiting for X" countdown elsewhere, Witch double popup for the Witch, quiet catch-up after unlocking, throw ring counts finished throws, watcher camera turns to the active player, join with code from home, QR caption, steady chair size, left players kept in the scoreboard, stronger glow, game-over backdrop. Details in `handoff.md`.
- **11 Dec points** (11 Dec 2026): chairs cannot overlap, table save button in the top corner, score shows 2 s after keeping and the game moves on by itself, dice tumble freely while held, language in Settings, names instead of "Jij" in drink notices, 21 circle centred and in line, light assist made lighter (Settings switch removed). Several games at once: answered yes. Details in `handoff.md`.
- **Feedback rounds** (10 Dec 2026, all built and live): edge glow instead of arrows, Play/Continue home, playing history with sortable stats and location, end game with saved results, keep/lowest confirm, 21/32/31/witch-double/coward/clumsy/water popups and sounds, compact scoreboard with pinned lowest score, throw counter ring, flags for language, cleanup and optimization sweep. Details in `handoff.md`.

## Inbox (collected feedback, not built yet)

- [x] **Parked decision (`P2-01`):** update `apps/web/src/content/rules.ts` `T7` crooked-die copy to match `docs/rules-engine.md` (0 sips free single-die rethrow). Shipped 28 Dec 2026 alongside `frameloop="demand"`.
- [x] **Set `FEEDBACK_ADMIN_KEY` in Cloudflare Worker secrets** so the fail-closed Feedback Inbox works in production (`P1-01`). Configured 28 Dec 2026 via salted PBKDF2-SHA256 `FEEDBACK_ADMIN_VERIFIER` Worker secret.
- [x] **Unified Always-Lobby & mid-game phone join (`FB-26-2`, 26 Dec 2026, room `FVHU`):** shipped 28 Dec 2026 — offline-first Table Lobby, atomic `POST /api/rooms/promote`, mid-game QR promotion (`RoomInviteSheet`), and `claimSeatId` handover.
- [x] **Profile event badges (`FB-21-10`, `FB-26-1`, `FB-26-3`, 21 & 26 Dec 2026, rooms `TSRN` & `FVHU`):** shipped 27–28 Dec 2026 (`B1..B7`: `unlucky-11`, `lucky-32`, `witch-cauldron`, `centurion-100`, `iron-witch`, `high-roller`, `need-glasses`).
- [x] **Round 50 / Round 100 Tavern Milestones & Visual Carved-Oak WhatsApp PNG Recap Card:** shipped 28 Dec 2026.
- [x] **Always-Ready 24h QR Table Lobby (`FB-29-1`):** shipped 29 Dec 2026 — opening **Play** auto-provisions a fresh 24h room with compact `.play-qr-bar` (mini QR tap-to-enlarge, 4-letter code, Share), silent solo Back exit preserving any older `Rejoin` pointer, and silent offline fallback.
- [x] **4-section compact Settings overhaul (`FB-29-2`):** shipped 29 Dec 2026 — ordered by bar-night frequency (`Sound, vibration & screen`, `Gameplay & scoreboard`, `Player code & notifications`, `Language & app`) with collapsed diagnostics/link disclosures and slimmed in-game Settings.
- [x] **29 Dec 7-item KV feedback wave:** scaled 3D glasses & coasters (~1.6×), fixed `361×720` Dutch button overflow, deduplicated `Badges` heading & compacted `X/8` row layout, kept 4-letter lobby code on one line, removed text share buttons everywhere (image scorecard only), and added `B8` `apprentice` (*Apprentice / Leerling*) badge + 10-step player & QR lobby tutorial.

Low priority, separate track (Bjorn asked to keep it apart):
- [ ] **Vibration works on no phone** — root cause identified in `docs/v2-research.md` (29 Dec 2026): Chromium Bug `#436751434` (Android 13+ drops `<= 1000ms` `USAGE_UNKNOWN` pulses when touch feedback is off; fixed upstream 17 Dec 2026 via `USAGE_MEDIA`) + async gameplay calls in `GameScreen.tsx`. **V1.0** (29 Dec 2026) landed global `pointerdown` audio unlock + single synchronous `userActivation`-guarded iOS `<input switch>` haptic pulse; native Android haptics follow in **M7** (`@capacitor/haptics`).

Not tested yet: iPhone haptics (#46), iPhone home-screen app (#49).

## Milestone M3 step 2: multi-phone, finished

Goal: playing with several phones at the bar feels as good as one phone.

- [x] **Real multi-phone test with Bjorn** (2026-12-10, 3 phones incl. an iPhone). Joining, lobby, popups, reconnect and history work; the fixes it found are built (see Done).
- [x] **Live throw streaming** (11 Dec 2026). The thrower's phone records quantized ~30 Hz dice poses (`ThrowFrame` / `DiePose`) and streams them ephemerally; watchers replay the trajectory from their own seat via a jitter buffer while the engine result stays authoritative.
- [x] **Presence per player** (11 Dec 2026). Shows `offline` / `reconnecting` next to players on the scoreboard, round screen, lobby, kick list, and watch card. Host gets a one-tap "skip" button in the watch card when the current player is offline (no automatic timeout skip).
- [x] **Delta updates** (11 Dec 2026). Room broadcasts versioned incremental `delta` messages (`prevVersion`, `version`, `undos`, `actions`) after actions; clients match optimistic pending actions and automatically send `{ t: 'resync' }` to recover via full `snapshot` on version mismatch.
- [x] **Rejoin after a long pause** (11 Dec 2026). Fast expired-room check, unified terminal-error screen across cold reload and active lobby, `RoundScreen` `roundEnded` fallback across cold reload/resync, direct `Home` routing to `onlineGame`/`lobby`, stale confirm modal cleanup, and automated verification in `tests/e2e/m3-step2.mjs`.

Decided: disconnected players are only skipped by the host (no automatic timeout skip).

## Milestone M4: tracker mode (real dice) — dropped

Permanently dropped by Bjorn on 29 Dec 2026. Hexxen is strictly a digital-dice bar game; do not propose or build a real-dice tracker.

## Milestone M5: stats across evenings — Done (17 Dec 2026)

Goal: History becomes worth opening.

- [x] **Per saved player totals** across all saved games (17 Dec 2026): sips, times lowest, Witch appointments, 21s, coward rate, games played, average sips per game, with local/online/all filter and player alias linking.
- [x] **Records** (17 Dec 2026): most sips in one evening, longest game, most 21s (tappable plaques jumping to the matching evening).
- [x] **Per location** (17 Dec 2026): normalized location grouping (`Zonder locatie` / `No location` for empty) with live updates on edit.
- [x] **Export** (17 Dec 2026): export-only pure ASCII monospace WhatsApp text table (`<= 36` chars/line, zero emojis; no import, no charts).
- [x] **Cross-phone player matching** (17 Dec 2026): silent Cloudflare KV player ID + optional short recovery code (`HEX-XXXX`) with 4-tier resolution (`alias > profileId > clientId > normalized name`).

## Milestone M6: atmosphere and polish — Done (17 Dec 2026)

Goal: it looks and feels like a tavern.

- [x] **Room around the table & 2D tavern redesign** (17 Dec 2026): Carved Oak & Tarnished Brass aesthetic across all screens, optimized art-pack plaques/backdrop/table textures, `<TavernRoom />` + warm-lantern procedural IBL in `high` quality; `low` stays plain (no room, IBL, brackets, or shadows).
- [ ] More dice styles beyond Standard, Casino and Stone (deferred; kept strictly to Standard, Casino, and Stone for now).
- [x] **Beer glasses & crooked dice ("scheef")** (17 Dec 2026): a beer glass at each seat with identical Rapier colliders in `high` and `low` (simplified opaque glass in `low`), `glassClink` / `splash` + foam burst, Witch's seat candle/brass ring, and rule `T7` crooked-die single-die free rethrow preserving `holdUsed`.
- [x] **Custom coaster & tabletop decal templates** (17 Dec 2026): editable templates in `docs/templates/` for drop-in custom coasters and circular tabletop decals.

## Milestone M6.6: post-M6.5 bug fixes & build stamp — Done (21 Dec 2026)

Planned from Bjorn's on-device check (21 Dec 2026).

- [x] **Small-table realistic swipe throw** (21 Dec 2026, `DiceRig.tsx`): scale flight duration `T` with horizontal travel distance, widen `clampToTable`, relax `carry`, and scale `wildFrom` by table size so small tables (`50–60 cm`) throw low and forward instead of lobbing steeply upward.
- [x] **Soft edge-glow without rectangular border** (21 Dec 2026, `styles.css`): remove the `0px`-blur solid `inset` spread lines on `.edge-glow` and `.edge-glow.self` so round-end and drink glows feather smoothly.
- [x] **Rolled score contrast outline** (21 Dec 2026, `styles.css`): add dark stroke (`paint-order: stroke fill`) and tight drop shadow to `.result` / `.watch-result .result` so amber numbers stay legible over bright tabletop areas.
- [x] **Larger `21` badge** (21 Dec 2026, `styles.css`, `GameScreen.tsx`, `RoundScreen.tsx`): bump `.plaque-badge-21` from `72×72 px` to `132×132 px` (`108×108 px` inside `.turn-done-pop`) with matching `width`/`height` attributes.
- [x] **Reload confirmation sheet** (21 Dec 2026, `Settings.tsx`, `GameMenu.tsx`, `i18n/index.ts`): gate both `Reload app` buttons behind `<ConfirmSheet tone="primary" />`.
- [x] **Settings build version stamp** (21 Dec 2026, `vite.config.ts`, `vite-env.d.ts`, `Settings.tsx`): inject `__APP_VERSION__` (version, short commit SHA, UTC build timestamp) and show it at the bottom of Settings (and in the in-game Settings sub-view).

## Milestone M6.7: 3D table realism, outdoor round beer table & custom coasters/decals — Done (21 Dec 2026)

Planned from Bjorn's on-device check + live Photo Coaster idea (21 Dec 2026).

- [x] **Deeper carved-oak relief & 3D center mat** (21 Dec 2026, `TableMesh.tsx`): upgrade `oakReliefTexture()` (`bumpScale: 0.068`, distinct `roughnessMap`) and replace the flat center plane on rectangular oak tables with a `0.028`-thick 3D medallion mat whose top sits flush at `y = 0` over the recessed tabletop (zero collider step, preserving rule `T7` crooked-die physics).
- [x] **Flat outdoor round beer table** (21 Dec 2026, `TableMesh.tsx`): render round tables as thin flat weatherproof outdoor standing/bistro beer tables (`OUTDOOR_TOP_THICKNESS = 0.14`, rolled steel rim lip, tubular steel base) while rectangular tables remain carved oak.
- [x] **Round-table decal library** (21 Dec 2026, `artCatalog.ts`, `apps/web/public/art/table-decals/`, `SetupTable.tsx`, `RoomTable.tsx`): ship 4 starter circular decals (`hexxen-crest`, `pilsner-crown`, `sunburst-21`, `chalk-ring` + `none`), drop-in ready for custom `.webp` art, synced online via `TableSpec.decalId`.
- [x] **Custom player coaster library** (21 Dec 2026, `artCatalog.ts`, `apps/web/public/art/coasters/`, `ProfileDialog.tsx`, `GuestForm.tsx`, `BeerGlasses.tsx`): ship 4 starter coasters (`classic-brass`, `witch-brew`, `golden-21`, `tavern-hops`), drop-in ready for custom `.webp` art, rendered per seat and synced online via `coasterId`.
- [x] **Live Photo Coaster** (21 Dec 2026, `CoasterCropSheet.tsx`, `ProfileDialog.tsx`, `GuestForm.tsx`, `BeerGlasses.tsx`, `packages/room`): camera/gallery upload (`<input type="file" accept="image/*" />`) with pan/zoom/`90°` rotate crop sheet, `Circle` vs `Rounded square` toggle, `256×256` WebP export (`<= 28 KB`), local persistence, online sync (`coasterShape`, `coasterPhoto <= 38_000` chars), and matching 3D disc / rounded-square cardboard beer-mat mesh (visual only under the fixed glass collider).

## Milestone M6.8: paused single-phone games & opt-in 3D tutorial — Done (21 Dec 2026)

Planned from Bjorn's on-device check (21 Dec 2026).

- [x] **Multi-game paused list & 3 exit actions** (21 Dec 2026, `types.ts`, `store/game.ts`, `App.tsx`, `PausedGamesSheet.tsx`, `Home.tsx`, `GameMenu.tsx`, `GameScreen.tsx`): keep up to 5 paused single-phone games in IndexedDB (`pausedGames`, auto-migrating legacy `currentGame`, conditional write-back and `loaded` boot gate); local exit menu offers **Pause (continue later)**, **End & save to history**, and **Discard**; Home shows direct resume for 1 game or `<PausedGamesListSheet />` (`Continue (N)`) for 2–5.
- [x] **Opt-in interactive 3D tutorial** (21 Dec 2026, `tutorial/steps.ts`, `tutorial/TutorialScreen.tsx`, `app.ts`, `App.tsx`, `Home.tsx`, `Rules.tsx`): standalone `'tutorial'` screen (never auto-opens) launched from Home and Rules, running an isolated 2-player sandbox on the real `<Scene />` (with `3D off` support) through 8 scripted steps (`Hold 1 die`, `21`, `32`, `11 Witch`, `Witch double`, `31`, `Chicken out`, `Round end`) with zero writes to `pausedGames`, `History`, or KV stats.

## Milestone M6.9: 21 Dec playtest & feedback fixes — Done (23 Dec 2026)

Planned from Bjorn's 21 Dec live feedback inbox (single-phone check + 45-round online playtest in room `TSRN`).

**Batch 1 — Single-phone UI, setup, tutorial & first-throw `32` rule:**
- [x] **Tutorial auto-throw matching text** (#1, 23 Dec 2026): deterministic kinematic 3D throw animation matching each step's exact dice values so the user only taps Next.
- [x] **Tutorial button only in Rules** (#2, 23 Dec 2026): remove the separate Tutorial button from Home; keep it inside Rules.
- [x] **Local leave-game menu** (#3, 23 Dec 2026): replace the 3 unconfirmed options + Cancel button with **Save & Quit** and **End & Quit**, each behind its own confirmation warning sheet, using the standard header close button.
- [x] **Edit players in game setup** (#4, 23 Dec 2026): allow editing saved player profiles directly while selecting them for a game (`SetupPlayers` and `OnlineHome`).
- [x] **Table decal in 2D editor preview** (#5, 23 Dec 2026): display the selected round-table decal inside the shared `TableEditor` SVG preview.
- [x] **First-throw `32` + chicken out** (#14, 23 Dec 2026): treat leading `32`s as uncounted toward the 2-throw minimum so `[32, stop]`, `[32, 32, stop]`, and `[32, X, stop]` (`X !== 21`) trigger cowardice (`[41, 32, stop]` stays free).

**Batch 2 — 3D coasters & shadows, faceless dice & settings overlay flash:**
- [x] **Coaster grounding, shadows & natural placement** (#6, 23 Dec 2026): sit coasters flush on the recessed oak deck (`-0.028`) or center mat (`0`), separate cardboard edge material without black transparent halos, tighten shadow frustum, and place coasters/glasses further inward with deterministic natural randomness.
- [x] **Eliminate faceless dice** (#12, 23 Dec 2026): replace volatile `CanvasTexture` dice faces and stone texture with `Uint8Array`-backed `THREE.DataTexture`, add `polygonOffsetUnits: -4`, and enforce explicit transparent `renderOrder`.
- [x] **Settings overlay light-brown flash** (#13, 23 Dec 2026): remove `backdrop-filter` from `.sheet-dialog::backdrop`, drop `.menu-subview` fill-mode retention, pause WebGL `<Canvas>` while modal sheets cover the screen, suppress `<EdgeGlows>` & background `autoFocus`, and exclude buttons/labels from `.sheet-scroll` drag-to-dismiss.

**Batch 3 — Online leave, PWA build mismatch, invite popup, offline poke & heads-up push:**
- [x] **Fix empty page on leaving online setup/lobby** (#7, 23 Dec 2026): send `{ t: 'quit' }` and detach socket callbacks synchronously on leave, make programmatic backward `go()` synchronous in `store/app.ts`, and add a defensive empty-screen redirect guard.
- [x] **Eliminate stale PWA build mismatch** (#8, 23 Dec 2026): add `ROOM_PROTOCOL_VERSION` + `version.json` build stamp, `vite:preloadError` recovery, SW activation wait on reload, and pre-join/WS mismatch auto-refresh preserving `?room=CODE`.
- [x] **Large join-lobby popup on invite link** (#9, 23 Dec 2026): show a Carved-Oak `<InviteJoinSheet />` over Home with live room info, profile picker/quick create, and primary Join lobby button for `/?room=CODE` invites.
- [x] **Poke button for offline turn** (#10, 23 Dec 2026): add `{ t: 'poke' }` / `{ t: 'poked' }` with a 15s per-turn cooldown and Web Push nudge in `.watch-card` for all watching players when the active player is offline.
- [x] **Heads-up background Web Push** (#11, 23 Dec 2026): close existing same-tag notifications and call `showNotification` with `renotify: true`, `silent: false`, and `vibrate` pattern; shorten push TTL to 300s.

## Backlog (not planned yet)

- [x] **Persistent E2E test harness in `tests/e2e/`** (17 Dec 2026): Playwright + `wrangler dev` suite (`single-phone.mjs`, `rigged-popups.mjs`, `multi-phone.mjs`, `m3-step2.mjs`, `history-stats.mjs`, `m6-table.mjs`, `run.mjs`, `README.md`), run via `npm run test:e2e`.
- **Profile event badges** (21 Dec 2026, idea — do not implement yet): special badges on player profiles for memorable events (e.g., ending a round on 11).
- **Milestone ideas parked from 60-round playtest (19 Dec 2026):**
  - 100 sips in one game: brass badge next to player name + milestone toast
  - Round 50 table progression: candlelit shift + brass `50` inlay ring
  - Round 100 table progression: golden `100` crest + drifting embers + History badge
- **Next-session tavern prop & easter-egg ideas** (for Bjorn to pick and drop next session):
  - Tap-on-beer-glass `"Proost!"` clink & wobble interaction
  - Wooden bar coaster variants (custom pub crests and weathered oak coasters)
  - Flickering wall lantern / candle ambience toggle
  - Chalk bar tally board mounted on the tavern wall
  - Leather dice cup shake animation before throwing
- The 3D bundle was trimmed by ~2.0 MB (`vendor-three` `3,193.91 kB` -> `956.61 kB`) on 29 Dec 2026 by removing the duplicate Rapier WASM import; the single remaining `vendor-rapier` chunk is `2,236.40 kB` (`842.22 kB` gzip). A non-inlined `.wasm` build would still load faster on slow bar networks.
- Sounds were never heard by an assistant (headless tests have no audio). Ask Bjorn for feedback per sound: witch, 31, drink tune, coward, clumsy, water, 21, 32.
- The off-table (clumsy) popup was seen once in a real physics test but has no forced test.
- Vibration on Android needs system haptics on; already explained in Settings.

## Review hardening waves (decided 23 Dec 2026)

- **Wave 1 + "What's new"** — Done (23 Dec 2026, see Done).
- **Wave 2** — Done (23 Dec 2026, see Done). `P2-01` (`T7` wording in `content/rules.ts`) shipped 28 Dec 2026.
- **Wave 3A** — Done (23 Dec 2026, see Done).
- **Wave 3B** — Done (23 Dec 2026, see Done). `P4-12` (split `styles.css`) skipped. `P1-05` (rate limits, 4 KB body cap, 8-char `HEX-XXXX-XXXX` recovery codes) shipped 29 Dec 2026.
- **Wave 4** — Done (23 Dec 2026, see Done). Full `@playwright/test` rewrite & renames (`P5-04`/`P5-07`) skipped.

## V1.0 → V2 Milestones (from 29 Dec 2026 Research Pass — `docs/v2-research.md`)

On 29 Dec 2026, Bjorn approved building **V1.0**, **V1.2**, **V1.3** (staying on `hexxen.bjornhettema.workers.dev` while testing with friends), and **M7** (Capacitor 8). **V1.1** stays parked (not approved yet). Since 1 Jan 2027 the remaining work is ordered in the waves below: V1.2 is Wave C, V1.3 is Wave D, M7 is Wave E. Earlier V1 stages (`Stage 1` polish & `Stage 2` Round 50/100 milestones, plus `P1-05`) are shipped (see Done); `M4` Real-Dice Tracker is permanently dropped.

### QA Audit Fix & Polish Wave (`docs/qa-fix-plan.md`) *(Done 30 Dec 2026)*
- [x] **Batch 1 — Core Engine, Room & Worker (`S2-1`, `S3-1`, `S3-2`, `S3-3`)** (30 Dec 2026, `43ee77b`): reset `B5` `iron-witch` streak on `leave` (rule-first), `Object.hasOwn` guard on `RoomCore` `tokens`/`seats`, delete cleared `badges` in `applyProfile`, UTF-8 byte length check for `64 KB` WS cap.
- [x] **Batch 2 — IDB, i18n & PWA (`S1-1`, `S1-2`, `S2-2`, `S2-3`, `S3-9`)** (30 Dec 2026, `58203c0`): validate `profiles`/`tables`/`pausedGames`/`history` in IndexedDB loaders (makes `storage-pwa.mjs` 100% green), safe `i18n` language fallback, fix `VitePWA` `globIgnores` icon duplication (`33` precache entries).
- [x] **Batch 3 — 3D Table, Glasses, Swipe & Battery (`S2-4`, `S2-5`, `S2-6`, `S3-5`, `S3-6`, `C2-1A`)** (30 Dec 2026, `efcdb8b`): prevent 50 cm 12-glass overlaps, guard `setPointerCapture` + `activePointerId`, instance `BeerGlasses` (overlaps V1.2 draw-call trim), stop `DieGlow` idle `invalidate()`, dispose `+3` quality-switch textures, slightly lift high-quality tabletop rim fill.
- [x] **Batch 4 — Dark-Bar UI, Landscape & UX (`S1-3`, `S2-7`, `S2-8`, `S2-9`, `S3-4`, `S3-7`, `S3-8`, `C1-1A`, `C1-2A`, `C2-1B`, `C3-1`)** (30 Dec 2026, `ff0f3d9`): scrollable 12p landscape scoreboard, landscape `BigMoment` CTA fit, `type="text"` on Home/Invite inputs, unbury `.toasts` behind `showModal()`, `'settled'` phase on mid-turn `claimSeatId`, `>= 48px` `.resize-handle` & `maxLength=16`, `500ms` queued `BigMoment` follow-up delay, streamlined 0-profile `InviteJoinSheet`, brass border on fallback `Gooi`, NL `"Graphics"` -> `"3D-weergave"`.

### V1.0 — Reliability & Sensory Fixes *(Done 29 Dec 2026)*
- [x] **Bar Wi-Fi flap & mid-throw outbox** (29 Dec 2026): added client `actionId` deduplication in `packages/room` (`recentActionIds` capped at 64, stripped from snapshots), outbox replay of unsent `pending` actions after `welcome` in `online.ts`, and full-jitter reconnect backoff (`reconnectDelayMs`).
- [x] **Global `'watch'`-mode AudioContext unlock & haptic guard** (29 Dec 2026): added passive capturing `pointerdown` unlock + `visibilitychange` `resumeAudio()` in `App.tsx`/`sound.ts` (fixes silent `'watch'` mode); restricted iOS `<input switch>` haptic fallback to a single synchronous `userActivation`-guarded pulse.
- [x] **Zero-PII production observability** (29 Dec 2026): enabled `"observability": { "enabled": true }` in `wrangler.jsonc` (`0.5 GB/day` free, 7-day retention) with structured JSON `logEvent` logs in `apps/worker/src/index.ts` (zero names, IPs, or secrets).

## Waves (current plan, 1 Jan 2027)

Source: the verified pre-launch audit of 1 Jan 2027 (baseline `002476a`) plus the 30 Dec 2026 feedback. Waves A and B are built and waiting for review. Waves C, D and E are planned, not built yet.

### Wave A — Security Blockers, Host Resilience & Room Hardening *(built 1 Jan 2027, in review)*
- [x] **`S-2` host token theft:** `POST /api/rooms` mints and returns the host token, `hello` always enforces a stored token, an unauthenticated `hello` or `syncHostRoster` for the host id fails with `AUTH_FAILED`, and a `hello` that reuses another player's public id is refused. `ROOM_PROTOCOL_VERSION = 4`.
- [x] **`S-1` seat claiming:** per-room 8-character `inviteKey` in QR and share links (`/?room=CODE&k=KEY`), public lookups without names, seats or location, host notice with **Undo** (`unclaimSeat`). Members who joined with only the code do not receive the key.
- [x] **`S-4` / `S-5` rate limits:** room lookup burst 20 (`0.5/s`), admin burst 5 (`1/12s`, only failed keys cost a token), PBKDF2 verifier is the only accepted admin check when configured.
- [x] **`S-6` coaster photos:** snapshots carry a `coasterTag`; photos travel in `{ t: 'coasters' }` once after `welcome` and after that only when changed.
- [x] **`G-1` host takeover:** `hostOfflineSince` persisted in the room, `claimHost` after 30 seconds, banner with **Take over as host**.
- [x] **Follow-ups picked by Bjorn:** rejoin after quitting mid-game, large coaster photos uploaded one by one, silent phones noticed without a closed connection, rate limit on the room socket address.
- [x] **`G-2` action limit:** host banner from 3800 actions with a one-tap save and fresh room.

### Wave B — 3D Craft, Anti-"Vibecoding" HUD & 30 Dec Feedback *(built 1 Jan 2027, in review)*
- [x] **`V-4` hollow beer glasses:** open tumbler with compound collider and liquid sensor; dice splash, sink and settle inside amber beer under a cream foam collar.
- [x] **`V-1`, `V-2` / `U-1`, `V-3`, `V-6` table and HUD:** oak and brass plaques, framed dice wells, higher and smaller aiming dice, hint pill, calmer table print, lower nameplates.
- [x] **`V-5` Play Lobby dock:** opaque oak dock with scroll clearance and a one-sentence table hint.
- [x] **Tutorial 3D table:** scene preload, wake after physics mounts, auto-throw waits for physics, compact coach card, new `DEMO` QR target.
- [x] **History and Settings copy:** scorecard share is the main action at the top of the game detail; vibration button says what it tests.
- [x] **Badge `B9` `daredevil`** (*Daredevil / Waaghals*): throwing again after a `21`; 9 badges in total.

### Wave C — V1.2 *(planned, not built yet)*
- [ ] **Streaming Rapier `.wasm`:** alias `@dimforge/rapier3d-compat` to a thin `@dimforge/rapier3d` + `vite-plugin-wasm` shim (no-op `init()`) for streaming compile and a faster 3D cold start.
- [ ] **Remaining draw-call and light trim (`~135 → ~65–75`):** instance 16 rect brackets (`TableMesh.tsx`) and tavern beams, sconces, stools and barrels (`TavernRoom.tsx`); cap active `pointLight`s at 3.
- [ ] **DO append-only SQLite `actions` table:** stop rewriting the full `'room'` JSON on every turn.
- [ ] **`npm run inspect:canvas`:** opt-in automated 3D visual QA with `threejs-qa-release` at `361×720`.
- [ ] **Hotspot splits (zero behavior change):** `styles.css`, `GameScreen.tsx`, `online.ts`, `i18n/index.ts`, `core.ts`, `DiceRig.tsx`, `History.tsx`, `worker/index.ts`, `PlayChoice.tsx`.

### Wave D — V1.3 *(planned, not built yet; staying on `hexxen.bjornhettema.workers.dev`)*
- [ ] **`.hexxen.json` backup / restore** (9 user-data `idb-keyval` keys).
- [ ] **Dynamic WhatsApp OG previews** via `HTMLRewriter` on `/join/:code` & `/recap/:id` (`run_worker_first` + Workbox `navigateFallbackDenylist`).
- [ ] **NL/EN `/privacy` & indexable `/rules`** routes.
- [ ] **iOS Safari install sheet:** two-step Add to Home Screen guide.
- Deferred: a permanent custom domain and Cloudflare Workers Paid, until KV writes approach 1,000 per day.

### Wave E — M7 *(planned, not built yet)*
- [ ] **Capacitor 8 Android (API 36):** wrap `apps/web/dist` with a thin `native.ts` facade (`@capacitor/haptics`, `@capacitor/share`, `@capacitor/push-notifications`, `@capacitor/app`) and serve `/.well-known/assetlinks.json`.
- [ ] **IARC alcohol rating:** honest 16+/18+ answers, settled before the first submission.
- [ ] **Play Store kit and Closed Test:** store assets, 12 testers, 14 days.
- iOS stays a Safari PWA. Full playbook in `docs/v2-research.md` Track 5.

### Parked — V1.1 Bar-Night Replayability & Tactile Juice *(do not build until Bjorn approves)*
- [ ] **End-of-Night Tavern Superlative Awards** (pure over `HistoryEntry.actions`, shown in `History` Detail & stamped onto the `1080×1350` PNG recap card).
- [ ] **Saved "Table Crew" presets** (`{ id, name, profileIds, tableId, defaultLocation }`) for 1-tap group launch.
- [ ] **10-second bar-guest Quick-Join** fast path inside `InviteJoinSheet` (name only + auto color/default coaster).
- [ ] **Badge Series 2 (4 approved candidates):** `marathon-50`, `clean-sheet`, `chicken-coop`, `full-house` (`witch-hunter` and `phoenix` skipped by Bjorn on 29 Dec 2026).
- [ ] **Tavern juice:** tap-on-beer-glass `"Proost!"` clink & wobble, rising-pitch `32` streak chimes, dice-cup rattle cue, optional candle flicker (`high`, reduced-motion safe).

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
- Player matching across games uses an automatic silent Cloudflare KV player ID + optional short recovery code to link a new phone, with local alias and normalized-name fallback.
- History sharing is image-only (`1080×1350` Carved-Oak PNG scorecard via `Share scorecard` / `Deel scorekaart`); text ASCII share buttons were removed everywhere on 29 Dec 2026.
- Crooked die ("scheef", rule `T7`): 0 sips, silent minor toast (no toast sound), immediate return of only the crooked die(s) to the hand while flat dice stay fixed (does not consume Hold).
- Die landing inside a beer glass ("Plons!"): counts as off-table / clumsy (`invalidThrow`, +1 sip and rethrow) with splash sound, 8-droplet foam burst, and minor toast. The splash fires when the die enters the beer; the die then sinks and rests on the glass base before it returns to the hand.
- Beer glasses are hollow in both qualities with identical Rapier colliders, so crooked-die physics stay consistent (`V-4`, 1 Jan 2027, replaces the solid and opaque versions). `low` uses 12 instead of 24 segments; the tavern room, IBL, brackets, and shadows remain `high`-only. Tumbler size: `GLASS_HEIGHT = 1.00`, `GLASS_TOP_RADIUS = 0.40`, `GLASS_BASE_RADIUS = 0.30`.
- Custom coaster and circular tabletop decal templates live in `docs/templates/` for drop-in custom artwork.
- Witch doubles still count toward the 3 throws (rule `T1`/`D5`); `ThrowRing` shows `0/3` before throw 1 so `1/3` clearly marks throw 1.
- `Keep` is disabled while a die is selected for reroll (`rerollCount === 1`, or any die selected in `reroll` mode).
- Play Location is kept separate from Table name (pre-game input in local setup and online lobby with recent-location chips and optional saved-table pre-fill) and synced to every phone's History in multi-phone mode.
- Multi-phone rooms expire and delete immediately after 24 hours of inactivity.
- English phrasing for `"Coward"` is `"Chicken out"` / `"Chickened out!"` / `"Chicken %"` (`Chk` in History stats); Dutch keeps `"Laf"`.
- In-app Feedback stores submissions in Cloudflare KV (no GitHub token required) with an in-app Feedback inbox and Markdown export.
- Away-from-app turn and drink alerts use opt-in Web Push with auto-bootstrapped VAPID keys in Cloudflare KV.
- In-game menu and dialogs use bottom sheets anchored in thumb reach (swipe/tap outside/Esc to close), and all confirmations use `<ConfirmSheet />` instead of `window.confirm()`.
- Android/browser Back dismisses the topmost open sheet first; during an active game (`game` / `onlineGame`) without an open sheet, Back stays on the game screen so players cannot accidentally exit.
- Single-phone games keep up to 5 paused games in IndexedDB; leaving a local game offers only **Continue later** and **End game** (NL **Later verder** and **Spel beëindigen**), each behind its own confirmation sheet, with the standard header close button (no Cancel button).
- Round tables are styled as flat outdoor standing/bistro beer tables with selectable circular decals; rectangular tables remain carved oak.
- Coaster & round-table decal libraries ship with 4 starter assets each (ready for drop-in `.webp` art), plus live Photo Coaster (`Circle` or `Rounded square` crop, `256×256` WebP `<= 28 KB`) synced across multi-phone rooms.
- The interactive tutorial is strictly opt-in (launched only from Rules, never from Home or on first visit), runs 10 steps (Step 1 select/create player, Step 2 offline `DEMO` QR lobby & `TableEditor` preview, Steps 3–10 auto-thrown scripted dice matching each step's text), awards **`B8` `apprentice`** (*Apprentice / Leerling*) to the selected/created profile on completion, and never writes to paused games or History.
- Always-Ready 24h QR Table Lobby (`FB-29-1`, 29 Dec 2026): opening **Play** auto-provisions a fresh 24h room immediately with a compact horizontal QR bar (mini QR tap-to-enlarge `RoomInviteSheet`, 4-letter code, Share button), preserves any older unfinished room as a draft until a 2nd phone joins or Start is tapped, exits silently on Back when solo (restoring any older `Rejoin` pointer), and falls back silently to local play offline.
- Settings (`FB-29-2`, 29 Dec 2026): 4 compact bar-priority sections (`Sound, vibration & screen`, `Gameplay & scoreboard`, `Player code & notifications`, `Language & app`) with collapsed `"Test sound & vibration"` and `"Link from another phone"` disclosures; in-game `Menu -> Settings` shows only sections 1 & 2 plus `BuildVersionLine`.
- Recovery codes (`P1-05`, 29 Dec 2026): new players receive 8-char `HEX-XXXX-XXXX` codes; existing `HEX-XXXX` players auto-upgrade on next claim/badge sync while `code:HEX-XXXX` stays permanently in KV as a backup alias.
- `M4` Real-Dice Tracker is permanently dropped (29 Dec 2026): Hexxen is strictly a digital-dice bar game.
- **Dice trust (`S-3`, 1 Jan 2027):** dice stay real client-side 3D physics on the thrower's phone. The server only checks that each die is 1 to 6. This is social trust between friends at one table, on purpose; a modified phone could report any score. Do not move dice generation server-side.
- **Host disconnect (`G-1`, 1 Jan 2027):** when the host shows no sign of life for 30 seconds (90 when the app is hidden), any connected, active, non-guest player can tap **Take over as host**. Friends on the old host's phone move to the new host's phone. The old host comes back as a normal player.
- **Local seat claiming (`S-1`, 1 Jan 2027):** scanning the QR or opening the share link keeps one-tap claiming of a friend's seat on the host's phone. Seat names and the host name need the room's invite key. The host sees a notice with **Undo**, which disconnects the claimant without a ban and gives the seat back to the host's phone. Typing only the 4-letter code joins as a new player.
- **Throw ring (`U-2`, 1 Jan 2027):** `0/3` stays visible before throw 1.
- **Hollow beer glasses (`V-4`, 1 Jan 2027):** dice must really splash and sink in glowing amber beer with warm cream foam; no solid lid, never milk-white.
- **Badge `B9` (1 Jan 2027):** `daredevil` (*Daredevil / Waaghals*) for throwing again after a `21`. There are 9 badges.
- **Tutorial `DEMO` QR (1 Jan 2027):** links to `https://www.youtube.com/watch?v=dQw4w9WgXcQ`.
- **Releases (1 Jan 2027):** Waves C, D and E and parked V1.1 are not built until Bjorn starts them.
