# Hexxen V2 / Pre-1.0 Research Dossier

Last updated: 29 Dec 2026.

## 1. Executive Summary & Current Baseline (`v0.9`)

Hexxen enters its V1.0 → V2 planning phase from a solid, verified baseline:
- **Codebase size:** 32,264 lines across `.ts` / `.tsx` / `.css` in `apps/` and `packages/`.
- **Quality gate:** `npm run lint`, strict TypeScript across 4 workspaces, **298 Vitest unit tests** (132 engine, 48 room, 102 web, 16 worker), **13 Playwright E2E suites** (including `361×720` Dutch button-fit audit), and Cloudflare Workers dry-run (`98.95 KiB` / `23.45 KiB` gzip).
- **Live features:** Always-Ready 24h QR Table Lobby, mid-game QR promotion & seat claiming, 4-section bar-priority Settings, ~1.6× scaled beer glasses & coasters, 8 Tarnished Brass badges (`B1..B8`), Round 50/100 tavern milestones, image-only `1080×1350` PNG recap card, 10-step interactive tutorial, Screen Wake Lock, WebAudio master bus, and `19.2 Hz` Hermite throw streaming.
- **Bundles:** `vendor-three` `956.61 kB` (`255.58 kB` gzip), `vendor-rapier` `2,236.40 kB` (`842.22 kB` gzip / `~816 KB` raw gzip bytes), PWA precache `39 entries` (`4,301.83 KiB`).

### Three Highest-Impact Unexpected Findings
1. **Android Vibration Mystery Solved (Two-Part Root Cause):**
   - **Chromium Bug `#436751434`:** On Android 13+, `VibratorManagerService` silently drops `USAGE_UNKNOWN` pulses `<= 1000 ms` when system touch feedback is disabled. Fixed upstream in Chromium on **17 Dec 2026** (`d66ea4a`, tagging `navigator.vibrate()` with `USAGE_MEDIA`), still rolling out to Stable Chrome.
   - **Async App Architecture:** 100% of gameplay `big` haptics and most `nextPlayer` haptics in `GameScreen.tsx` fire asynchronously (after physics settle, `useEffect`, `setTimeout(2000)`, or WebSocket `onmessage`). That breaks iOS `<input switch>` strictly and fails on fresh-load Android sessions prior to first tap. In addition, **online `'watch'`-mode players never call `unlockAudio()` until their own turn**, silently missing all audio cues while watching.
2. **Mid-Throw Wi-Fi Flap Loss (`online.ts`):**
   - `rawSend()` silently drops actions when `socket?.readyState !== WebSocket.OPEN`, and `reconcileSnapshot()` never resends `pending` actions on reconnect. A brief pub Wi-Fi drop during a throw can leave the local phone showing `settled` while the server never received the roll — later triggering a `hardSync` that wipes the throw.
3. **Capacitor 8 / Android 16 (API 36) Mandate:**
   - Since **31 Aug 2026** (extension deadline **1 Nov 2026**), Google Play accepts only new apps and updates targeting **Android 16 (API 36)**. Capacitor 7 targets API 35, so `M7` must start directly on **Capacitor 8**.

---

## 2. Track 1 — Public Launch, Custom Domain, Origin Migration, SEO & Legal

### A. Origin Migration Plan (`*.workers.dev` → Custom Domain)
Changing origin resets browser `IndexedDB` (`keyval-store`), wiping saved profiles, History, badges, and tables unless migrated.

**Complete `idb-keyval` inventory (12 keys):**
- **Export/import in `.hexxen.json` backup (9 user-data keys):**
  1. `profiles` (`store/data.ts`) — names, colors, dice/pip styles, `coasterPhoto` data URLs, `badges` map
  2. `tables` (`store/data.ts`) — saved tables, dimensions, seats, decals, locations
  3. `settings` (`store/data.ts`) — language, quality, sound, haptics, pushAlerts, scoreboard, wakeLock, waterEvery, selectMode, whatsNew
  4. `lastSetup` (`store/data.ts`) — `profileIds`, `tableId`
  5. `history` (`store/history.ts`) — completed games, stats, full `actions` logs
  6. `playerAliases` (`store/history.ts`) — linked player merges
  7. `pausedGames` (`store/game.ts`) — saved in-progress local games (legacy `currentGame` auto-migrates)
  8. `playerIdentity` (`lib/playerIdentity.ts`) — `playerId`, `recoveryCode`, `displayName`
  9. `onlineProfileId` — links local profile to KV identity & badges
- **Omit / ephemeral session keys (3 keys):** `clientId`, `onlineRoom`, `seenEvents:<CODE>`.

**Migration UX:** Ship a versioned JSON Export / Import flow in Settings, then show a one-time dismissible migration banner on `*.workers.dev` guiding regulars to export on the old origin and import on the new domain (or link via `HEX-XXXX-XXXX` for KV badges).

### B. WhatsApp Link Previews & SEO Routes
Current state:
- `apps/web/index.html` (`19` lines) has `<html lang="nl">` and **zero** OpenGraph (`og:*`), Twitter card, canonical, or description tags.
- `wrangler.jsonc` sets `"run_worker_first": ["/api/*"]`, so `/`, `/?room=CODE`, `/rules`, `/privacy`, and `/recap/:id` bypass the Worker completely and serve static `index.html`.
- `apps/web/src/store/app.ts` tracks routes strictly in memory and never changes `location.pathname`.

Recommended architecture:
- Add `"/join/*"`, `"/recap/*"`, `"/rules"`, and `"/privacy"` to `run_worker_first` — keeping `/` zero-Worker-invocation and edge-cached.
- Use Cloudflare `HTMLRewriter` + `env.ASSETS.fetch` on `/join/:code` and `/recap/:id` to inject dynamic `og:title`, `og:description`, and `og:image` for WhatsApp/iMessage/Telegram crawlers before redirecting/booting into the SPA invite sheet or recap view.
- Add any Worker-rendered standalone paths to Workbox `navigateFallbackDenylist` in `apps/web/vite.config.ts` (currently `[/^\/api\//, /^\/version\.json$/]`) so installed PWAs do not intercept them with cached `index.html`.
- Publish NL + EN **`/privacy`** and indexable **`/rules`** (*"Hexxen / Mexxen spelregels"*).

### C. Cloudflare Scaling & Pricing (Verified Dec 2026)

| Resource | Workers Free Tier | Workers Paid (\$5/mo) | Hexxen Risk Note |
| :--- | :--- | :--- | :--- |
| **Workers KV Writes** | **1,000 / day** | 1M / month included | **First real bottleneck** (identity, feedback, badges, recap links) |
| **Workers KV Reads** | 100,000 / day | Unlimited / included | Plenty of headroom |
| **Durable Object Requests** | 100,000 / day (20:1 WS msgs = **2M incoming WS msgs/day**) | 1M / month (+\$0.15/M) | Outgoing WS msgs & auto-response `'ping'`/`'pong'` are free |
| **DO Duration** | 13,000 GB-s / day | 400,000 GB-s / month | Hibernation API keeps idle rooms at 0 duration |
| **DO SQLite Rows Written** | 100,000 / day | 50M / month (+\$1.00/M) | Rewriting full `'room'` JSON blob per action inflates writes on long nights |
| **DO SQLite Rows Read** | 5M / day | 25B / month | Plenty of headroom |
| **DO SQLite Storage** | 5 GB total | 5 GB-month | Plenty of headroom |

*Cost safeguard:* Enable **Cloudflare Spend Management** (launched 13 Nov 2026) for email alerts and optional hard spending caps if upgrading to Workers Paid.

---

## 3. Track 2 — 3D Performance, Streaming Rapier `.wasm` & Tactile Tavern Juice

### A. External Streaming Rapier `.wasm`
Current findings:
- `apps/web/package.json` uses `three@0.187.0`, `@react-three/fiber@9.8.2`, `@react-three/rapier@2.2.0`.
- `@react-three/rapier@2.2.0` pins `@dimforge/rapier3d-compat@0.19.2` (2.2 MB JS / `~816 KB` gzip with base64-inlined 1.5 MB WASM). A stale hoisted `0.12.0` also sits in `package-lock.json`.
- `workbox.maximumFileSizeToCacheInBytes` is raised to **8 MB** solely to precache `vendor-rapier`.
- **Not drop-in compatible:** `react-three-rapier.esm.js` statically imports `'@dimforge/rapier3d-compat'` and calls `await r.init()`, whereas `@dimforge/rapier3d` uses ESM-WASM without `init()`.

Options:
1. **Option A (Lowest Risk — Recommended first):** Vite alias `'@dimforge/rapier3d-compat'` to a tiny local shim wrapping `@dimforge/rapier3d` + `vite-plugin-wasm` + a no-op `init() {}`. Enables `WebAssembly.instantiateStreaming`, drops base64 decode overhead, and trims cold-load 4G transfer ~30%.
2. **Option B (Deep Cut — Later):** Replace `@react-three/rapier` with a ~120-line direct `@dimforge/rapier3d` hook (Hexxen only uses 2 dynamic `RoundCuboidCollider` dice, 1 fixed table collider, 1 floor cuboid, and N fixed glass `CylinderCollider`s).

### B. Draw-Call & Lighting Audit (6 Players, Rect Table, `high` Quality)
Current estimated load: **~130–145 draw calls** (plus shadow pass) and up to **5 simultaneous `pointLight`s** (overhead + fill + Round 100 hearth + up to 2 selected `DieGlow` lights).
- `TableMesh.tsx`: 6-material oak top (`6` calls), 3-material center inlay (`3` calls), **16 un-instanced corner bracket meshes**, `2N` seat marker calls (each allocating its own `512×128` `CanvasTexture` + material).
- `TavernRoom.tsx`: **12 un-instanced beams**, **8 sconces**, **6 stools**, **3 barrels** (~39–40 calls).
- `BeerGlasses.tsx`: 5–6 calls per seat (30–36 for 6 players, un-instanced) + 8 un-instanced splash droplets.
- `DiceRig.tsx`: 2 dice × (1 body + **6 separate face decal planes** + glow sprite) = 14–16 calls.
- **Target:** Instance static brackets, beams, sconces, stools, barrels, and glass shells; merge die decals; cap active `pointLight`s to **3** → cuts draw calls to **~65–75** and lowers shader cost on mid-range Android GPUs.
- Also note: `oakReliefTexture` (`512×512`) and `wallTexture` (`512×512`) run synchronously on first mount; consider deferring/yielding or caching across mounts.

### C. Tactile Tavern Juice Ideas
- Interactive **tap-on-beer-glass `"Proost!"` clink + wobble** (optional ephemeral `tableLive` cue so friends hear/see it).
- **Rising-pitch streak chimes** on consecutive `32` throws inside one turn.
- Subtle **leather dice-cup rattle cue** while holding/aiming dice before release.
- Additional wooden pub-crest coaster variants + optional **flickering wall lantern / candle ambience** toggle (`high` quality, reduced-motion safe).

---

## 4. Track 3 — Bar-Night Replayability, Social Rituals & Retention

### A. End-of-Night Tavern Superlative Awards
Pure deterministic computation from `HistoryEntry.actions` (zero rule changes), displayed in `History` Detail and stamped onto the `1080×1350` PNG recap card:
- *Sponge of the Night* — most total sips
- *Untouchable* — fewest sips (minimum 5 completed rounds)
- *Biggest Chicken* — most coward stops
- *Glass Magnet* — most `invalidThrow` events
- *Double Trouble* — most doubles rolled
- *Hexx Machine* — most `21`s rolled

### B. Saved "Table Crew" Presets
Extend `lastSetup` into named presets (`{ id, name, profileIds, tableId, defaultLocation }`) so regular friend groups at a favorite bar launch in a single tap.

### C. 10-Second Bar-Guest Quick-Join
Streamline `InviteJoinSheet` with a fast guest path (name only → auto-assign free color & default coaster → 1 tap to join), keeping full customization available for regulars.

### D. Badge Series 2 (`B9..B14`) — Pure Deterministic Candidates

| ID | Working Title (EN / NL) | Exact Pure-Engine Trigger |
| :--- | :--- | :--- |
| `B9` (`marathon-50`) | **Marathon** / *Marathon* | Complete a game with `50+` rounds |
| `B10` (`clean-sheet`) | **Clean Sheet** / *Droge Keel* | Finish a `10+` round game with `0` lowest-score drinks |
| `B11` (`witch-hunter`) | **Witch Hunter** / *Heksenjager* | Roll `11` to dethrone a Witch who held the title for `5+` consecutive rounds |
| `B12` (`phoenix`) | **Phoenix** / *Feniks* | Finish a round on `21` immediately after drinking for lowest score the prior round |
| `B13` (`chicken-coop`) | **Chicken Coop** / *Kippenhok* | Trigger `3+` coward stops in a single game |
| `B14` (`full-house`) | **Full House** / *Volle Tafel* | Finish a game with `6+` players at the table |

*(Note: a `"Plons!"` in-glass badge would require adding an optional `inGlass?: boolean` flag to `invalidThrow` in `@hexxen/engine`.)*

---

## 5. Track 4 — Audio Design & Phone Hardware Quirks

### A. Android Vibration Root Cause & Fixes
Every `haptic()` call site audited across `apps/web/src/`:
- **Only 2 call sites are guaranteed synchronous user gestures:** `Settings.tsx:327` (toggle) and `Settings.tsx:550` (`Test` button).
- **All 6 gameplay call sites are async or mostly async:** `GameScreen.tsx:281,301,311` (`useEffect` big moments), `GameScreen.tsx:363,369` (`enterTurn()` from `useEffect` / `onRolled` physics settle), and `GameScreen.tsx:601` (`setTimeout(nextAfterTurn, 2000)` auto-advance).

Combined with **Chromium Bug `#436751434`** (Android 13+ dropping `USAGE_UNKNOWN` pulses `<= 1000 ms` when touch feedback is off; fixed upstream 17 Dec 2026 in `d66ea4a` using `USAGE_MEDIA`), this fully explains why vibration failed across phones in the 3-phone test:
1. Add a one-time top-level `pointerdown` listener in `App.tsx` to unlock sticky user activation (and WebAudio) on the very first tap.
2. Restrict iOS `<input switch>` fallback (`lib/haptics.ts`) to single synchronous gesture pulses (drop `setTimeout` multi-pulses on iOS, which are always blocked).
3. For rock-solid async turn/drink haptics on Android regardless of Chrome version or touch-feedback setting, use **`@capacitor/haptics`** in `M7` (native `VibrationEffect` with `USAGE_MEDIA` / `USAGE_NOTIFICATION`).

### B. WebAudio `'watch'`-Mode Gap & Pub Acoustics
- `unlockAudio()` currently runs only in 4 spots (`Settings.tsx:466`, `GameScreen.tsx:536` `throwDice`, `GameScreen.tsx:959` pass button, `useSwipe.ts:23`). Online players joining straight into `'watch'` phase hear **zero** audio cues until their own turn or a swipe!
- Fix: add a passive global `pointerdown` unlock + `visibilitychange` `ctx.resume()` hook in `App.tsx` / `sound.ts`.
- Optional follow-up: tune the 8 procedural cues once Bjorn auditions them in a real bar via the Settings sound preview board.

### C. iOS Safari PWA Guidance
- iOS/iPadOS 16.4+ (and iOS 26's `"Open as Web App"` toggle) still require manual **Share → Add to Home Screen** for fullscreen bar ergonomics and Web Push — and never work inside in-app browsers (WhatsApp/Instagram).
- Add one dismissible 2-step guided sheet shown **only** on non-standalone iOS Safari (triggered when tapping Push or after completing a first game).

---

## 6. Track 5 — Native Android Packaging (`M7` — Capacitor 8 Playbook)

- **Mandatory API target:** **Capacitor 8** (`@capacitor/core@^8`, `@capacitor/android@^8`) targeting **Android 16 (API 36)** (required by Google Play since 31 Aug 2026; extension ended 1 Nov 2026). Capacitor 7 targets API 35 and cannot publish updates.
- **Thin native facade (`apps/web/src/lib/native.ts`):** Keep web fallbacks so one codebase serves PWA + Android:
  - `@capacitor/haptics` — solves Android vibration reliably.
  - `@capacitor/share` + `@capacitor/filesystem` — crisp native PNG recap sharing.
  - `@capacitor/push-notifications` — native FCM alongside Web Push.
  - `@capacitor/app` + `/.well-known/assetlinks.json` on the permanent custom domain — Android App Links opening room invites straight into the app.
- **Google Play launch checklist:**
  1. Complete Play Console physical device verification (non-rooted Android 10+).
  2. Run **Closed Testing** (not Internal Testing) with **12+ testers for 14 continuous days**.
  3. Submit honest **IARC age rating** (16+/18+ alcohol references) and highlight the built-in Water Reminder in store copy.
  4. **Keep iOS on Safari PWA** (skips \$99/yr Apple fee and strict App Store drinking-game review risk).

---

## 7. Track 6 — V1.0 Architecture, Reliability & Observability

### A. Bar Wi-Fi Flap & Idempotent Action Outbox
- Add client-generated `actionId` (or `expectedVersion`) to `{ t: 'action', action }` in `packages/room` and deduplicate in `RoomCore`.
- Persist/hold `pending` actions in `online.ts` across disconnects and automatically **replay unsent `pending` actions after `welcome`** instead of dropping them silently.
- Add **full jitter** to reconnect backoff (`Math.random() * Math.min(8000, 400 * 2 ** Math.min(retries, 5))`) so a pub Wi-Fi blip doesn't trigger a synchronized reconnect storm.

### B. Durable Object SQLite Scaling
- `Room` is already configured with `new_sqlite_classes: ["Room"]`, yet writes the entire `'room'` JSON blob on every action (`apps/worker/src/index.ts:558`), causing $O(N^2)$ serialization writes over 50–100+ round marathon nights.
- Moving `actions` into an append-only `ctx.storage.sql` table keeps per-turn writes $O(1)$ and drastically reduces SQLite row/byte churn.

### C. Zero-PII Production Observability
- Add `"observability": { "enabled": true }` to `wrangler.jsonc` (Cloudflare Observability unified model since 1 Dec 2026: `0.5 GB/day` free ingestion, `7 days` retention).
- Emit structured JSON logs in `apps/worker/src/index.ts` for room creation/promotion, WS errors, push failures, and `413`/`429` events — strictly **zero player names, IPs, or secrets**.
- Optional **Workers Analytics Engine** dataset for long-term anonymous counters (games started, room promote rate, error rate).

### D. Codebase Hotspots & Refactoring Seams (Exact Audit Lines)

| File | Lines | Natural Modular Split Target |
| :--- | ---: | :--- |
| `apps/web/src/styles.css` | 3,349 | `tokens.css`, `base.css`, `controls.css`, `game-hud.css`, `notifications.css`, `sheets.css`, `screens/*.css` |
| `apps/web/src/game/GameScreen.tsx` | 1,239 | Extract `useGameEventFeed`, `useTurnFlow`, `useRoomPromote`, and shared `saveOnlineHistory` helper |
| `apps/web/src/store/online.ts` | 1,125 | Separate WebSocket transport/backoff/outbox from room state actions & persistence helpers |
| `apps/web/src/i18n/index.ts` | 1,098 | Split `nl.ts` and `en.ts` dictionaries |
| `packages/room/src/core.ts` | 1,042 | Extract roster/guest helpers & turn-action validation |
| `apps/web/src/three/DiceRig.tsx` | 904 | Extract `diceMath.ts` (bounds/glass helpers), `launchSolver.ts`, `watchPlayback.ts` |
| `apps/web/src/screens/History.tsx` | 877 | Split `Detail`, `PlayersTab`, `RecordsAndLocationsTab`, `LinkPlayerSheet`, `ShareRecapCardButton` |
| `apps/worker/src/index.ts` | 765 | Split `routes/players.ts`, `routes/feedback.ts`, `roomDo.ts`, `roomPush.ts` |
| `apps/web/src/screens/PlayChoice.tsx` | 745 | Extract `SaveTableDialog` and `useDraftLobbySync` |

### E. Automated 3D Visual Regression QA
- Use the installed `threejs-qa-release` skill (`inspect-threejs-canvas.mjs`) to add an opt-in `npm run inspect:canvas` check capturing `high`/`low`, round/rect, and Round 100 scenes at `361×720` — catching glass/coaster scaling, faceless dice, or lighting regressions automatically.

---

## 8. Recommended V1.0 → V2 Execution Sequence

| Wave | Focus | Key Deliverables | Effort |
| :--- | :--- | :--- | :--- |
| **V1.0** | Reliability & Sensory Fixes | Action outbox + jittered backoff (`online.ts`), global `pointerdown` AudioContext unlock (`'watch'` fix) & single-pulse iOS haptic fix, Worker `"observability": { "enabled": true }` + zero-PII logs | 1 session |
| **V1.1** | Bar-Night Replayability & Juice | Tavern Superlative Awards (+ PNG card), Table Crew presets, 10s Quick-Join guest path, Badge Series 2 (`B9..B14`), `"Proost!"` glass clink & `32` streak chime | 1–2 sessions |
| **V1.2** | 3D Performance & Modularity | External streaming Rapier `.wasm` (Option A shim), instanced brackets/tavern/glasses + 3-light cap, DO append-only SQLite `actions` table, `inspect:canvas` 3D QA, split top hotspots (`GameScreen`, `DiceRig`, `History`, `worker/index.ts`, `styles.css`) | 2 sessions |
| **V1.3** | Public Launch, Domain & SEO | `.hexxen.json` backup/restore (9 keys), permanent custom domain + `*.workers.dev` migration banner, `HTMLRewriter` OG previews on `/join/:code` & `/recap/:id`, NL/EN `/privacy` & indexable `/rules`, iOS Safari PWA guide | 1–2 sessions |
| **M7** | Capacitor 8 Android Play Store | `@capacitor/core@^8` + API 36 build, `native.ts` facade (`haptics`, `share`, `push`, `app`), `/.well-known/assetlinks.json`, 12-tester / 14-day Closed Test, honest IARC rating | 2–4 wks calendar |

## 9. Open Decision Card (For Bjorn to Pick Next)
1. **Start Wave:** Kick off **V1.0** (Wi-Fi outbox + `'watch'` audio fix + observability) first?
2. **Badge Series 2 (`B9..B14`):** Approve all 6, or pick a subset?
3. **Custom Domain:** Which domain (e.g., `hexxen.nl` / `hexxen.app`), and stay on `*.workers.dev` for now?
4. **Rapier `.wasm`:** Try the low-risk Option A shim in **V1.2**, or leave the inlined WASM bundle as-is until cold-load feedback demands it?
