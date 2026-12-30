# Hexxen QA, Critique & Red-Team Audit Report

Date: 2026-12-30 | Baseline Commit: `de81c97` | Mode: `A (Audit Only — Zero Production Code Changes)`
Roster: `Full 6+1 (engine-fuzzer, net-breaker, physics-3d-profiler, bar-ux-critic, pwa-storage-auditor, lead-verifier + monitor)` | Verifier Sign-Off: `PASS`

## Executive Summary (Phone Read)

- **Core game is rock-solid:** **0 `S0` blockers** across 5,000 fuzzed engine games, 10 `RoomCore` fuzz suites, Wi-Fi flap / undo / QR-promote chaos, 3D swipe torture, and 13/13 Playwright E2E suites.
- **Zero-PII observability passed:** All 11 `logEvent` calls and 3 `console` calls in `apps/worker` leak zero player names, IPs, recovery codes, tokens, push keys, or secrets.
- **Biggest real bugs found (`3 S1`, `9 S2`, `9 S3`):**
  1. Corrupt IndexedDB payloads (`profiles` non-array or `null` in `pausedGames` with legacy `currentGame`) can white-screen or infinite-spinner the app.
  2. In landscape (`720×361`), the expanded 12-player scoreboard overlaps bottom throw/keep buttons, and `BigMoment` clips its CTA below the fold.
  3. Prototype-key `clientId` / `playerId` lookups (`constructor`, `toString`) in `RoomCore` return `Object.prototype` functions instead of generating tokens or seats.
  4. 12 beer glasses on 50 cm tables physically overlap (`minPairDist=0.683 < 0.86`), and uninstanced glasses push 12p `high` quality to `145–211` draw calls/frame.
  5. Missing `type="text"` on Home join-code and QR guest name inputs causes flat browser-grey styling, and `showModal()` buries simultaneous badge toasts behind `BigMoment`.
- **Battery saver verified:** `frameloop="demand"` drops to **`0.00 FPS` (0 frames in 5.0s)** at rest and wakes cleanly after sheet close, camera toggle, and quality switches (except `DieGlow` keeps invalidating while a die is selected).

## 6-Pillar Scorecard

| Pillar | Score (1–10) | Verified Evidence | Top Risk |
| :--- | ---: | :--- | :--- |
| **Rules Integrity** | 9/10 | 5,000 seeded games + 10 edge chains (`387ms`), `apply === replay`, sip conservation, `B1..B8` idempotency. | `B5` (`iron-witch`) awards across absent `leave` rounds (`S3-1`). |
| **Multiplayer Resilience** | 8/10 | `net-chaos.mjs` PASS (`22.2s`): 4 KB/64 KB caps, rate limits, offline outbox replay, undo+throw & promote races. | Prototype-key `tokens[clientId]` / `seats[id]` lookup (`S2-1`). |
| **3D Feel & Battery/Perf** | 8/10 | `physics-3d.mjs` PASS (`129.6s`): `0.00 FPS` 5s idle, degenerate swipes, `T7` & `Plons!` recovery. | 12 glasses overlap on 50 cm tables (`S2-4`) & `145–211` draw calls (`S2-6`). |
| **Dark-Bar One-Handed UX** | 7/10 | `0` overflow & `>= 48px` targets in portrait (`361×720`, `320×568`); clean stacked Sheet/Back races. | Landscape 12p scoreboard overlap (`S1-3`) & buried toasts (`S2-9`). |
| **NL / EN Polish** | 9/10 | Zero clipped Dutch labels on core portrait screens; `npm run lint` parity clean. | Minor `"Graphics"` loanword in NL Settings (`C3`). |
| **Offline / PWA Trust** | 7/10 | Cold airplane-mode boot, `HEX-XXXX` auto-upgrade, `reload.ts` loop guard, `1080×1350` PNG recap, 0 PII leaks. | Corrupt-IDB `profiles`/`pausedGames` white-screen/spinner (`S1-1`, `S1-2`). |

## Confirmed Objective Defects (`S0`–`S3` — All Verified by `@lead-verifier`)

| ID | Sev | Area | Location | Summary | Repro | Verifier |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `S1-1` | `S1` | `pwa` | `apps/web/src/store/data.ts:83-85` | Non-array `profiles`/`tables` in IDB crashes app to permanent white screen (`i.find is not a function`). | `tests/chaos/storage-pwa.mjs` (`corrupt-profiles-non-array`) | YES |
| `S1-2` | `S1` | `pwa` | `apps/web/src/store/game.ts:92-96` | `null` in `pausedGames` alongside legacy `currentGame` crashes `upsertPaused` before `try/catch`, locking on `<ScreenFallback />`. | `tests/chaos/storage-pwa.mjs` (`corrupt-paused-null-with-legacy`) | YES |
| `S1-3` | `S1` | `ui` | `apps/web/src/styles.css:862-871` | Expanded 12-player `.scoreboard` lacks `max-height`/`overflow-y`, overflowing `720×361` landscape (`403px > 361px`) and covering `.hud-bottom`. | 12p game -> expand `.sb-fold` -> resize `720×361` | YES |
| `S2-1` | `S2` | `room` | `packages/room/src/core.ts:488,639,661,678,734,750` | Unchecked `tokens[clientId]`/`seats[id]` resolves `Object.prototype` functions (`clientId: 'constructor'`), locking out reconnects. | `packages/room/test/fuzz.test.ts` / `RoomCore.handle` with `clientId: 'constructor'` | YES |
| `S2-2` | `S2` | `pwa` | `apps/web/src/store/history.ts:110-116` | `null` elements inside IDB `history` throw `Cannot read properties of null (reading 'id')`, leaving `useHistory.loaded === false`. | `tests/chaos/storage-pwa.mjs` (`corrupt-history-null-and-partial-elements`) | YES |
| `S2-3` | `S2` | `pwa` | `apps/web/src/i18n/index.ts:1062` | Unchecked `dicts[lang][key]` throws `TypeError` if `settings.lang` in IDB is corrupted outside `'nl' \| 'en'`. | Code inspection (probe passed under default load order) | YES |
| `S2-4` | `S2` | `3d` | `apps/web/src/lib/table.ts:241-333` | `glassLayout` on 50 cm 12-player tables produces physical glass overlaps (`round-50-12g`: 1 overlap, `minPairDist=0.855 < 0.86`; `rect-50-12g`: 2 overlaps, `minPairDist=0.683 < 0.86`; `minCenterClearRadius=0.49`). | `tests/chaos/physics-3d.mjs` | YES |
| `S2-5` | `S2` | `3d` | `apps/web/src/game/useSwipe.ts:25` | Unguarded `setPointerCapture(e.pointerId)` + missing `activePointerId` tracking (preempted pointer throws `NotFoundError`; second touch overwrites `start`/`samples`). | Code inspection & multi-touch run in `physics-3d.mjs` | YES |
| `S2-6` | `S2` | `3d` | `apps/web/src/three/BeerGlasses.tsx:374-434` | Uninstanced 4-mesh glasses with `castShadow` push 12p `high` quality to `145–211` draw calls/frame (exceeding `<100` mobile budget). | `tests/chaos/physics-3d.mjs` | YES |
| `S2-7` | `S2` | `ui` | `apps/web/src/styles.css:1130-1161,1373-1376` | `dialog.big-moment` clips primary CTA below fold in `720×361` landscape (`top: 362px`, `bottom: 426px`). | Trigger `11` Witch `BigMoment` -> resize `720×361` | YES |
| `S2-8` | `S2` | `ui` | `apps/web/src/styles.css:500`, `Home.tsx:85`, `InviteJoinSheet.tsx:254` | Missing `type="text"` causes flat browser-grey `#3b3b3b` inputs instead of Carved-Oak `--surface-well`. | Open Home or `/?room=CODE` (0 profiles) at `361×720` | YES |
| `S2-9` | `S2` | `ui` | `apps/web/src/game/Notifications.tsx:82-130`, `styles.css:1073-1161` | Top-layer `dialog.big-moment` (`showModal()`) buries simultaneous `.toasts` (`z-index: 5`, incl. badge unlocks). | Emit badge toast + `roundEnded`/`witch` `BigMoment` in same batch | YES |
| `S3-1` | `S3` | `engine` | `packages/engine/src/badges.ts:111-113,127-129` | `B5` (`iron-witch`) clears on `playerQuit` but not `leave` (`absent`), awarding `iron-witch` across absent rounds (matches literal `docs/rules-engine.md:70`). | `packages/engine/test/fuzz.test.ts` | YES |
| `S3-2` | `S3` | `worker` | `apps/worker/src/index.ts:483` | `message.length > MAX_WS_MESSAGE_BYTES` measures UTF-16 code units instead of UTF-8 bytes (~196 KB multi-byte frames bypass 64 KB cap). | Send 65,536-char `'€'` JSON over `/api/rooms/:code/ws` | YES |
| `S3-3` | `S3` | `room` | `packages/room/src/core.ts:642-648` | `applyProfile` omits `delete target.badges` when cleared, leaving stale `badges` on reconnect (`['unlucky-11']` kept after `badges: []`). | `hello` with `['unlucky-11']` -> reconnect with `badges: []` | YES |
| `S3-4` | `S3` | `ui` | `apps/web/src/game/GameScreen.tsx:59-70` | `initialPhase` returns `'hand'` on mid-turn `claimSeatId` after throw 1, skipping hold/keep UI for throw 1. | Claim active seat mid-turn after throw 1 | YES |
| `S3-5` | `S3` | `3d` | `apps/web/src/three/DieGlow.tsx:47-54` | Selected die in `settled` continuously calls `state.invalidate()` every frame, defeating `frameloop="demand"` idle savings while selected. | Select a settled die in `physics-3d.mjs` | YES |
| `S3-6` | `S3` | `3d` | `apps/web/src/three/Scene.tsx`, `TableMesh.tsx` | `+3` active WebGL textures retained across `high -> low -> off -> high` remount cycle (`0` buffer leak). | Quality cycle probe in `physics-3d.mjs` | YES |
| `S3-7` | `S3` | `ui` | `apps/web/src/components/TableEditor.tsx:247-259` | SVG `.resize-handle` shrinks to `42.3×42.3px` (`< 48px`) in `720×361` landscape. | Open `Play` at `720×361` | YES |
| `S3-8` | `S3` | `ui` | `ProfileDialog.tsx:66` vs `InviteJoinSheet.tsx:257` | Inconsistent player name `maxLength` (`16` vs `24`). | Inspect both dialogs | YES |
| `S3-9` | `S3` | `pwa` | `apps/web/vite.config.ts:59-67` / `dist/sw.js` | `VitePWA` re-adds `manifest.icons` after `globIgnores`, bypassing `icon-512.png`/`icon-maskable-512.png` ignores (1× each) and duplicating `icon-192.png` (2×) in `sw.js`. | Inspect generated `apps/web/dist/sw.js` | YES |

## Product, UX & Fun Critiques (`C1`–`C3` — Needs Bjorn's Call)

| ID | Tier | Screen / Flow | Observation | Options |
| :--- | :--- | :--- | :--- | :--- |
| `C1-1` | `C1` | Event-Storm Lockout (`Notifications.tsx:185`) | Each `BigMoment` enforces ~`1.6–1.8s` before the button appears; a 3-popup storm (`Witch double` + `Lowest` + `Water`) locks players out for `~5.4s` + 3 taps. | (A) Keep `1600ms` on the 1st popup, drop queued follow-ups to `500ms`; (B) Show `Water` as a banner inside `RoundScreen`. |
| `C1-2` | `C1` | QR Guest Join (`InviteJoinSheet.tsx:251-274`) | Join lands in `2.4s`, but `Naam` is not auto-focused, `+ Nieuwe speler` is redundant when `profiles.length === 0`, and `"Spelers (0)"` looks empty. | (A) Auto-focus `Naam`, hide redundant button when 0 profiles, collapse 12 swatches into one auto-picked pill; (B) Auto-focus `Naam` and show `"Wachten op spelers…"` when `n === 0`. |
| `C2-1` | `C2` | Rest-State 3D Table (`high` quality) | Mid-table oak surface is quite dark under bar glare, and the fallback `Gooi` button blends into the floor. | (A) Slightly lift ambient/lantern fill on the tabletop rim; (B) Add a subtle brass border accent to the fallback `Gooi` button. |
| `C3-1` | `C3` | NL Settings Label | Dutch Settings labels the 3D quality selector `"Graphics"`. | (A) Change NL label to `"Beeld"` / `"3D-weergave"`; (B) Keep `"Graphics"`. |

## Performance & Canvas Metrics (`361×720`)

- **Software WebGL caveat:** Headless Chromium ran on SwiftShader (`ANGLE / Vulkan 1.3.0 / SwiftShader`), capping active FPS at `~2–8 FPS` and stretching `CameraRig`'s lerp convergence to `~5–13s` (vs `~0.9s` at `60 FPS` on mobile GPU). Draw-call, triangle, texture/buffer, and `0-FPS` idle counts are exact.
- **2p High Round (120 cm):** `77` draw calls/frame, `9,548` triangles, `20` textures, `123` buffers.
- **2p Low Round (120 cm):** `27` draw calls/frame (`-65%`), `2,034` triangles (`-79%`).
- **12p High Tables (12 glasses):** `round-50-12g`: `212` calls / `14,956` tris; `round-220-12g`: `147` calls / `12,432` tris; `rect-50-12g`: `209` calls / `10,944` tris; `rect-220-12g`: `148` calls / `10,144` tris.
- **Idle battery check:** `frameloop="demand"` renders **`0` WebGL frames in `5.0s` (`0.00 FPS`)** when settled and deselected, pauses while menu sheet is open, and wakes cleanly after sheet close, camera toggle, and quality cycle (`high -> low -> off -> high`).

## Test Suites Added & Verification Results

Combined commit integrated onto `main` as `9fcfc58` (from `lead-verifier` `327841e`):
- `packages/engine/test/fuzz.test.ts` (858 lines — 5,000 seeded games + 10 edge chains in `387ms`)
- `packages/room/test/fuzz.test.ts` (589 lines — 10 fuzz tests in `117ms`)
- `tests/chaos/net-chaos.mjs` (550 lines — HTTP/WS caps, rate limits, offline outbox, undo+throw, promote+claimSeatId)
- `tests/chaos/physics-3d.mjs` (1,004 lines — degenerate swipes, 12-glass layouts, `T7`/`Plons!`, `0 FPS` idle & wake checks)
- `tests/chaos/storage-pwa.mjs` (721 lines — corrupt IDB, `HEX-XXXX` upgrade, airplane-mode boot, `reload.ts`, `1080×1350` PNG recap, PII audit)

Full gate run by `@lead-verifier` on `http://127.0.0.1:8795`:
- `npm run lint` — **PASS** (`[lint] All convention checks passed.`)
- `npm run typecheck` — **PASS** (all 4 workspaces)
- `npm test` — **PASS** (**329/329**: `143` engine, `62` room, `107` web, `17` worker)
- `npm run build` — **PASS** (`39` precache entries, `4303.15 KiB`)
- `npx wrangler deploy --dry-run` — **PASS**
- `SKIP_BUILD=1 BASE_URL=http://127.0.0.1:8795 npm run test:chaos` — **2/3 PASS, 1/3 expected Mode A FAIL** (`net-chaos.mjs` PASS `22.2s`, `physics-3d.mjs` PASS `129.6s`, `storage-pwa.mjs` FAIL `36.9s` reproducing `S1-1`, `S1-2`, and `S2-2`)
- `BASE_URL=http://127.0.0.1:8795 npm run test:e2e` — **PASS** (**13/13** Playwright suites)

## Rejected / Clarified Claims

- **0 claims rejected.**
- Minor precision clarifications from `@lead-verifier`:
  1. `S3-9` (`dist/sw.js`): `icon-512.png` (1×) and `icon-maskable-512.png` (1×) bypass `globIgnores`, and `icon-192.png` is duplicated (2×) — not 4 duplicated URLs.
  2. `S2-3` (`apps/web/src/i18n/index.ts:1062`): confirmed via source inspection (`dicts[lang][key]`), though the `storage-pwa.mjs` probe passed under default load order.
