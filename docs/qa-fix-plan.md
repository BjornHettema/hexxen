# Hexxen QA Fix & Polish Plan (Locked 30 Dec 2026)

Status: **Built and verified — all 4 batches (25 items) shipped on 30 Dec 2026** (`43ee77b`, `58203c0`, `efcdb8b`, `ff0f3d9`).
Source audit: [`docs/qa-audit-report.md`](qa-audit-report.md) (Mode A swarm run, 30 Dec 2026).

All 25 items below were explicitly reviewed and approved by Bjorn via the questioning menu on 30 Dec 2026, implemented across 4 batches, and verified (`npm run lint`, `npm run typecheck`, 354/354 Vitest, `npm run build` 33 precache entries / 4,314.70 KiB, `wrangler deploy --dry-run` 102.43 KiB / 24.36 KiB gzip, 3/3 chaos, 13/13 E2E).

---

## Batch 1 — Core Engine, Room & Worker Hardening (`S2-1`, `S3-1`, `S3-2`, `S3-3`)

1. **`S3-1` (`B5` `iron-witch` streak reset on `leave`) — Rule-First Workflow:**
   - Update `docs/rules-engine.md` (`B5` / `H2`): clarify that `leave` (`playerStatusChanged: absent`) resets the `iron-witch` consecutive-round streak just like `playerQuit`.
   - Add/update rule-coded Vitest in `packages/engine/test/badges.test.ts` and `packages/engine/test/fuzz.test.ts`.
   - Update `packages/engine/src/badges.ts` (`lines 111–113, 127–129`) to clear/reset the active Witch streak on `playerStatusChanged` (`status === 'absent'`).
2. **`S2-1` (`RoomCore` prototype-key safety):**
   - Guard all `tokens[clientId]` and `seats[id]` lookups in `packages/room/src/core.ts` (`lines 488, 639, 661, 678, 734, 750`) with `Object.hasOwn(...)` (or `Object.create(null)` maps) so `clientId: 'constructor'` / `'toString'` cannot resolve `Object.prototype` functions.
   - Add regression test in `packages/room/test/fuzz.test.ts`.
3. **`S3-3` (Clear `badges` on reconnect):**
   - In `packages/room/src/core.ts` (`applyProfile`, `lines 642–648`), delete `target.badges` when cleared (`badges: []` / `undefined`), matching `profileId`/`coasterPhoto`/`coasterId`/`coasterShape`.
   - Add unit test in `packages/room/test/core.test.ts`.
4. **`S3-2` (UTF-8 byte cap on WS ingress):**
   - In `apps/worker/src/index.ts:483`, check `new TextEncoder().encode(message).byteLength > MAX_WS_MESSAGE_BYTES` (or fast byte-length helper) instead of UTF-16 `message.length`.
   - Add unit test in `apps/worker/test/worker.test.ts`.

---

## Batch 2 — IndexedDB, i18n & PWA Resilience (`S1-1`, `S1-2`, `S2-2`, `S2-3`, `S3-9`)

1. **`S1-1` (`useData.load()` validation):**
   - In `apps/web/src/store/data.ts:83-85`, validate `Array.isArray(profiles)` and `Array.isArray(tables)` and sanitize individual elements (dropping malformed non-object entries / ensuring string `id`, `name`, valid `settings.lang`) before setting store state.
2. **`S1-2` (`useGame.load()` `pausedGames` + legacy migration):**
   - In `apps/web/src/store/game.ts:92-96`, filter `list` for valid non-null objects with string `id` **before** calling `upsertPaused(list, legacy)` so a `null` element can never crash `load()` and lock `App.tsx` on `<ScreenFallback />`.
3. **`S2-2` (`useHistory.load()` validation):**
   - In `apps/web/src/store/history.ts:110-116`, guard `candidate && typeof candidate === 'object' && typeof candidate.id === 'string' && Array.isArray(candidate.players) && Array.isArray(candidate.actions)` before accessing `candidate.id`, ensuring `useHistory.loaded` always reaches `true`.
4. **`S2-3` (`translate()` safe language fallback):**
   - In `apps/web/src/i18n/index.ts:1062`, guard `(dicts[lang] ?? nl)[key] ?? nl[key]` and coerce invalid `settings.lang` to `'nl'` during `useData.load()`.
5. **`S3-9` (`VitePWA` icon precache deduplication):**
   - In `apps/web/vite.config.ts:59-67`, align `includeAssets` / `manifest.icons` / `globIgnores` so `icon-512.png`, `icon-maskable-512.png`, and `icon-192.png` are neither bypassed nor duplicated in `dist/sw.js`.
6. **Verification target:** `tests/chaos/storage-pwa.mjs` transitions from `3/6` corrupt-IDB failures to **100% PASS** (`npm run test:chaos` **3/3 PASS**).

---

## Batch 3 — 3D Table, Glasses, Swipe & Battery Polish (`S2-4`, `S2-5`, `S2-6`, `S3-5`, `S3-6`, `C2-1A`)

1. **`S2-4` (50 cm 12-player glass overlaps):**
   - In `apps/web/src/lib/table.ts:241-333` (`glassLayout`), dynamically scale/clamp glass placement or radius margin on small (`50–60 cm`) high-player-count tables so `minPairDist >= 0.86` with zero physical overlaps and a clear center landing zone.
   - Update `apps/web/test/table.test.ts` and verify in `tests/chaos/physics-3d.mjs`.
2. **`S2-5` (`useSwipe.ts` pointer capture & multi-touch guard):**
   - In `apps/web/src/game/useSwipe.ts:25`, wrap `setPointerCapture(e.pointerId)` in `try/catch` and track `activePointerId` so a second touch never overwrites `start`/`samples` or throws `NotFoundError`.
3. **`S2-6` (Instanced `BeerGlasses` — overlaps V1.2 draw-call trim):**
   - In `apps/web/src/three/BeerGlasses.tsx:374-434`, instance `beerFill`, `foam`, and `glassShell` meshes (keeping identical Rapier colliders across `high`/`low` and per-seat coaster textures) to drop 12-player `high` draw calls from `145–211` toward `<100`.
4. **`S3-5` (`DieGlow` idle battery fix):**
   - In `apps/web/src/three/DieGlow.tsx:47-54`, stop continuous per-frame `state.invalidate()` while settled/selected (use static highlight or finite pulse) so `frameloop="demand"` returns to `0.00 FPS` even with a die selected.
5. **`S3-6` (Quality remount texture disposal):**
   - In `apps/web/src/three/Scene.tsx` / `TableMesh.tsx`, dispose the 3 retained WebGL textures across `high -> low -> off -> high` remount cycles (`textureDelta === 0` in `physics-3d.mjs`).
6. **`C2-1A` (Brighter 3D tabletop rim in `high` quality):**
   - Slightly lift ambient / lantern fill light on the tabletop rim in `high` quality so oak grain and resting dice stay crisp under bar glare.

---

## Batch 4 — Dark-Bar UI, Landscape & UX Polish (`S1-3`, `S2-7`, `S2-8`, `S2-9`, `S3-4`, `S3-7`, `S3-8`, `C1-1A`, `C1-2A`, `C2-1B`, `C3-1`)

1. **`S1-3` (Expanded 12p scoreboard landscape scroll):**
   - In `apps/web/src/styles.css:862-871`, add `max-block-size` (e.g. `min(52dvh, calc(100dvh - 150px))`) and `overflow-y: auto` on expanded `.scoreboard` so it never overlaps `.hud-bottom` in `720×361` landscape.
2. **`S2-7` (`dialog.big-moment` landscape CTA fit):**
   - In `apps/web/src/styles.css:1130-1161,1373-1376`, scale `.plaque-wrap` with viewport height (`min(210px, 56vw, 34dvh)`) in short/landscape viewports so `.big-actions button` always sits above the fold.
3. **`S2-8` (Fix flat-grey `<input>` fields):**
   - Add `type="text"` to the Home join-code input (`apps/web/src/screens/Home.tsx:85`) and QR guest name input (`apps/web/src/components/InviteJoinSheet.tsx:254`) so Carved-Oak `--surface-well` styles apply.
4. **`S2-9` (Unbury simultaneous `.toasts` behind `BigMoment`):**
   - In `apps/web/src/game/Notifications.tsx:82-130` (or `GameScreen.tsx`), defer/pause toast auto-expiry while a top-layer `BigMoment` modal is open (or render active badge/drink toasts in a top-layer popover) so badge unlocks are never lost unseen.
5. **`S3-4` (`claimSeatId` mid-turn after throw 1):**
   - In `apps/web/src/game/GameScreen.tsx:59-70`, return `'settled'` from `initialPhase` when claiming an active seat that already has a resting throw (`rolls > 0`) so hold/keep UI is preserved.
6. **`S3-7` & `S3-8` (Touch target & `maxLength` parity):**
   - Keep `.resize-handle` `>= 48px` in landscape (`apps/web/src/components/TableEditor.tsx:247-259`).
   - Unify player name `maxLength` to `16` in `InviteJoinSheet.tsx:257` (matching `ProfileDialog.tsx:66`).
7. **`C1-1` (Option A — Faster queued event-storm popups):**
   - In `apps/web/src/game/Notifications.tsx:185`, keep `1600ms` button reveal delay on the 1st `BigMoment` in a burst and drop queued follow-up popups to `500ms`.
8. **`C1-2` (Option A — Streamlined 15s QR guest `InviteJoinSheet`):**
   - In `apps/web/src/components/InviteJoinSheet.tsx:251-274`, auto-focus `Naam` for 0-profile guests, hide the redundant `+ Nieuwe speler` button when `profiles.length === 0`, and collapse the 12 color swatches into one auto-picked color pill (expandable on tap).
9. **`C2-1B` (Brass border accent on fallback `Gooi` button):**
   - Add a subtle brass border accent to the fallback `Gooi` button in `apps/web/src/styles.css` so it remains legible over the dark floor under bar glare.
10. **`C3-1` (NL Settings `"Graphics"` -> `"3D-weergave"`):**
    - Update the Dutch key in `apps/web/src/i18n/index.ts` from `"Graphics"` to `"3D-weergave"` (keeping NL/EN parity).

---

## Verification Gate (When Building Next Session)

1. `npm run lint` — zero comments, NL/EN parity, engine purity, zero Dutch leaks.
2. `npm run typecheck` — 4/4 workspaces clean.
3. `npm test` — all 329+ Vitest tests pass (including updated `fuzz.test.ts`, `badges.test.ts`, `core.test.ts`, `worker.test.ts`).
4. `npm run build` + `npx wrangler deploy --dry-run` — clean bundle & zero duplicated icons in `dist/sw.js`.
5. `npm run test:chaos` — **3/3 PASS** (`net-chaos.mjs`, `physics-3d.mjs`, `storage-pwa.mjs`).
6. `npm run test:e2e` — **13/13 PASS**.
