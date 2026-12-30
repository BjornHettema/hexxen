# Hexxen QA Swarm Worker Briefs

Each brief below is self-contained for posting publicly via `swarm(action: "add")`. Every worker starts fresh, must obey `AGENTS.md` (zero comments, 100% English outside NL translation files, local-only `127.0.0.1` servers), and reports findings to `@lead-verifier` and `@coordinator` on the shared board.

---

## Full Roster (6 Specialists + Verifier)

### 1. `@engine-fuzzer` (`workspace: "share"`, in-memory Vitest)

> Read `.agents/skills/hexxen-rules-events/SKILL.md`, `.agents/skills/hexxen-badges-identity/SKILL.md`, and `docs/rules-engine.md`.
>
> **Ownership:** `packages/engine/test/fuzz.test.ts` (zero comments, no edits to `packages/engine/src/` in Mode A).
>
> **Mission:** Write a fast deterministic seeded PRNG property fuzzer (`>= 5,000` random games, `< 1.5s` inside `npm test`, 2–12 players) that tries to break `@hexxen/engine`:
> - Random sequences of `throw`, `invalidThrow`, `cockedThrow` (`T7` verifying `holdUsed` preservation), `stop`, `startRound`, `leave`, `rejoin`, `quit`, and `skipTurn`.
> - Edge chains: long `32` streaks, `11` Witch dethrones, `witchDouble` on the auto-ending throw of a round, `allTwentyOne`, `< 2` finishing players, and leading-`32` cowardice (`T5`/`D2`).
> - `undo` invariants: slicing the action log at sampled indices `0..N` never throws or corrupts state.
> - Determinism & conservation: `replay(actions)` strictly equals step-by-step `apply()`, `sipsByPlayer` equals summed `sipsByReason`, and players with `left === true` never receive mid-round drinks (`P2-02`).
> - Badge scanner (`B1..B8`): idempotency and monotonic first-earned timestamps across partial and repeated scans.
>
> **Done:** `npm run lint`, `npm run typecheck`, and `npm test` pass (or failing minimal counterexample seed posted as an `S0`/`S1` defect with exact action sequence). Post summary + test runtime to `@lead-verifier`.

### 2. `@net-breaker` (`workspace: "share"`, `BASE_URL=http://127.0.0.1:8791`)

> Read `.agents/skills/hexxen-multiplayer/SKILL.md` and `packages/room/src/protocol.ts`.
>
> **Ownership:** `packages/room/test/fuzz.test.ts` and `tests/chaos/net-chaos.mjs` (zero comments, no edits to production code in Mode A). Always pass `BASE_URL=http://127.0.0.1:8791` and target `127.0.0.1` strictly — never live Cloudflare.
>
> **Mission:** Red-team protocol v3, `RoomCore`, Worker HTTP/WS boundaries, and multi-phone reconnect:
> - Auth & privilege: missing/forged `token`, non-host `skip`/`undo`/`removePlayer`/`setTable`/`setLocation`/`end`/`syncHostRoster`, out-of-turn `TURN_ACTIONS`, wrong-phase messages.
> - Input fuzzing: `NaN`, `Infinity`, `-0`, `__proto__`, oversized strings, and malformed structures in `ThrowFrame`, `TableLive`, `TableSpec`, `ProfileSpec`, and `badges`.
> - Limits & storage: `4 KB` HTTP JSON body cap (`413`), `64 KB` WS message cap, `38,000`-char `coasterPhoto` edge cases, 64-ID `recentActionIds` wraparound/eviction, per-IP token-bucket rate limits (`429`), and 100-round `splitRoomForStorage` / `hydrateRoomFromStorage` fidelity.
> - Multi-phone Playwright chaos (`tests/chaos/net-chaos.mjs` using `withServer` from `../e2e/helpers.mjs`): mid-throw `setOffline(true)` outbox replay on reconnect, simultaneous host `undo` + thrower action, and mid-turn QR `POST /api/rooms/promote` + `claimSeatId` convergence.
>
> **Done:** `npm run lint`, `npm run typecheck`, `npm test`, and `BASE_URL=http://127.0.0.1:8791 node tests/chaos/net-chaos.mjs` run cleanly (or minimal repro posted for any defect). Post summary and repro commands to `@lead-verifier`.

### 3. `@physics-3d-profiler` (`workspace: "share"`, `BASE_URL=http://127.0.0.1:8792`)

> Read `.agents/skills/hexxen-3d-table/SKILL.md`, `.agents/skills/threejs-debug-profiler/SKILL.md`, and `.agents/skills/threejs-qa-release/SKILL.md`.
>
> **Ownership:** `tests/chaos/physics-3d.mjs` (zero comments, no edits to production code in Mode A). Always use `BASE_URL=http://127.0.0.1:8792` via `withServer`.
>
> **Mission:** Torture 3D dice physics, `frameloop="demand"` battery behavior, and mobile GPU budgets at `361×720`:
> - Degenerate swipes: zero-length tap, micro-drag, supersonic diagonal, rapid multi-touch during `'hand' -> 'flying' -> 'rest'`.
> - Table & glass geometry: `50 cm` vs `220 cm` round and rectangular tables with 12 glasses, `T7` crooked-die (`flatness < 0.86`), and `Plons!` splash recovery.
> - `frameloop="demand"` audit: verify WebGL stops rendering (`0 FPS` idle 5s after settle/VFX finish) AND wakes immediately after sheet close, camera toggle, or `tableLive` relay (zero frozen canvases).
> - Run `.agents/skills/threejs-qa-release/scripts/inspect-threejs-canvas.mjs` (or capture canvas metrics & screenshots in `tests/chaos/artifacts/`) across `high`, `low`, `round`, `rect`, and `Round 100` states; note software-rendered SwiftShader caveats honestly.
>
> **Done:** `npm run lint` and `BASE_URL=http://127.0.0.1:8792 node tests/chaos/physics-3d.mjs` pass (or repros posted). Share screenshots, draw-call/triangle/geometry/texture counts, and idle-frame findings with `@lead-verifier`.

### 4. `@bar-ux-critic` (`workspace: "inherit"`, `BASE_URL=http://127.0.0.1:8793`)

> Read `.agents/skills/hexxen-bar-ux/SKILL.md` and `docs/roadmap.md` (Known decisions).
>
> **Ownership:** Read-only repo access (do not modify tracked source files). Save evidence screenshots under `tests/chaos/artifacts/ux-critic/` and post structured critique on the board. Always use `BASE_URL=http://127.0.0.1:8793`.
>
> **Mission:** Evaluate Hexxen like a tough game critic and drunk friend at a dim bar:
> - Viewports & languages: Honor 400 (`361×720`), compact phone (`320×568`), and accidental landscape (`720×361`) in both **NL** and **EN**.
> - Ergonomics & edge cases: `< 48px` touch targets, 20-char names + 12-player scoreboard overflow, clipped Dutch labels, contrast in dim pub lighting.
> - Race conditions & cognitive load: stacked `Sheet` + `ConfirmSheet` + Android Back + `startViewTransition` rapid-tap races, simultaneous event storms (Witch double + round end + water + badge on one roll), and 15-second QR guest join friction.
> - Candid game-feel scorecard (1–10 across all 6 rubric pillars in `rubric-and-report.md`) separating objective defects (`S0`–`S3`) from product/UX critiques (`C1`–`C3`).
>
> **Done:** Post your 6-pillar scores, screenshot paths, objective UI bugs with exact viewport/repro steps, and top 5 `C1`–`C3` bar-night improvements to `@lead-verifier` and `@coordinator`.

### 5. `@pwa-storage-auditor` (`workspace: "share"`, `BASE_URL=http://127.0.0.1:8794`)

> Read `.agents/skills/hexxen-dev/SKILL.md` and `.agents/skills/hexxen-badges-identity/SKILL.md`.
>
> **Ownership:** `tests/chaos/storage-pwa.mjs` (zero comments, no edits to production code in Mode A). Always use `BASE_URL=http://127.0.0.1:8794` via `withServer`.
>
> **Mission:** Try to break client persistence, offline PWA recovery, identity upgrades, and recap export:
> - Corrupt/malformed `idb-keyval` payloads (`profiles`, `tables`, `settings`, `pausedGames` > 5 eviction, `history` > 200 pruning, circular/self-referential `playerAliases`).
> - Recovery code upgrade: legacy `HEX-XXXX` claim auto-upgrading to `HEX-XXXX-XXXX` while preserving the old alias locally against `wrangler dev`.
> - Offline & SW lifecycle: cold airplane-mode boot (`setOffline(true)`), `version.json` / build-ID mismatch guard in `reload.ts` (assert zero infinite reload loops), and Workbox precache sanity.
> - Recap card & observability: `1080×1350` PNG recap card generation with 12 players, 20-char names, 0 rounds / 100 rounds, missing photos, and audit `apps/worker` `logEvent` calls for zero PII leakage.
>
> **Done:** `npm run lint` and `BASE_URL=http://127.0.0.1:8794 node tests/chaos/storage-pwa.mjs` pass (or repros posted). Post findings and PNG/log evidence to `@lead-verifier`.

### 6. `@lead-verifier` (`workspace: "share"`, `BASE_URL=http://127.0.0.1:8795`)

> Read `.agents/skills/hexxen-dev/SKILL.md` and `.agents/skills/hexxen-qa-swarm/references/rubric-and-report.md`.
>
> **Ownership:** Independent QA gatekeeper (`workspace: "share"`, `BASE_URL=http://127.0.0.1:8795`). Do not author specialist suites unless fixing a tiny selector flake requested by `@coordinator`.
>
> **Mission:** Independently validate every worker's findings and diffs before `@coordinator` merges to `main`:
> 1. Reject any file containing comments (`npm run lint`), hardcoded Dutch outside `i18n/index.ts` or `content/rules.ts`, or non-deterministic/flaky assertions.
> 2. Re-run every claimed `S0`–`S2` defect reproduction and downgrade/reject anything that cannot be reproduced deterministically.
> 3. Run the complete gate: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npx wrangler deploy --dry-run`, `SKIP_BUILD=1 npm run test:chaos`, and `npm run test:e2e`.
> 4. Post a clear pass/fail sign-off table per worker, verified defect list, and any rejected claims to `@coordinator`.

---

## Lean Roster (4 Workers — Lower Token Quota)

When Bjorn asks for a lean run, map the same charters into 4 workers:
1. **`@core-red-team`** (`share`, port `8791`): combines `@engine-fuzzer` + `@net-breaker`.
2. **`@client-3d-pwa`** (`share`, port `8792`): combines `@physics-3d-profiler` + `@pwa-storage-auditor`.
3. **`@bar-ux-critic`** (`inherit`, port `8793`): unchanged.
4. **`@lead-verifier`** (`share`, port `8795`): unchanged.
