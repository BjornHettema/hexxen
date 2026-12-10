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

## Volgende stap: M2, eerste speelbare versie (1 telefoon, 3D)

Lees eerst **`docs/ontwerp-v1.md`**: daar staat precies hoe setup, gooien, camera, meldingen en scorebord moeten werken.

1. `apps/web`: Vite + React + TypeScript, PWA, NL/EN. Eerst `modern-web-guidance` laden.
2. Profielen (naam, kleur, stenen-stijl, ogen) + IndexedDB.
3. Setup: spelers → tafel (rond/rechthoek, formaat-slider, stoelen als vierkantjes, opslaan) → host sleept stoelen langs de rand → `setSeatOrder`.
4. 3D (react-three-fiber + Rapier): tafel, 3 stenen-stijlen, stippen/cijfers, hand-worp (vasthouden → magneet naar vinger, swipe omhoog), camera naar stenen, highlight → Opnieuw/Stop.
5. Kwaliteit hoog/laag/3D uit; scorebord met aan/uit-onderdelen; drink-meldingen; regels-scherm.
6. Online via Cloudflare Pages (Bjorn maakt account) → eerste test op telefoon.

## Open vragen voor Bjorn

Geen. Volgende keer: tussendoor laten zien hoe de stenen-stijlen en de worp aanvoelen (screenshots/korte video uit de sandbox) voordat alles af is.
