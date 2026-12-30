---
name: hexxen-qa-swarm
description: Orchestrates Hexxen's multi-agent development, UX critique, and adversarial red-team QA team during /swarm sessions. Activate whenever /swarm is used to audit, critique, fuzz, stress-test, or break Hexxen.
---

# Hexxen QA, Critique & Red-Team `/swarm` Skill

Use this playbook to coordinate a parallel development, UX critique, and adversarial "break-the-game" QA team for Hexxen via `/swarm`.

## Mission Modes

- **Mode A (Default — Audit, Break & Repro Suites Only):** Build permanent deterministic Vitest fuzzers (`< 2s`) and `tests/chaos/*.mjs` suites, gather `361×720` visual and canvas metrics, and produce `docs/qa-audit-report.md` — **zero** production app behavior changes.
- **Mode B (Opt-in — Audit + Fix Confirmed `S0`/`S1` Objective Bugs):** Only when Bjorn explicitly asks `/swarm` to fix bugs. `@lead-verifier` gates minimal patches for objective crashes, desyncs, or security flaws, while all `C1`–`C3` UX, gameplay, and balance critiques stay untouched in `docs/qa-audit-report.md` for Bjorn's decision.

## Non-Negotiable Guardrails (`AGENTS.md`)

- **Local-only targets:** Every fuzz, rate-limit, payload-overflow, and network-chaos attack runs strictly against isolated local `wrangler dev` instances (`127.0.0.1` via `BASE_URL=auto` or explicit ports `8791..8795` with temp `--persist-to` dirs) or in-memory Vitest. Never target `https://hexxen.bjornhettema.workers.dev` or production Cloudflare KV (`hexxen-players`).
- **Zero comments:** Zero `//`, `/* ... */`, or `/** ... */` comments anywhere under `apps/`, `packages/`, `tests/`, or `scripts/` — enforced by `npm run lint` (`scripts/check-conventions.mjs`).
- **Strict product authority:** Separate objective defects (`S0`–`S3`, each backed by a deterministic reproduction test) from product/UX/fun critiques (`C1`–`C3`). Never change gameplay rules, copy, or UX silently.
- **Disjoint file ownership:** Across `workspace: "share"` workers, every worker owns strictly non-overlapping test files so merges are clean.
- **Merge-Before-Kill:** `swarm(action: "kill")` permanently deletes a `share` or `branch` workspace. The Coordinator **must** merge/integrate verified work into the main working copy **before** killing any worker.

## References

- [worker-briefs.md](./references/worker-briefs.md) — Copy-ready public board `@mention` briefs for the Full 6-Worker + Verifier roster and the Lean 4-Worker roster.
- [rubric-and-report.md](./references/rubric-and-report.md) — Standardized 6-pillar scorecard, `S0`–`S3` vs. `C1`–`C3` rubrics, and `docs/qa-audit-report.md` template.

## Coordinator Execution Protocol

1. **Initialize Swarm UI:** Load the `swarm_pane` skill first, call `swarm(action: "title", title: "Hexxen QA & Red-Team Swarm")`, and keep Overview groups and the `361×720` screenshot timeline current.
2. **Pre-build once:** Run `npm run build:vite` in the main workspace before spawning `share` workers so `apps/web/dist` exists in every working copy.
3. **Spawn Wave 1 + Verifier:** Use the briefs in [worker-briefs.md](./references/worker-briefs.md):
   - Full roster (default): `@engine-fuzzer` (`share`), `@net-breaker` (`share`, port `8791`), `@physics-3d-profiler` (`share`, port `8792`), `@bar-ux-critic` (`inherit`, port `8793`), `@pwa-storage-auditor` (`share`, port `8794`), and `@lead-verifier` (`share`, port `8795`).
   - Lean roster (on request): `@core-red-team` (`share`, port `8791`), `@client-3d-pwa` (`share`, port `8792`), `@bar-ux-critic` (`inherit`, port `8793`), and `@lead-verifier` (`share`, port `8795`).
4. **Coordinate handoffs:** Route each specialist's repros, test diffs, and screenshot/JSON evidence paths to `@lead-verifier` via board `@mentions`. Idle workers sleep at zero token cost.
5. **Verify independently:** `@lead-verifier` applies/pulls each worker's test files, proves every claimed defect reproduces deterministically, and runs:
   - `npm run lint`
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   - `npx wrangler deploy --dry-run`
   - `npm run test:chaos`
   - `npm run test:e2e`
6. **Land before retiring:** Merge all `@lead-verifier`-approved test files into the main working copy, run a final `npm run lint && npm run typecheck && npm test && npm run test:chaos` check, compile `docs/qa-audit-report.md` from [rubric-and-report.md](./references/rubric-and-report.md), and **only then** `kill` finished workers.
7. **Report to Bjorn:** Deliver a concise, phone-friendly summary highlighting confirmed defects (`S0`–`S3`), top UX/fun critiques (`C1`–`C3`), the 6-pillar scorecard, and links to `docs/qa-audit-report.md` (updating `docs/roadmap.md` Inbox only if Bjorn asks).
