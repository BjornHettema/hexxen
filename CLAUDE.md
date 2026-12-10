# CLAUDE.md: Hexxen

Lees bij elke sessie eerst `handoff.md`, en herschrijf die vóór je stopt.

## Wat is dit

Telefoon-app (PWA) voor het drankspel Hexxen: digitale 3D-stenen op een gedeelde tafel, plus een tracker-modus voor echte stenen. Zie `docs/plan.md`.

## Bron van waarheid

- **GitHub (`BjornHettema/hexxen`, branch `main`) is de enige bron van waarheid.** Elke sessie clonet vers.
- Spelregels: `docs/spelregels.md` (officieel, niet aanpassen zonder akkoord van Bjorn).
- Interpretaties: `docs/regels-engine.md`. Elke regelcode (S1, T2, D3, H1, R4, A1 …) heeft minstens één test in `packages/engine`. Verandert een regel: eerst dit document, dan test, dan code.

## Conventies

- **Geen comments in code.** Ook geen JSDoc. Bjorn leest de code niet; uitleg hoort in `docs/` of in de commit.
- **Alle code in het Engels**: identifiers, strings, foutmeldingen, testnamen, commit-berichten. Het spelbegrip "Heks" heet in code `witch`.
- **Nederlands alleen in UI-teksten**: de `nl`-vertaling in `apps/web/src/i18n/index.ts` en `apps/web/src/content/rules.ts`. Docs in `docs/` mogen Nederlands blijven.
- Regelcodes staan in testnamen (bv. `'D4: rolling 11 makes the thrower the witch'`), niet in comments.
- TypeScript strict. Engine is puur: geen DOM, geen netwerk, geen `Math.random` (randomness wordt van buiten aangeleverd).
- Engine-state is serialiseerbare data. Acties in, state + events uit.
- Teksten in de UI altijd via i18n (NL + EN), nooit hardcoded.
- Kleine commits, duidelijke boodschap.

## Checks vóór push

```bash
npm run typecheck
npm test
cd apps/web && npx vite build
```

## Live

https://hexxen.bjornhettema.workers.dev — Cloudflare Worker `hexxen` met static assets (`wrangler.jsonc`). Elke push naar `main` wordt automatisch gebouwd en gedeployd door Workers Builds. Build-logs lees je in het dashboard (Workers & Pages → hexxen → Deployments).

## Pushen vanuit een cloud-sessie

Credentials blijven niet bewaard tussen sessies. Bjorn plakt per sessie een fine-grained PAT (alleen repo `hexxen`; Contents + Workflows: read/write). Gebruik die alleen tijdelijk via `http.extraHeader`; nooit in git config, remote-URL of bestand schrijven. De GitHub-API is vanuit de sandbox geblokkeerd; git zelf werkt.

## Skills

Zie de tabel "Skills en tools per fase" in `docs/plan.md`. Altijd bij code: `headroom`, `code-graph`. Bij alle HTML/CSS/JS: eerst `modern-web-guidance`.

## Werkwijze met Bjorn

Stel tussendoor vragen bij keuzes die de speelervaring raken (hij geeft graag input onderweg). Korte, directe antwoorden.
