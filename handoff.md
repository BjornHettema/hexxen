# Handoff

_Laatst bijgewerkt: 10 dec 2026_

## Stand

- **M0 + M1 klaar:** engine compleet (`packages/engine`), 92 tests groen.
- **M2 grotendeels klaar:** `apps/web` is speelbaar op 1 telefoon, in 3D en met 3D uit.
  - Schermen: home, spelers (profielen), setup stap 1 (spelers) en stap 2 (tafel + stoelen slepen + opslaan), spel, instellingen, regels (NL/EN).
  - 3D: react-three-fiber + Rapier. Tafel rond/rechthoek, 3 stenen-stijlen (standard, casino, stone), stippen/cijfers, hand-worp (vasthouden → stenen naar vinger, swipe omhoog), camera naar de stenen, tikken = highlighten, Opnieuw/Stop, stoel- en bovenaanzicht.
  - Kwaliteit hoog/laag/3D uit. Scorebord met aan/uit-onderdelen, slokteller, meldingen (toasts met 4th-wall-pijl, grote animatie bij Heks en einde ronde), geluid (WebAudio) en trillen.
  - PWA: manifest + service worker (offline).
  - End-to-end getest in headless Chrome (setup → hele ronde → ronde 2 → menu), ook met 3D uit.
- Code-conventies aangescherpt (zie `CLAUDE.md`): geen comments, alles in het Engels, Nederlands alleen in UI-vertalingen. "Heks" heet in code `witch`.

## Nog open in M2

1. Online zetten via Cloudflare Pages (Bjorn maakt account, koppelt repo; build command `npm run build`, output `apps/web/dist`).
2. Eerste test op een echte telefoon: swipe-gevoel, camerahoogte, grootte van de stenen in de hand.
3. Spelers toevoegen/afmelden tijdens het spel (engine kan het al, UI nog niet).

## Bekend

- 3D-bundel is groot (~1,9 MB gzip), vooral Rapier (wasm in de JS). Na de eerste keer staat alles in de cache. Later te verkleinen.
- In headless Chrome is de swipe te traag om te meten; daar testen we met de knop "Gooi".
- Scheve stenen worden opnieuw gegooid zonder slok (v1-afspraak).

## Volgende stap

M2 afronden (deploy + telefoontest), dan M3: tracker (getal-invoer) + stats.
