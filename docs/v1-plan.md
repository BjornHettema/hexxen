# Hexxen V1 Master Plan

Last updated: 27 Dec 2026.

This document synthesizes **all 22 live production feedback items** collected from Cloudflare KV (`hexxen-players`), **4 Google Drive advisory/spec dossiers**, and the current repository state (`M0–M6.9` + Review Waves `1–4` + Stage 1 bar-table polish shipped on 27 Dec 2026) into a concrete, sequenced **V1 architecture & delivery plan**.

Keep this plan aligned with [`roadmap.md`](roadmap.md) (single task list) and [`../handoff.md`](../handoff.md) (detailed change log). Open gameplay/UX decisions stay parked until Bjorn confirms them.

---

## 1. Production Feedback Triage (All 22 Cloudflare KV Items)

Read-only audit performed on 27 Dec 2026 against KV namespace `hexxen-players` (`bc47a197175b434c8117ed654021f754`, prefix `feedback:`). No production KV entries were modified or deleted.

> **Cleanup note:** `FEEDBACK_ADMIN_KEY` is currently unset in Cloudflare Worker secrets (`secretNames: []`). To unlock the in-app Feedback Inbox and clear triaged entries in production, run once locally:
>
> ```bash
> npx wrangler secret put FEEDBACK_ADMIN_KEY
> ```

### A. 26 Dec 2026 — Room `FVHU` Christmas Playtest (3 New Ideas — Queued for V1)

| ID | Timestamp (UTC) | Context | Feedback | Status / Target |
| :--- | :--- | :--- | :--- | :--- |
| `FB-26-3` | `2026-12-26 10:49` | `game`, `FVHU`, r22 | Badge for **Unlucky** (ending round on `11`) and **Lucky** (throwing three `3+2`s in one turn) | **V1.2** — parked in Inbox awaiting Bjorn's confirmation (`Q2`) |
| `FB-26-2` | `2026-12-26 10:45` | `game`, `FVHU`, r17 | Replace single vs multi-phone split with always-lobby; add local players and optionally invite other phones mid-game | **V1.1** — parked in Inbox awaiting Bjorn's confirmation (`Q1`) |
| `FB-26-1` | `2026-12-26 10:38` | `game`, `FVHU`, r13 | Special badge if the Witch throws 3 doubles in 1 game | **V1.2** — parked in Inbox awaiting Bjorn's confirmation (`Q2`) |

### B. 23 Dec 2026 — Post-M6.9 Bug Reports (4 Bugs — Fixed & Shipped 27 Dec 2026)

| ID | Timestamp (UTC) | Context | Feedback | Fix Shipped (`fa52338`) |
| :--- | :--- | :--- | :--- | :--- |
| `FB-23-4` | `2026-12-23 08:27` | `home`, `en` | Rename `Save & quit` / `End & quit` to `Continue later` / `End game` | Updated `exit.saveQuit`, `exit.saveTitle`, `exit.endQuit` (NL: `Later verder` / `Spel beëindigen`) + E2E |
| `FB-23-3` | `2026-12-23 08:10` | `home`, `en` | History calls games `"Evenings"`, not everyone drinks in evenings | Updated `history.tab.games`, `history.records.mostSips`, `export.recMostSips` to `Games`/`Spellen` & `one game`/`één spel` |
| `FB-23-2` | `2026-12-23 08:09` | `game`, `HSMJ`, r1 | `32` should count as a roll toward the 2-roll stop minimum | Reconciled `docs/rules-engine.md` (`T5`/`D2`), engine `stop()`, `GameScreen`, and tests to `turn.validThrows === 1 && turn.lastScore !== 21` |
| `FB-23-1` | `2026-12-23 08:04` | `home`, `361×720` | `WhatsNewSheet` opt-out checkbox wraps below text on narrow phones | Added `.whats-new-optout` nowrap flex layout + shorter NL/EN copy + `361×720` E2E bounding-box assertion |

### C. 21 Dec 2026 — Local Check & Room `TSRN` Playtest (15 Items)

| Timestamp (UTC) | Summary | Status |
| :--- | :--- | :--- |
| `2026-12-21 15:49` | Profile event badges (e.g., ending round on `11`) | Merged into **V1.2** (`FB-26-3`, `FB-26-1`) |
| `2026-12-21 07:19–15:57` (14 items) | Tutorial auto-throw, Rules-only Tutorial button, local leave sheet, setup profile edit, 2D decal preview, coaster grounding/shadows, online leave fix, PWA build mismatch guard, InviteJoinSheet popup, offline Poke, heads-up Web Push, DataTexture dice pips, Settings overlay flash, `32` cowardice check | Shipped in **M6.9** (`123cf85`, `42443f4`, `134fd95`); `32` cowardice refined further by `FB-23-2` above |

---

## 2. V1 Architecture Baseline & What Shipped on 27 Dec 2026

Hexxen enters V1 with a remarkably clean foundation:
- **Pure deterministic rules engine (`@hexxen/engine`):** zero DOM/network/`Math.random`; action-log replay powers undo, multiplayer sync, History, stats, and future badges identically.
- **Hardened multiplayer (`@hexxen/room` + `apps/worker`):** Cloudflare Durable Object WebSocket hibernation, private session tokens (`ROOM_PROTOCOL_VERSION = 3`), versioned `delta` sync, `resync` recovery, rate-limited ephemeral relays, SSRF-guarded Web Push, and separate DO `'coasters'` storage.
- **Distinctive tactile UI (`apps/web`):** Carved Oak & Tarnished Brass 2D/3D design, bottom-sheet navigation (`<Sheet />` / `<ConfirmSheet />`), Android Back synchronization, NL/EN parity, opt-in 3D tutorial, Photo Coasters, and offline PWA caching.
- **Automated guardrails:** `npm run lint` (`scripts/check-conventions.mjs`), strict TypeScript across 4 workspaces, Vitest across all 4 packages, `wrangler deploy --dry-run`, and 11 Playwright E2E suites wired into GitHub Actions CI.

### Shipped on 27 Dec 2026 (`a1e0d29` — Forward Advisory Stage 1)
1. **Screen Wake Lock (`apps/web/src/lib/wakeLock.ts`):** `useScreenWakeLock` keeps phones awake during active `game`, `onlineGame`, `lobby`, and `tutorial` screens with automatic `visibilitychange` re-acquire, race-safe pending release, and a Settings toggle (`default: true`).
2. **Bar-Audible WebAudio Master Bus & 8-Sound Preview Board (`apps/web/src/lib/sound.ts`, `Settings.tsx`):** `185 Hz` high-pass filter + `DynamicsCompressorNode` (`-16 dB`, `4:1`) + `1.12` makeup gain on a per-context bus; `220/233 Hz` 2nd-harmonic reinforcement on `witchy()` so the Witch drone cuts through phone speakers; collapsible 8-cue audition grid in Settings.
3. **Honest 3-State Vibration Diagnostic (`apps/web/src/lib/haptics.ts`, `Settings.tsx`):** `testHapticPulse()` distinguishes `'sent'`, `'blocked'` (Silent/DND, Battery Saver, OEM haptics), and `'unsupported'` (Firefox Android) instead of giving misleading hints; toggling Vibration ON fires a direct `70 ms` gesture-bound confirmation pulse while keeping in-game vibration restricted to hand-over, round end, and big popups.
4. **19.2 Hz Smoothly Interpolated `throwFrame` Streaming (`apps/web/src/three/throwStream.ts`):** Lowered cadence from `33 ms` (~30 Hz) to `52 ms` (~19.2 Hz, cutting Durable Object WebSocket relay volume by ~37%) with `PLAYOUT_DELAY_MS = 65`, `CATCHUP_BUFFER_MS = 160`, and zero-allocation time-scaled cubic Hermite position interpolation clamped against tabletop dip-below-bounce artifacts.

---

## 3. Workstream V1.1 — Unified Table & Mid-Game Room Promotion (`FB-26-2`)

**Goal:** Eliminate the forced upfront `"One phone"` vs `"Multiple phones"` decision (`PlayChoice`) while preserving **100% offline play** and **5-slot local paused games**.

### Design: Local-First Unified Table Lobby
1. **Single `"Play"` flow:** Home's **Play** button opens the **Table Lobby** directly instead of `PlayChoice`.
2. **Zero-wait local start:** Players are added locally (existing saved profiles + quick create), seat order/decal/location are set, and tapping **Start** works immediately with 2+ local players — even in airplane mode or a cellar bar with zero signal.
3. **Silent online option / live QR invite:**
   - Pre-game toggle or **Invite phones** action in the Lobby opens a QR/code drawer.
   - If the phone is online and a room is not yet created, tapping **Invite phones** (or switching on room sync) creates the room and swaps the table seamlessly onto the Durable Object.
4. **Mid-Game Room Promotion (`POST /api/rooms/promote` + `RoomCore.hydrate`):**
   - From any active local game's Menu (`Add / Invite phones`), serialize `{ table, location, players, actions }` (capped at `MAX_ROOM_PLAYERS` / `MAX_ROOM_ACTIONS` with existing `parseTurnAction` sanitization).
   - Server creates a new 4-letter Durable Object room hydrated at the exact current `version`, `round`, `turn`, and `witch` state, returning the host's private session token (`welcome` contract).
   - Host stays in control of all existing seats as local guests until friends claim them.
5. **Seat Claiming (`{ t: 'claimSeat', playerId }`):**
   - When a friend scans the mid-game QR code and enters the room, the join sheet lets them either:
     - **Claim an existing local seat** (if that seat is still owned by the host as a guest and unconnected to another phone), instantly transferring `ownerId` to their phone mid-game with zero engine changes.
     - **Join as a new player** (`R6`), taking effect from the next round while host places their chair.
6. **Backward safety:**
   - Keep `pausedGames` (up to 5 offline games) intact; promoting a game removes its local paused slot only after the server confirms hydration.
   - Keep `@hexxen/engine` untouched (pure action log transfers verbatim).

### Key Technical Checks
- Validate promotion payload size and every `Action` via `replay()` inside the Worker DO before accepting hydration.
- Guard `claimSeat` so only unconnected host-owned guest seats can be claimed (no hijacking active remote phones).
- Verify promotion works cleanly mid-turn, between rounds, and after Undo in Playwright multi-context E2E.

---

## 4. Workstream V1.2 — Deterministic Profile Event Badges & Tavern Progression (`FB-21-10`, `FB-26-1`, `FB-26-3`)

**Goal:** Reward memorable moments automatically across both new and previously saved games without introducing mutable cloud profile state or accounts.

### A. Pure Action-Log Badge Scanner (`apps/web/src/store/badges.ts`)
Because every `HistoryEntry` already stores its full `actions: Action[]`, a pure function `computeBadgesForEntry(entry)` calling `replay(entry.actions)` unlocks badges deterministically and **retroactively across all existing saved games** (`TSRN`, `FVHU`, etc.).

| Badge ID | EN / NL Title | Unlock Rule | Source |
| :--- | :--- | :--- | :--- |
| `unlucky-11` | **Cursed Closer** / *Pechvogel* | `turnEnded` with `score === 11` (final roll of your turn) | `FB-21-10`, `FB-26-3` |
| `lucky-triple-32` | **Triple Freebie** / *Drievoudig Geluk* | `>= 3` `thrown` events with `score === 32` inside a single turn | `FB-26-3` |
| `witch-triple-double` | **Witch's Cauldron** / *Heksenketel* | `3+` Witch doubles in one game (*open choice `Q2`: thrown BY the Witch herself vs suffered BY the Witch from any player*) | `FB-26-1` |
| `centurion-100` | **Centurion** / *100 Slokken* | `>= 100` total sips by a player in one game (+ live brass `100` scoreboard badge & toast) | 60-round session |
| `hat-trick-21` *(optional)* | **Golden Hand** / *Gouden Hand* | `3+` rolls of `21` in one game | Suggested V1 pair |
| `iron-witch` *(optional)* | **Iron Witch** / *IJzeren Heks* | Remain active Witch for `10+` consecutive rounds | Suggested V1 pair |

**UI Surface:**
- Profile cards & `Profiles` screen show compact tarnished-brass enamel badge plaques (zero Unicode emojis) with unlocked count and unlock date.
- `History` Detail displays **End-of-Game Superlative Plaques** (*Most Cursed*, *Biggest Chicken*, *Golden Hand*, *Clumsiest Thrower*) alongside newly unlocked badges from that game.
- Optional **toast/plaque cue** when earned live during play (`eventFeed.ts`).

### B. Marathon Tavern Progression (from 19 Dec 60-Round Session)
- **Round 50:** Warm candlelit ambient lighting shift in `<TavernRoom />` + tarnished-brass `50` tabletop ring inlay (`high` quality).
- **Round 100:** Golden `100` tabletop crest + subtle rising embers particle layer (`high` quality, reduced-motion safe) + permanent marathon seal on the `History` entry.

---

## 5. Workstream V1.3 — M4 Real-Dice Tracker Mode & `GameScreen` Modularization

**Goal:** Double Hexxen's addressable bar nights for tables that already have physical dice, with **zero changes to `@hexxen/engine`** and **zero 3D/Rapier download**.

### Architecture Prep (Refactor First)
Split `apps/web/src/game/GameScreen.tsx` (~1,010 LOC) into focused, testable hooks before mounting Tracker:
- `useTurnController` — turn state, hold/keep/stop/coward/keepIsLowest logic, auto-advance.
- `useFeedQueue` — `feedFor` routing, `BigMoment` queue, quiet catch-up, sound/haptic triggers.
- `useTableStream` — `tableLive` cues & `throwFrame` streaming adapter (no-op in Tracker mode).

### V1 Scope (Per `hexxen-m4-tracker-spec.md`)
- **Single-phone scorekeeper + extended throw-by-throw entry** (multi-phone tracker & quick mode deferred unless Bjorn requests them in `Q3`).
- **`3D dice` | `Real dice` toggle** at the top of the Unified Table Lobby (remembered in `settings.lastPlayInput?: '3d' | 'tracker'`).
- **Thumb-zone 21-score tap grid (`<TrackerPad />`, zero 3D payload):**
  - Row 1 (Specials, brass accent): `21` · `31` · `32`
  - Row 2 (Doubles, subtle witch tint when active): `11` · `22` · `33` · `44` · `55` · `66`
  - Rows 3–4 (Standard descending): `65`–`54` and `53`–`41`
  - Bottom strip: `Off table (+1)` (`invalidThrow`), optional `Held 1 die` pill (after throw 1 when `!holdUsed`), primary `Keep [score]` (`stop`, reusing `keepIsLowest` confirm), and prominent 1-tap **Undo** button.
  - Skips `"Pass the phone to X"` (`phase === 'pass'`) because one scorekeeper taps for the table.
- Maps tapped 2-digit scores canonically via `[Math.floor(score / 10), score % 10]` into `@hexxen/engine` `throw` actions.

---

## 6. Workstream V1.4 — Cold-Load Bundle Diet, Security Completion (`P1-05`) & Rule Alignment (`P2-01`)

1. **External Streaming Rapier `.wasm`:**
   - Replace inlined base64 `@dimforge/rapier3d-compat` (~762 KB gzip inside JS) with external `.wasm` (`@dimforge/rapier3d` + `vite-plugin-wasm`) cached via Workbox `CacheFirst`.
   - Cuts first-time 4G QR-join 3D download by ~30% and lets browsers compile WASM via `WebAssembly.instantiateStreaming`.
   - Guarantees **Tracker mode** and **`3D off`** never touch Rapier at all.
2. **Security Completion (`P1-05`):**
   - Upgrade newly issued player recovery codes from 4 chars (`HEX-XXXX`) to **8 chars** (`HEX-XXXX-XXXX`), staying backward-compatible with existing 4-char codes on `/api/players/claim`.
   - Enforce `4 KB` JSON POST body cap on `/api/players/*`, `/api/feedback`, and `/api/rooms`.
   - Add lightweight per-IP rate limiting (sliding window / Cloudflare Rate Limiting binding) on KV-writing endpoints before public sharing.
3. **Rule Wording Reconciliation (`P2-01`):**
   - Resolve contradiction between `docs/rules-engine.md` (`T7`: 0 sips free single-die rethrow) and `apps/web/src/content/rules.ts` (1 sip for incompetence) once Bjorn answers `Q4`.

---

## 7. Workstream V1.5 — Public Origin, Viral Loops & M7 Play Store TWA

1. **Permanent Custom Domain (`Q5`):**
   - Register and bind a permanent domain (e.g., `hexxen.nl` or `hexxen.app`) before public promotion or Play Store TWA packaging (never publish a TWA on `*.workers.dev` because migrating origins resets IndexedDB/PWA state).
   - Ship **Settings JSON Backup / Restore** (local export/import of profiles, tables, aliases, and history) so players can safely move across phones or origins with zero accounts.
2. **Public Web Compliance & SEO:**
   - Publish NL + EN **Privacy Policy** at `/privacy` (draft already prepared in Google Drive `hexxen-public-launch-legal-twa-kit.md`), linked in Settings/About.
   - Expose indexable **`/rules`** route for Dutch/English organic search traffic (*"Hexxen / Mexxen spelregels"*).
   - Add **Quick-Join QR fast path** (name-only + auto-assigned free color) so bar guests join in under 15 seconds while regulars keep full custom coasters/profiles.
   - Add optional **Shareable Read-Only Recap Links (`/recap/:id`)** storing an anonymized summary snapshot in KV with 30-day TTL and a subtle *"Play Hexxen"* footer CTA.
3. **Play Store TWA (`M7`) — After Public PWA Pull:**
   - Serve `/.well-known/assetlinks.json` on the custom domain with Play App Signing SHA-256 fingerprint.
   - Run the mandatory **12-tester / 14-day** Google Play closed test using Bjorn's friend circle.
   - Complete honest **IARC age rating** (16+/18+ alcohol/drinking game) with Water Reminder highlighted in store copy.
   - Keep **iOS on Safari PWA** (skip \$99/yr App Store fee) with a contextual 1-line *"Add to Home Screen for push alerts"* hint when iOS Safari users tap Push.
   - Upgrade to **Cloudflare Workers Paid (\$5/mo)** when weekend traffic crosses **60k DO requests/day** or **600 KV writes/day** (note: 19.2 Hz streaming shipped today already gave ~1.6× extra headroom on Free).

---

## 8. Sequenced V1 Delivery Schedule

| Phase | Scope | Depends On | Est. Effort |
| :--- | :--- | :--- | :--- |
| **Today (Done, 27 Dec)** | All 4 23-Dec bug fixes + Stage 1 (Wake Lock, WebAudio master bus & 8-sound board, 3-state haptic test, 19.2 Hz Hermite streaming) | — | Shipped |
| **V1-A: Quick Trust & Modularity** | `FEEDBACK_ADMIN_KEY` secret, `P2-01` wording fix, `GameScreen` hook extraction, `P1-05` hardening | `Q4` | 1–2 sessions |
| **V1-B: Unified Table (`FB-26-2`)** | Local-first Table Lobby, `POST /api/rooms/promote`, `claimSeat`, retire `PlayChoice` | `Q1` | 2 sessions |
| **V1-C: Badges & Progression** | Pure `replay()` badge scanner (`unlucky-11`, `lucky-triple-32`, `witch-triple-double`, `centurion-100`), Superlatives, Round 50/100 tavern milestones | `Q2` | 1–2 sessions |
| **V1-D: M4 Real-Dice Tracker** | `<TrackerPad />`, `3D dice | Real dice` toggle, zero-3D load path, E2E suite | `Q3` + V1-A | 1–2 sessions |
| **V1-E: Public Web Prep** | External Rapier `.wasm`, JSON Backup/Restore, custom domain, `/privacy`, `/rules`, Quick-Join QR, `/recap/:id` | `Q5` | 2 sessions |
| **V1-F: Play Store TWA (`M7`)** | `assetlinks.json`, 12-tester/14-day closed test, IARC listing, iOS install hint | V1-E + `>= 3` external groups | 3–4 wks calendar |

---

## 9. Locked V1 Decisions (Confirmed 27 Dec 2026)

1. **V1 Build Order:**
   1. **Profile Badge System** (Tarnished Brass & Enamel SVG medallions, 5 badges below).
   2. **Unified Always-Lobby & Mid-Game QR Join (`FB-26-2`)** — local-first lobby, atomic `POST /api/rooms/promote` with DO SQLite persistence, `{ t: 'claimSeat', playerId }`.
   3. **Crooked-Die `0`-sip wording fix (`P2-01`)** + **Smart 3D Battery-Saver Mode** (`frameloop="demand"` + `invalidate()`).
   4. **Round 50 / Round 100 Tavern Milestones** + **Visual Carved-Oak WhatsApp PNG Recap Card** (client-side Canvas + `navigator.share({ files })` with download fallback).
2. **Profile Badge System Spec:**
   - **5 Badges:** `unlucky-11` (*Unlucky / Pechvogel*: end turn with `11`, excluding throw-1 coward stops), `lucky-32` (*Lucky / Geluksvogel*: three `32`s in one turn), `witch-cauldron` (*Witch's Cauldron / Heksenketel*: `3` doubles `22–66` thrown by the Witch themselves in one game), `centurion-100` (*Centurion / 100 Slokken*: `100` sips in one game), `iron-witch` (*Iron Witch / IJzeren Heks*: stay Witch for `10` consecutive rounds in one game).
   - **Surfaces:** Profile Trophy Case (tap player), Online Lobby (`ProfileSpec.badges`), and Game History detail (badges earned in that game). Not shown on Scoreboard or 3D coasters.
   - **Progression:** One-time unlock with first-earned date; locked silhouettes show unlock requirements.
   - **Live feedback:** Non-blocking brass top banner + metallic chime.
   - **Persistence:** Permanent on local profile + synced with `HEX-XXXX` Cloudflare KV player record + retroactive scan of existing History bridged across local `Profile.id` and online KV `playerId`.
3. **Explicitly Deferred:**
   - **M4 Real-Dice Tracker** is skipped for now.
   - Stay on `hexxen.bjornhettema.workers.dev` while testing with friends.
4. **M7 Play Store Strategy Update:**
   - Replace Bubblewrap/TWA with **Capacitor** (`@capacitor/core` + `@capacitor/android`) wrapping `apps/web/dist` with native haptics/share plugins, due to 2026 Google Play policy rejections of TWA wrappers during closed-test production reviews.
5. **Agent Skills Setup:**
   - Refresh all 5 existing `.agents/skills/hexxen-*` skills to match the current codebase.
   - Add `.agents/skills/hexxen-badges-identity/SKILL.md`.
   - Install `threejs-aaa-vfx-builder`, `threejs-debug-profiler`, and `threejs-qa-release` from `majidmanzarpour/threejs-game-skills`.
6. **Follow-up Ops Note:**
   - Completed 28 Dec 2026: `FEEDBACK_ADMIN_VERIFIER` (salted 100,000-iteration PBKDF2-SHA256 verifier) is configured as a Cloudflare Worker secret, unlocking the production Feedback Inbox.

---

## 10. V1 Release Wave Status (Shipped 28 Dec 2026)

All 5 approved V1 workstreams are now implemented, tested, and pushed to `main`:
1. **Profile Badges `B1..B7` (`f935cb7`, `dcfbebb`):** `unlucky-11`, `lucky-32`, `witch-cauldron`, `centurion-100`, `iron-witch`, `high-roller` (3 consecutive completed rounds ending on `21`), and `need-glasses` (3 `invalidThrow` events in one round) — Tarnished Brass SVG medallions, Trophy Case (`X / 7`), `HEX-XXXX` KV sync, lobby strip, History detail section, and live toast + chime.
2. **Crooked-Die Rule Alignment (`P2-01`) & Smart 3D Battery-Saver (`ae0a7ca`):** aligned NL/EN `T7` wording in `apps/web/src/content/rules.ts` (`0` sips, free single-die rethrow) and switched `<Canvas>` to `frameloop="demand"` with `invalidate()` wake bridges across dice physics, camera, textures, and live relays.
3. **Unified Offline-First Table Lobby & Mid-Game QR Join (`FB-26-2`, `e777602`):** `PlayChoice.tsx` replaced with instant offline-first Table Lobby; atomic `POST /api/rooms/promote` (lobby or mid-game with replay validation); reusable `<QrCode />` and `<RoomInviteSheet />` in `GameMenu`/`OnlineHud`; `claimSeatId` seat claiming in `<InviteJoinSheet />` with immediate live handover to `'watch'`; verified offline-to-online handover in `tests/e2e/unified-lobby.mjs`.
4. **Round 50 & Round 100 Tavern Milestones (`3a9192d`):** `roundStarted` milestone toast + deduplicated `badgeChime`, warmer overhead lighting & hearth rim light at 100, cached static tarnished-brass `L · 50` / `C · 100` tabletop ring (`high`), 4-second reduced-motion-safe `HearthEmbers` burst (`high`), and History `.marathon-pill` badges.
5. **Visual Carved-Oak WhatsApp PNG Recap Card (`17fa55e`):** pure `buildRecapCardModel` + `1080×1350` Canvas renderer (`apps/web/src/lib/recapCard.ts`) with woodgrain, brass double-border/rivets, tabular stats, inline badge medallions, marathon seal, Web Share Level 2 file share with PNG download fallback, and verification in `tests/e2e/badges.mjs`.
6. **Verification:** 294 Vitest unit tests (131 engine, 47 room, 104 web, 12 worker) + 13 Playwright E2E suites + `npm run lint`, `npm run typecheck`, `npm run build`, and `npx wrangler deploy --dry-run`.
