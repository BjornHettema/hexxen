# Hexxen V1 Research Dossier

## 1. Executive Overview & Research Scope

This dossier synthesizes live codebase findings, industry party-game design research, modern web platform capabilities, Cloudflare architecture constraints, mobile WebGL performance benchmarks, 2026 app-store realities, and AI agent skill ecosystems to guide Hexxen's V1 build.

**Areas covered:**
- **Profile Badge System:** Trophy craft (Untappd), tactile unlock "juice" (Balatro), exact pure-engine rules, and the critical local-to-online identity bridge.
- **Unified Always-Lobby & Mid-Game Phone Join (`FB-26-2`):** Frictionless QR seat-claiming (Jackbox / AirConsole) and Cloudflare Durable Object hibernation safety.
- **Tavern Atmosphere, "Juice" & Mobile Endurance:** Procedural Web Audio synthesis, Round 50/100 candlelit progression, `frameloop="demand"` battery savings, and Rapier WASM bundle realities.
- **Connected High-ROI Opportunities:** Zero-server WhatsApp PNG recap cards, end-of-night superlatives, `"Proost!"` clink, iOS Safari home-screen guidance, JSON backup/restore, and a major **Capacitor vs TWA** finding for future Google Play distribution.
- **AI Agent Skills & Workflow Upgrades:** Refreshing Hexxen's 5 outdated project skills, adding a dedicated Badges & Identity skill, and evaluating open-source Antigravity-compatible 3D skills.

> [!NOTE]
> Visual craft recommendations below incorporate guidance from **Modern Web Guidance** — specifically `visually-texture-content` (CSS `mask-image` weathered patina textures, Baseline Widely Available since Dec 2023) and `icons` (inline SVG symbol tokens with CSS custom properties and `>= 3:1` contrast).

---

## 2. Deep Dive 1: Profile Badge System

### Design Inspiration
- **Untappd (Badge Craft & Social Meaning):** Crisp, custom vector artwork (zero stock emojis), witty bar-story flavor text, clean silhouette-vs-unlocked trophy cases, and quiet visibility among friends in the lobby and post-game summary.
- **Balatro (Tactile "Juice Stack"):** Memorable rare moments without slowing down table pacing — a rising metallic chime, a subtle foil light sweep across the medallion, and a crisp non-blocking banner celebrating the achievement while play keeps moving.

### Visual Craft: Tarnished Brass & Enamel Medallions
- Build a dedicated 5-medallion vector set in `apps/web/src/components/BadgeIcons.tsx` matching Hexxen's carved-oak tavern aesthetic.
- **Layered materials with zero WebGL cost:** Combine SVG linear gradients (aged brass rim + warm dark enamel center) with CSS `mask-image` patina/grunge weathering so badges feel forged and tactile in dim pub lighting.
- **Foil shimmer micro-animation:** On newly unlocked medallions, run a brief diagonal brushed-metal highlight sweep, strictly disabled under `@media (prefers-reduced-motion: reduce)`.
- **Locked state:** Engraved dark-oak coin silhouette with a clear one-line unlock requirement directly underneath so players always know what to chase next.

### The 5 Locked-In Badges & Pure-Engine Triggers

All badge evaluation runs purely over existing `@hexxen/engine` events — zero new dice rules, zero randomness, 100% deterministic and retroactively scannable from saved History.

| Badge ID | Display Name (EN / NL) | Exact Engine Event Trigger (`packages/engine/src/game.ts`) | Edge Cases & Notes |
| --- | --- | --- | --- |
| `unlucky-11` | **Unlucky** / *Pechvogel* | `turnEnded` with `score === 11 && !coward` | Excludes deliberate throw-1 chicken-outs (`coward: true`). |
| `lucky-32` | **Lucky** / *Geluksvogel* | `3+` `thrown` events with `score === 32` between `turnStarted` and `turnEnded` | Must happen inside a single turn. |
| `witch-cauldron` | **Witch's Cauldron** / *Heksenketel* | `3+` `drink` events in one game where `reason === 'witchDouble'`, `e.playerIds.includes(id)`, and `e.causedBy === id` | Counts only doubles (`22–66`) thrown by the Witch themselves. |
| `centurion-100` | **Centurion** / *100 Slokken* | `sipsByPlayer(events)[id] >= 100` in one game | Cumulative across the entire game. |
| `iron-witch` | **Iron Witch** / *IJzeren Heks* | Active `witch` + `appointedInRound` span reaching `roundEnded.round - appointedInRound + 1 >= 10` | Engine preserves `appointedInRound` when the Witch rolls `11` again themselves (`game.ts:222`). |

### Critical Technical Catch: Profile-to-History Identity Bridge

> [!IMPORTANT]
> Local games and online games currently store **different** `HistoryPlayer.profileId` identifiers. Skipping this bridge would silently miss half a player's earned badges during retroactive scans.

- **Local games** save `HistoryPlayer.profileId = Profile.id` (`game/source.ts`).
- **Online games** save `HistoryPlayer.profileId = identity.playerId` — the phone-wide Cloudflare KV UUID (`OnlineHome.tsx`, `InviteJoinSheet.tsx`).
- **Required resolution chain:** When computing or retroactively scanning badges for a local `Profile`, bridge:
  1. `profile:${Profile.id}`
  2. Linked online identity (`onlineProfileId === Profile.id` → `profile:${kvPlayerId}`)
  3. Recorded `playerAliases`
  4. Unambiguous `name:${normalizeName(Profile.name)}` fallback
- **Persistence & Lobby Sync:** Store unlocked badge IDs + first-earned timestamps (`earnedAt`) permanently on the profile and sync them to the player's existing `HEX-XXXX` Cloudflare KV record (still zero login). Broadcast earned badges to friends in the online lobby via `ProfileSpec.badges`.

### Visibility, Progression & Anti-Cheese Rules
- **Where badges appear:** Profile Trophy Case (tap a player), Online Lobby (friends see your medallions), and Game History summary (badges earned in that match). Intentionally **not** on the compact in-game Scoreboard or 3D coasters.
- **Progression:** One-time unlock only (locked silhouette or unlocked medallion with date first earned).
- **Live moment:** Quick, non-blocking brass banner/toast at the top of the screen (2.5–3 seconds) with a subtle metallic chime — never interrupts a dice roll.
- **Anti-cheese:** Only award in real multi-player games (2+ players), permanently stamped once unlocked.

---

## 3. Deep Dive 2: Unified Always-Lobby & Mid-Game Phone Join (`FB-26-2`)

### Design Inspiration
- **Jackbox Games & AirConsole:** Zero-install, scan-a-QR-and-claim-your-seat simplicity. Players should never have to decide between "Local" and "Online" before knowing who else wants to pull out their phone.

### Architecture Flow

```mermaid
flowchart LR
  Home["Home: Single Play Button"] --> LocalLobby["Local-First Lobby (100% Offline)"]
  LocalLobby --> PlayLocal["Play on One Phone"]
  LocalLobby --> InvitePre["Tap Invite Phones"]
  PlayLocal --> InviteMid["Mid-Game Invite Phones"]
  InvitePre --> Promote["POST /api/rooms/promote"]
  InviteMid --> Promote
  Promote --> DO["Durable Object (Atomic SQLite Write)"]
  DO --> QR["Friend Scans QR or Opens Link"]
  QR --> Choice{"Select Seat"}
  Choice --> Claim["claimSeat (Take Existing Seat)"]
  Choice --> NewPlayer["Join as New Player"]
```

### Engineering Safeguards
- **Durable Object Hibernation Persistence:** Cloudflare DO WebSocket Hibernation evicts in-memory state after ~10 seconds of idle time. `POST /api/rooms/promote` must atomically persist the entire promoted room (table settings, players, action log, tokens, coasters) into **DO SQLite storage** before returning the room code.
- **Offline-first guarantee:** Opening the lobby and playing locally triggers **zero** Worker requests. If a host taps `Invite phones` with no signal, show a clear, friendly inline banner without disturbing the game.
- **Seat-claim safety:** Only unclaimed local seats can be claimed via `{ t: 'claimSeat', playerId }`. The host phone remains the authoritative fallback if a guest's battery dies or disconnects.
- **Silent snapshot catch-up:** When a friend joins mid-game, sync the current state cleanly without re-firing past drink popups, sounds, or vibration alerts.

---

## 4. Deep Dive 3: Tavern Atmosphere, "Juice" & Mobile 3D Endurance

### Balatro-Inspired "Juice Stack" (Tuned for Dim Pubs)
- **Zero-asset procedural audio:** Keep Hexxen's tiny download footprint by generating celebratory chimes, rising-pitch streak tones (on consecutive `32`s), wooden knocks, and crystal glass clinks directly through the existing Web Audio master bus — zero MP3/WAV downloads.
- **Proportional celebration:** Quiet rolls stay fast and grounded; rare events (triple `32`, Witch turnover, badge unlock, Round 50/100) get crisp layered audio + subtle metallic sheen so the night feels alive without turning noisy or slow.

### Round 50 & Round 100 Tavern Milestones
- **Round 50 ("Half a century at the oak"):** Subtle shift to warmer candlelit lighting + brief engraved toast banner.
- **Round 100:** Deep amber hearth glow + lightweight `InstancedMesh` rising embers (automatically gated off on low-quality tiers and `prefers-reduced-motion: reduce`).

### Mobile Battery & Bundle Findings

| Area | Current State | Research Finding | Recommendation |
| --- | --- | --- | --- |
| **3D Idle GPU Drain** | Rapier physics pauses when dice settle, but Three.js still renders frames continuously | R3F `frameloop="demand"` + `invalidate()` renders only when dice move, camera shifts, or glow pulses | **High-value V1 win** — dramatically cuts phone heat & battery use during 60+ round nights |
| **Physics WASM Payload** | `@react-three/rapier` v2.2.0 inlines `@dimforge/rapier3d-compat` (~762 KB gzip base64) | Switching to external `@dimforge/rapier3d` `.wasm` requires `vite-plugin-wasm` plus custom Vitest mocking | **Defer past V1** unless cold-start load speed becomes a real complaint from friends |

---

## 5. Connected "Hidden Gem" Opportunities

Beyond the locked-in V1 items, research uncovered six tightly connected features and strategic warnings worth considering:

| Opportunity | Player Delight / Strategic Value | Relative Effort | Recommendation |
| --- | --- | --- | --- |
| **Visual Carved-Oak WhatsApp Recap Card (PNG)** | Client-side Canvas renders a shareable tavern scoreboard + badges earned and hands it directly to WhatsApp via `navigator.share({ files })` (native on Android Chrome 128+ & iOS Safari 12.1+, zero server cost, automatic download fallback). Huge organic word-of-mouth driver. | Medium | **Add to V1** |
| **End-of-Night Tavern Superlatives** | Computed purely from existing match events (*Most Cursed*, *Ice Cold*, *Double Trouble*, *Sponge of the Night*) — zero extra rules, printed on the recap screen & PNG share card (inspired by *Team Awards* / *Jackbox*). | Small | **Add to V1** |
| **Interactive `"Proost!"` Beer-Glass Clink** | Optional tap-to-toast button on drink popups / end screen triggering a synthesized glass clink + short haptic tap across connected phones. | Small | **Optional V1 Bonus** |
| **iOS Safari Guided Add-to-Home-Screen Tip** | Safari has no auto-install prompt and requires Home Screen installation for fullscreen bar ergonomics (and future Web Push). One dismissible 2-step hint after a player's first completed game. | Small | **Optional V1 Bonus** |
| **JSON Backup & Restore in Settings** | Export/import profiles, history, and badges for players switching devices independently of `HEX-XXXX`. | Small–Medium | **Post-V1 / Safety Net** |
| **Capacitor vs TWA Strategy (Future Play Store `M7`)** | **Critical 2026 policy shift:** see warning alert below. | Strategic | **Lock into `M7` notes now** |

> [!WARNING]
> **2026 Google Play Store Warning (TWA vs Capacitor):** Personal developer accounts must pass a mandatory **12 testers / 14 days** closed test, and TWA wrappers (Bubblewrap / PWABuilder) are frequently rejected at production access for *"limited functionality / website wrapper"*. Wrapping `apps/web/dist` with **Capacitor** (`@capacitor/core` + `@capacitor/android`) and native haptics/push/share plugins carries a much higher approval rate while reusing 100% of our existing web app.

---

## 6. Useful AI Agent Skills & Workflow Upgrades

### 1. Refresh Our 5 Outdated Project Skills (`.agents/skills/hexxen-*`)
A quick audit shows our existing skills contain pre-Wave-4 details that can silently mislead future work:
- Outdated constants (`ROOM_TTL_MS = 12h`, `~30 Hz` throw streaming instead of our shipped `52 ms` Hermite interpolation).
- Legacy file references (such as old `WitchArt.tsx` and pre-M6.5 dialogs).
- Missing `npm run lint` in the verification workflow.

Refreshing all 5 (`hexxen-3d-table`, `hexxen-bar-ux`, `hexxen-dev`, `hexxen-multiplayer`, `hexxen-rules-events`) guarantees accurate guidance on every upcoming PR.

### 2. Create One New Focused Project Skill
- **`hexxen-badges-identity`:** Documents the Profile-to-History identity bridge, `HEX-XXXX` KV badge schema, SVG Tarnished Brass medallion tokens, anti-cheese rules, and exact event triggers so adding Badge #6–#20 later stays effortless and bug-free.

### 3. External & Built-In Skills to Leverage
| Skill / Source | Why It Helps Hexxen | Fit |
| --- | --- | --- |
| **`majidmanzarpour/threejs-game-skills`** (MIT, 4k stars, native Antigravity `.agents/skills` support) | Specifically `threejs-aaa-vfx-builder` (NaN-safe Round 100 embers & warm lighting), `threejs-debug-profiler` (mobile draw-call/frame budgets), and `threejs-qa-release` (`inspect-threejs-canvas.mjs` visual 3D check). | High value before Round 50/100 visuals |
| **`modern-web-guidance`** (Already installed) | Keeps SVG icons, CSS `mask-image` textures, dialogs, contrast, and responsive layouts on modern Baseline web standards. | Use on every UI task |
| **`durable-objects`** & **`workers-profiling`** (Already installed) | Validates SQLite hibernation safety during `POST /api/rooms/promote` and monitors Worker/DO CPU usage. | Use during `FB-26-2` |
| **`web-perf`** (Already installed) | Audits mobile loading, CWV, and frame smoothness after adding `frameloop="demand"`. | Use during V1 polish |

---

## 7. Recommended V1 Build Order

1. **Skill Refresh (Quick Foundation):** Bring the 5 existing `.agents/skills/hexxen-*` skills up to date (and optionally install selected `threejs-game-skills`).
2. **Profile Badge System (Locked In):** Engine evaluator + identity bridge + `HEX-XXXX` KV sync + `ProfileSpec.badges` lobby broadcast + Tarnished Brass SVG medallions + live top banner + `hexxen-badges-identity` skill.
3. **Quick Polish Wins:** Crooked-Die `0`-sip wording fix (`P2-01`) + optional **3D `frameloop="demand"` battery saver**.
4. **Unified Always-Lobby & Mid-Game QR Join (`FB-26-2`):** Local-first lobby, atomic `POST /api/rooms/promote` with DO SQLite persistence, and `{ t: 'claimSeat' }` QR drop-in.
5. **Atmosphere & Viral Shareability:** Round 50/100 candlelit milestones (+ any selected bonuses like **Visual WhatsApp PNG Recap Card**, **Tavern Superlatives**, **Balatro-style juice**, `"Proost!"` clink, or iOS home-screen hint).
