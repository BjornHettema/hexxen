# Hexxen app: plan

Status: M0–M2 klaar (10 dec 2026). M3 multi-device stap 1 gebouwd: server live op `main`, client op branch `m3-online` (nog testen en mergen, zie `handoff.md`). Beslissingen uit de vragenrondes met Bjorn. **Details van de speelervaring: [`ontwerp-v1.md`](ontwerp-v1.md).**

## Waarom

Iemand is de dobbelstenen vergeten, of je wilt stats bijhouden. Hexxen op je telefoon:

1. **Digitaal:** realistische 3D-stenen op een gedeelde virtuele tavern-tafel.
2. **Tracker:** je gooit met echte stenen, de app rekent alles uit en houdt stats bij.

## Productbeslissingen

| Onderwerp | Keuze |
|-----------|-------|
| Platform | Web-app (PWA). Openen via link/QR, op beginscherm zetten, geen app store. |
| 3D | Echte physics. Stenen kunnen van tafel vallen (= incapabelheid). Scheef liggen komt later (met glazen op tafel). |
| Apparaten | **Standaard: iedereen eigen telefoon**, live gesynct. Alternatief: 1 telefoon rondgeven. |
| Gooien | Stenen zweven "in je hand"; vasthouden trekt ze naar je vinger, swipe omhoog gooit. Daarna stenen highlighten → "Opnieuw", of niets → "Stop". |
| Camera | **Stoel-modus** (jouw scherm kijkt vanaf jouw echte plek aan tafel) en **bovenaanzicht**. |
| Setup | Spelers → tafel (rond/rechthoek + formaat-slider, opslaan) → host sleept stoelen langs de rand. Bepaalt camera's en beurtvolgorde. |
| Sfeer | Tavern, beetje D&D. v1: alleen de tafel, realistisch; kwaliteit hoog/laag/3D uit. Omgeving later. Geen worp-bak. |
| Personaliseren | Per speler: kleur, stenen-stijl (v1: Standaard, Casino, Steen), ogen (stippen/cijfers). |
| Tracker-invoer | Per worp een getal tikken (raster met 21 scores). Schakelbaar snel/uitgebreid. Bij multi-device: ieder eigen worpen of 1 scorekeeper. Altijd undo. |
| Opslag | Lokaal op de telefoon met geschiedenis: vaste spelersprofielen, avonden terugkijken, export. |
| Taal | Nederlands + Engels. |
| v1-extra's | Drink-meldingen (animatie + 4th-wall-pijl naar de drinker), live slokteller (uit te zetten), scorebord met aan/uit-onderdelen, geluid + trillen, fair-play Heks-check, regels-scherm. |
| Repo | `BjornHettema/hexxen`, publiek. |
| Hosting | Cloudflare: Pages (app) + Worker met Durable Objects (rooms). |

## Architectuur

Monorepo met npm workspaces:

```
packages/engine   pure TypeScript, geen DOM. Alle spelregels. Gedeeld door app en server.
apps/web          Vite + React + TypeScript PWA. 3D-tafel, UI, tracker, stats.
apps/rooms        Cloudflare Worker + Durable Object per room (WebSockets).
```

### Engine (`packages/engine`)

- Volgt [`regels-engine.md`](regels-engine.md) regel voor regel, met tests per regelcode.
- State machine: spel → ronde → beurt → worp.
- Input = acties (`addPlayer`, `leave`, `rejoin`, `setSeatOrder`, `startRound`, `throw` met optioneel `heldValue`, `invalidThrow`, `stop`). Output = nieuwe state + events (`drink`, `witchAppointed`, `roundEnded`, `fairPlayWarning`, …).
- State is puur data (serialiseerbaar): makkelijk te syncen, op te slaan en terug te spelen.
- Weet niets van 3D of netwerk. Krijgt alleen "worp = 4 en 2, geldig".

### 3D-tafel (`apps/web`)

- **react-three-fiber** voor de scène, **Rapier** (via `@react-three/rapier`) voor physics. Stenen-texturen en hout worden met canvas gegenereerd (geen downloads, werkt offline).
- Tavern-tafel, stenen gaan direct over het tafelblad. Van tafel = ongeldig. Tafelvorm komt uit de tafel-editor.
- Swipe → impuls + spin op de stenen. Na stilstand: bovenste vlak uitlezen. Van tafel → ongeldig.
- Stenen-stijlen per speler: v1 Standaard, Casino, Steen (middeleeuws); later meer. Ogen: stippen of cijfers.
- Camera: stoel-modus (camera op de stoelpositie van de stip, kijkt naar het midden van de tafel) en bovenaanzicht. Bij rondgeven schuift de camera naar de stoel van wie aan de beurt is.

### Multi-device (`apps/rooms`)

- Room met korte code + QR. Durable Object houdt de echte spelstate (engine draait daar).
- **Worp delen:** de telefoon van de werper rekent de physics uit en neemt de baan op (positie + rotatie per steen per frame). Stuurt baan + uitkomst naar de room. De room past de engine toe en stuurt door. Andere telefoons spelen de baan af vanuit hun eigen camera. Iedereen ziet dus exact dezelfde worp.
- Vertrouwen: vriendengroep, dus de werper is leidend voor de physics. Anti-cheat is geen doel.
- Herverbinden na scherm-uit: room stuurt volledige state opnieuw.

### Opslag (lokaal)

- IndexedDB: spelersprofielen (naam, kleur, stenen-stijl, ogen), tafels (naam, vorm, formaat, stoelposities), avonden (events-log).
- Stats worden uit de events-log berekend: slokken per reden, keren laagste, Heks-benoemingen en -rondes, 21's, 31's, 32-reeksen, lafheid, incapabel, gemiddelde score, dubbels.
- Export/import als JSON.

### Bekende beperkingen

- Trillen: werkt in Android-browsers; iPhone-Safari ondersteunt de Vibration API niet.
- Multi-device heeft internet nodig (mobiele data volstaat). 1-telefoon-modus en tracker werken offline.

## Roadmap

| Mijlpaal | Inhoud |
|----------|--------|
| **M0** | Repo, docs, engine-basis (score, rangorde, magische worpen). ✅ 10 dec |
| **M1** | Engine compleet: beurt/ronde-state machine, alle slok-events, Heks, fair play, in/uitloop. Volledige tests. ✅ 10 dec |
| **M2** | **Eerste speelbare versie (1 telefoon, 3D).** Web-schil (PWA, NL/EN), profielen, setup (spelers → tafel → stoelen), tafels opslaan, 3D-tafel + 3 stenen-stijlen, hand-worp + highlight/opnieuw/stop, camera, kwaliteit hoog/laag/uit, scorebord, meldingen, regels-scherm. Daarna: online via Cloudflare Pages en **eerste test op telefoon**. |
| **M3** | Multi-device rooms op Cloudflare: QR-join, host plaatst stoelen, worp-replay, 4th-wall-meldingen tussen telefoons, herverbinden. (Naar voren gehaald op verzoek van Bjorn, 10 dec.) Stap 1 (rooms, lobby, gasten, synced spel, host-tools) gebouwd 10 dec; stap 2: live worp streamen, reconnect-UI, geschiedenis. |
| **M4** | Tracker (getal-invoer) + lokale stats en geschiedenis. |
| **M5** | Polish: omgeving/sfeer, meer stenen-stijlen, glazen op tafel + scheve stenen, easter eggs. Later misschien: AR (Android), Play Store-versie. |

## Skills en tools per fase

| Fase | Skills |
|------|--------|
| Altijd bij code | `headroom`, `code-graph`, `engineering:code-review` |
| M1 engine | `engineering:testing-strategy` |
| M2 UI/3D | `modern-web-guidance` (verplicht bij HTML/CSS/JS), `frontend-design`, `design-taste-frontend`, `ui-ux-pro-max`, `design-motion-principles`, `design:ux-copy` (NL/EN teksten), `design:accessibility-review` (contrast in donkere bar) |
| M4 stats | `dataviz` |
| M3 rooms | `engineering:system-design`, `engineering:architecture` (ADR voor sync); Cloudflare-plugin (geïnstalleerd: durable-objects, wrangler, workers-best-practices); ook voor Pages-deploy in M2 |
| Docs | `engineering:documentation` |
| Werkwijze | `skill-creator`: maak een `hexxen-dev`-skill (setup, testen, push-workflow) zodra M1 staat |
