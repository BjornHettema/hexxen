# Hexxen QA Evaluation Rubric & Report Template

Every `/swarm` audit concludes with a consolidated **`docs/qa-audit-report.md`** separating **Objective Defects** from **Product / UX Critiques**, written in concise plain English suitable for Bjorn to read on his phone.

## 6-Pillar Scorecard (1–10)

| Pillar | What 10/10 Means |
| :--- | :--- |
| **Rules Integrity** | Zero engine crashes, `replay()` === `apply()`, sip conservation, `T7` / `32` / `11` / `B1..B8` hold across 5,000+ fuzzed games. |
| **Multiplayer Resilience** | No desyncs or lost throws across Wi-Fi flaps, mid-turn QR promotes, host undos, forged tokens, or payload attacks. |
| **3D Feel & Battery/Perf** | Responsive throws across table sizes, readable dice/glasses, clean `frameloop="demand"` 0-FPS idle, healthy mobile budgets. |
| **Dark-Bar One-Handed UX** | `>= 48px` targets, crisp contrast in dim pubs, zero overlapping/clipped controls at `361×720` & `320×568`, clean Back handling. |
| **NL / EN Polish** | Natural bar phrasing, strict i18n parity, zero leaks, zero truncated Dutch labels. |
| **Offline / PWA Trust** | Clean cold airplane-mode boot, safe SW reload guards, resilient IndexedDB handling, crisp `1080×1350` recap PNG, zero-PII logs. |

## Classification Rubric

### Objective Defects (`S0`–`S3`) — Must Have Deterministic Repro
- **`S0` Blocker:** Data loss, crash, infinite reload loop, frozen game/canvas, auth bypass, or rule calculation producing wrong winner/drinks in normal play.
- **`S1` High:** State desync requiring manual reload, lost throw on brief disconnect, broken core button/sheet flow, or severe mobile clipping blocking an action.
- **`S2` Medium:** Rare edge-case bug, missing validation on crafted WS/IDB payload, inconsistent minor visual state, or non-zero idle frame leak.
- **`S3` Low:** Cosmetic glitch, minor contrast/alignment issue, or low-risk warning.

Required fields per defect: **ID**, **Severity**, **Area (`engine`/`room`/`worker`/`3d`/`ui`/`pwa`)**, **Location (`file:line`)**, **Expected vs. Observed**, **Exact Repro Command / Seed**, **Verified by `@lead-verifier` (`YES`/`NO`)**.

### Product / UX / Fun Critiques (`C1`–`C3`) — Bjorn Decides
- **`C1` High-Impact Feel:** Friction or missed delight affecting every bar session (e.g., onboarding speed, event-storm pacing, throw juice).
- **`C2` Bar Friction:** Annoyance under pub lighting, one-handed thumb reach, noisy room, or 8–12 player nights.
- **`C3` Polish Idea:** Nice-to-have refinement, copy polish, or future roadmap candidate.

Required fields per critique: **ID**, **Tier**, **Screen/Flow**, **Observation (with screenshot if available)**, **Concrete Options for Bjorn (A vs. B)**.

## `docs/qa-audit-report.md` Template

```markdown
# Hexxen QA, Critique & Red-Team Audit Report

Date: YYYY-MM-DD | Baseline Commit: `<sha>` | Mode: `A (Audit Only)` / `B (Audit + S0/S1 Fixes)`
Roster: `<Full 6+1 / Lean 4>` | Verifier Sign-Off: `<PASS / FAIL>`

## Executive Summary (Phone Read)
- 3–5 bullet headline takeaways (what held up, biggest surprises, release confidence).

## 6-Pillar Scorecard
| Pillar | Score (1–10) | Verified Evidence | Top Risk |
| :--- | ---: | :--- | :--- |

## Confirmed Objective Defects (`S0`–`S3`)
| ID | Sev | Area | Location | Summary | Repro | Verifier |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |

## Product, UX & Fun Critiques (`C1`–`C3` — Needs Bjorn's Call)
| ID | Tier | Screen / Flow | Observation | Options |
| :--- | :--- | :--- | :--- | :--- |

## Performance & Canvas Metrics (`361×720`)
- Bundle sizes, 3D draw calls/triangles/geometries/textures, `frameloop="demand"` idle FPS check, GPU/SwiftShader note.

## Test Suites Added & Verification Results
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npx wrangler deploy --dry-run`, `npm run test:chaos`, `npm run test:e2e`.

## Rejected / Non-Reproducible Claims
- Any worker claim that `@lead-verifier` could not reproduce, with reason.
```
