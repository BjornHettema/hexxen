# Handoff

_Laatst bijgewerkt: 10 dec 2026_

## Stand

- M0 klaar: repo, docs (`docs/spelregels.md`, `docs/regels-engine.md`, `docs/plan.md`), engine-basis met tests (score, rangorde, magische worpen, laagste score).
- CI: GitHub Actions draait tests + typecheck op elke push/PR.

## Volgende stap: M1, engine compleet

1. Types voor state, acties en events (`packages/engine/src/types.ts`).
2. Beurt-state machine: worpen tellen (T1–T6), vasthouden, 32, ongeldig, stoppen/lafheid.
3. Slok-events D1–D6, Heks H1–H3, ronde/volgorde R1–R7.
4. Test per regelcode, plus scenario-tests (hele rondes).

## Open vragen voor Bjorn

Zie tabel "Aannames" (A1–A4) in `docs/regels-engine.md`.
