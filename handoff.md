# Handoff

_Laatst bijgewerkt: 10 dec 2026_

## Stand

- **M0 klaar:** repo, docs, CI (typecheck + tests op elke push/PR).
- **M1 klaar:** engine compleet in `packages/engine`, 92 tests groen.
  - `apply(state, action) → { state, events }`, `replay(actions)`, `createGame()`.
  - Acties: `addPlayer`, `leave`, `rejoin`, `setSeatOrder`, `startRound`, `throw` (met optioneel `heldValue`), `invalidThrow`, `stop`.
  - Events: worpen, slokken (`drink` met reden), Heks, beurt/ronde-einde, fair-play-waarschuwing, statuswijzigingen.
  - Stats-hulpjes: `sipsByPlayer`, `sipsByReason`.
  - Alle regelcodes uit `docs/regels-engine.md` hebben tests; een mutatiecheck (3 regels bewust kapotgemaakt) werd door de tests gevangen.
- Geen worp-bak meer in het ontwerp (besluit Bjorn 10 dec).

## Ontwerpkeuzes engine

- Puur en deterministisch: geen randomness. Ronde 1-starter komt van de app (`startRound({ starterId })`).
- Undo = actie-log zonder laatste actie opnieuw afspelen (`replay`).
- Ongeldige actie → `EngineError` met `code`; input-state blijft onaangeroerd.
- `joining`/`leaving`-status voor in- en uitloop midden in een ronde (R6/R7).

## Volgende stap: M2, web-schil

1. `apps/web`: Vite + React + TypeScript, PWA (vite-plugin-pwa), NL/EN i18n.
2. Spelersbeheer + lokale opslag (IndexedDB).
3. Tafel-editor: tafelvorm kiezen, spelerstippen rond de tafel slepen → `setSeatOrder` + stoelposities voor de camera.
4. Regels-scherm.
5. Eerst `modern-web-guidance` laden; daarna design-skills (zie `docs/plan.md`).

## Open vragen voor Bjorn

- Welke tafelvormen in v1? (rond, ovaal, rechthoek, vierkant?)
- Stenen-stijlen voor v1: welke 3–5?
