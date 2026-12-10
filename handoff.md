# Handoff

_Laatst bijgewerkt: 10 dec 2026 (avond)_

## Stand

- **M0 + M1 klaar:** engine compleet (`packages/engine`), 92 tests groen.
- **M2 grotendeels klaar:** `apps/web` is speelbaar op 1 telefoon, in 3D en met 3D uit.
  - Schermen: home, spelers (profielen), setup stap 1 (spelers) en stap 2 (tafel + stoelen slepen + opslaan), spel, instellingen, regels (NL/EN).
  - 3D: react-three-fiber + Rapier. Tafel rond/rechthoek, 3 stenen-stijlen (standard, casino, stone), stippen/cijfers, hand-worp (vasthouden → stenen naar vinger, swipe omhoog), camera naar de stenen, tikken = highlighten, Opnieuw/Stop, stoel- en bovenaanzicht.
  - Kwaliteit hoog/laag/3D uit. Scorebord met aan/uit-onderdelen, slokteller, meldingen (toasts met 4th-wall-pijl, grote animatie bij Heks en einde ronde), geluid (WebAudio) en trillen.
  - PWA: manifest + service worker (offline).
  - End-to-end getest in headless Chrome (setup → hele ronde → ronde 2 → menu), ook met 3D uit.
- Code-conventies aangescherpt (zie `CLAUDE.md`): geen comments, alles in het Engels, Nederlands alleen in UI-vertalingen. "Heks" heet in code `witch`.

- **Online:** https://hexxen.bjornhettema.workers.dev — Cloudflare Worker `hexxen` (static assets, config in `wrangler.jsonc`). Workers Builds bouwt en deployt automatisch bij elke push naar `main` (build: `npm run build`, deploy: `npx wrangler deploy`).

## Nog open in M2

1. Eerste test op een echte telefoon: swipe-gevoel, camerahoogte, grootte van de stenen in de hand.
2. Spelers toevoegen/afmelden tijdens het spel (engine kan het al, UI nog niet).

## Bekend

- 3D-bundel is groot (~1,9 MB gzip), vooral Rapier (wasm in de JS). Na de eerste keer staat alles in de cache. Later te verkleinen.
- In headless Chrome is de swipe te traag om te meten; daar testen we met de knop "Gooi".
- Scheve stenen worden opnieuw gegooid zonder slok (v1-afspraak).

## M3 multi-device: stand

**Op `main` (live):** server-kant.
- Engine: acties `skipTurn` en `quit` (regels R9, R10), 102 tests.
- `packages/room`: protocol + `RoomCore` (joinen, kleurcheck, gasten, tafel, start, wie mag gooien, skip, undo, kick, quit, einde), 15 tests.
- `apps/worker`: Worker-API (`POST /api/rooms`, `GET /api/rooms/:code`, WS `/api/rooms/:code/ws`) + Durable Object `Room` (hibernation, alarm na 12 uur).

**Op branch `m3-online` (nog niet op main):** client-kant.
- `store/online.ts`: WebSocket, clientId in IndexedDB, optimistisch dispatchen, snapshot-reconcile (anders volledige replay = resync), automatisch herverbinden, kamer onthouden en bij openen opnieuw joinen.
- `game/source.ts`: `GameSource` (lokaal of online); `GameScreen` werkt met beide.
- Schermen: `OnlineHome` (profiel kiezen, hosten, code invullen, `?room=CODE`-link), `Lobby` (QR, code, deel-link, spelers met badges/offline, gast toevoegen, kleur-al-bezet-kiezer, tafel/stoelen voor host, start).
- Spel online: fase `watch` (stenen van de werper in 3D vanaf je eigen stoel, met uitslag-kaartje), pass-scherm voor gasten, "jouw beurt"-melding + trillen, rondescherm met "wachten tot X start" (host: "start voor X"), hostmenu (overslaan, tafel en stoelen, kicken, einde spel), "spel verlaten" voor anderen, verbindingsbanner, einde/gekickt-scherm, melding "nieuwe speler: zet de stoel neer".
- Getest met wrangler dev + 2 headless browsers (host met gast + tweede telefoon): lobby, kleur bezet, start, 7 beurten over 2 rondes, popups op beide telefoons. Test-script: `/tmp/e2e/online.mjs` (niet in repo).

**Nog doen voor merge naar main:**
1. Lokale modus (1 telefoon) opnieuw testen na de refactor van `GameScreen` (round.mjs/shot.mjs).
2. Laatste stuk van de online test afmaken (menu, verlaten, einde spel).
3. Debug-`console.warn` voor resync eventueel weghalen.
4. Mergen naar `main` → Workers Builds deployt.

**Stap 2 (later):** live worp streamen, beter "reconnecting"-UI per speler, geschiedenis op elke telefoon.

## Volgende stap

Verder met de lijst "Nog doen voor merge" hierboven. Lokaal testen: `npx vite build apps/web` en dan `wrangler dev --port 8787` in de repo-root (serveert de build + API).
