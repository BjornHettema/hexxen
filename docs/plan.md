# Hexxen app: plan

Status: M0 + M1 klaar (10 dec 2026). Beslissingen uit de vragenronde met Bjorn.

## Waarom

Iemand is de dobbelstenen vergeten, of je wilt stats bijhouden. Hexxen op je telefoon:

1. **Digitaal:** realistische 3D-stenen op een gedeelde virtuele tavern-tafel.
2. **Tracker:** je gooit met echte stenen, de app rekent alles uit en houdt stats bij.

## Productbeslissingen

| Onderwerp | Keuze |
|-----------|-------|
| Platform | Web-app (PWA). Openen via link/QR, op beginscherm zetten, geen app store. |
| 3D | Echte physics. Stenen kunnen van tafel vallen of scheef liggen (= incapabelheid). |
| Apparaten | **Standaard: iedereen eigen telefoon**, live gesynct. Alternatief: 1 telefoon rondgeven. |
| Gooien | Swipen/flicken op het scherm (richting + kracht), plus een knop "Gooi". |
| Camera | **Stoel-modus** (jouw scherm kijkt vanaf jouw echte plek aan tafel) en **bovenaanzicht**. |
| Tafel-editor | Tafelvorm kiezen; spelerstippen naar hun echte plek slepen. Bepaalt camera's en beurtvolgorde. |
| Sfeer | Tavern, beetje D&D. Houten tafel, direct op het tafelblad gegooid (geen worp-bak). |
| Personaliseren | Elke speler kiest eigen stenen-stijl. Tafelkleur/-materiaal instelbaar. |
| Tracker-invoer | Schakelbaar: snel (eindscore per beurt) of uitgebreid (elke worp, beide stenen). Bij multi-device: ieder eigen worpen of 1 scorekeeper, kiezen per spel. Altijd undo. |
| Opslag | Lokaal op de telefoon met geschiedenis: vaste spelersprofielen, avonden terugkijken, export. |
| Taal | Nederlands + Engels. |
| v1-extra's | "Wie drinkt"-meldingen + slokteller, geluid + trillen, fair-play Heks-check, regels-scherm. |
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
- Input = acties (`addPlayer`, `leave`, `rejoin`, `setSeatOrder`, `startRound`, `throw` met optioneel `heldValue`, `invalidThrow`, `stop`). Output = nieuwe state + events (`drink`, `heksAppointed`, `roundEnded`, `fairPlayWarning`, …).
- State is puur data (serialiseerbaar): makkelijk te syncen, op te slaan en terug te spelen.
- Weet niets van 3D of netwerk. Krijgt alleen "worp = 4 en 2, geldig".

### 3D-tafel (`apps/web`)

- **react-three-fiber** + **drei** voor de scène, **Rapier** (via `@react-three/rapier`) voor physics.
- Tavern-tafel, stenen gaan direct over het tafelblad. Van tafel = ongeldig. Tafelvorm komt uit de tafel-editor.
- Swipe → impuls + spin op de stenen. Na stilstand: bovenste vlak uitlezen. Te scheef of van tafel → ongeldig.
- Stenen-stijlen per speler (hout, bot, metaal, kristal, obsidiaan, gegraveerd …). Tafelmateriaal/-kleur instelbaar.
- Camera: stoel-modus (camera op de stoelpositie van de stip, kijkt naar het midden van de tafel) en bovenaanzicht. Bij rondgeven schuift de camera naar de stoel van wie aan de beurt is.

### Multi-device (`apps/rooms`)

- Room met korte code + QR. Durable Object houdt de echte spelstate (engine draait daar).
- **Worp delen:** de telefoon van de werper rekent de physics uit en neemt de baan op (positie + rotatie per steen per frame). Stuurt baan + uitkomst naar de room. De room past de engine toe en stuurt door. Andere telefoons spelen de baan af vanuit hun eigen camera. Iedereen ziet dus exact dezelfde worp.
- Vertrouwen: vriendengroep, dus de werper is leidend voor de physics. Anti-cheat is geen doel.
- Herverbinden na scherm-uit: room stuurt volledige state opnieuw.

### Opslag (lokaal)

- IndexedDB: spelersprofielen (naam, kleur, stenen-stijl), tafels (vorm, stoelen), avonden (events-log).
- Stats worden uit de events-log berekend: slokken per reden, keren laagste, Heks-benoemingen en -rondes, 21's, 31's, 32-reeksen, lafheid, incapabel, gemiddelde score, dubbels.
- Export/import als JSON.

### Bekende beperkingen

- Trillen: werkt in Android-browsers; iPhone-Safari ondersteunt de Vibration API niet.
- Multi-device heeft internet nodig (mobiele data volstaat). 1-telefoon-modus en tracker werken offline.

## Roadmap

| Mijlpaal | Inhoud |
|----------|--------|
| **M0** | Repo, docs, engine-basis (score, rangorde, magische worpen). ✅ deze sessie |
| **M1** | Engine compleet: beurt/ronde-state machine, alle slok-events, Heks, fair play, in/uitloop. Volledige tests. ✅ 10 dec |
| **M2** | Web-schil: PWA, NL/EN, spelers, tafel-editor (vorm + stippen slepen), regels-scherm. |
| **M3** | 3D: tavern-tafel, Rapier-stenen, swipe + knop, vlak uitlezen, ongeldig detecteren, stoel/boven-camera, stenen-stijlen. Rondgeven speelbaar. Drink-meldingen, geluid, trillen. |
| **M4** | Tracker (snel + uitgebreid) + lokale stats en geschiedenis. |
| **M5** | Multi-device rooms op Cloudflare: QR-join, baan-replay, herverbinden. |
| **M6** | Polish: stats-schermen, meer stijlen, easter eggs. Later misschien: AR (Android), Play Store-versie. |

## Skills en tools per fase

| Fase | Skills |
|------|--------|
| Altijd bij code | `headroom`, `code-graph`, `engineering:code-review` |
| M1 engine | `engineering:testing-strategy` |
| M2–M3 UI/3D | `modern-web-guidance` (verplicht bij HTML/CSS/JS), `frontend-design`, `design-taste-frontend`, `ui-ux-pro-max`, `design-motion-principles`, `design:ux-copy` (NL/EN teksten), `design:accessibility-review` (contrast in donkere bar) |
| M4 stats | `dataviz` |
| M5 rooms | `engineering:system-design`, `engineering:architecture` (ADR voor sync); Cloudflare-plugin (durable-objects, wrangler, workers-best-practices) als die geïnstalleerd is |
| Docs | `engineering:documentation` |
| Werkwijze | `skill-creator`: maak een `hexxen-dev`-skill (setup, testen, push-workflow) zodra M1 staat |
