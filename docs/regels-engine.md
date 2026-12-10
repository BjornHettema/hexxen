# Regels voor de engine

Hoe de app de [officiële spelregels](spelregels.md) precies uitvoert. Beslissingen komen uit de vragenronde van 10 dec 2026. **De engine (`packages/engine`) volgt dit document; elke regel hieronder krijgt een test.**

Codes (S1, T2, D3 …) gebruiken we in code-comments en tests.

## Score

- **S1** Score = hoogste steen × 10 + laagste steen. `6+2 = 62`, `3+5 = 53`, `3+3 = 33`.
- **S2** Dubbels tellen gewoon als getal (geen Mexxen-100-systeem).
- **S3** 21 is de hoogste score van het spel.
- **S4** Rangorde, hoog → laag (21 mogelijke scores):
  `21 > 66 > 65 > 64 > 63 > 62 > 61 > 55 > 54 > 53 > 52 > 51 > 44 > 43 > 42 > 41 > 33 > 32 > 31 > 22 > 11`
- **S5** De **laatste** worp is je score, niet de beste.

## Worpen in een beurt

- **T1** Maximaal 3 getelde worpen per beurt. Elke speler heeft eigen 3 worpen (de eerste speler bepaalt níét het maximum, anders dan bij Mexxen).
- **T2** Een **32** telt niet mee voor de limiet (gratis extra worp). Ook op worp 3. Geen limiet op het aantal 32's. Stoppen op 32 mag; dan is je score 32.
- **T3** Een **ongeldige worp** (steen van tafel, scheve steen) telt niet mee: werper drinkt 1 (D6) en gooit opnieuw.
- **T4** **Vasthouden:** 1× per beurt mag je 1 steen van je vorige worp laten liggen en alleen de andere gooien. Telt als een gewone worp. Kan pas vanaf de tweede worp. Reset niet na een 32.
- **T5** **Stoppen:**
  - na de 1e worp op 21: mag, zonder straf;
  - na de 1e worp op iets anders: mag, maar lafheid (D2). "1e worp" = je eerste geldige worp, ook als die een 32 was;
  - na worp 2 of 3: vrij;
  - na de 3e getelde worp is de beurt voorbij.
- **T6** Doorgooien na een 21 mag (dom, maar mag).

## Slokken

- **D1** **Laagste score** aan het einde van de ronde: 1 slok. Gelijkspel: alle laagsten drinken.
- **D2** **Lafheid:** stoppen na de 1e geldige worp op iets anders dan 21 = 1 slok. Geldt ook als die 1e worp een 32 was. Blijkt het ook de laagste score: totaal 2 (lafheid + de gewone laagste-slok), niet 3.
- **D3** **31** (bij elke geldige worp, ook tussenworpen): alle andere actieve spelers 1 slok.
- **D4** **11 = Heks** (bij elke geldige worp):
  - de werper wordt (of blijft) Heks;
  - alle actieve spelers toosten: ieder 1 slok, de Heks ook;
  - er komt **geen** losse dubbel-slok bij voor die 11. Dus: nieuwe Heks drinkt 1, oude Heks drinkt alleen de toost (directe overdracht), Heks die zelf weer 11 gooit drinkt 1.
- **D5** **Dubbel** (22, 33, 44, 55, 66) bij elke geldige worp, door wie dan ook (ook de Heks zelf, ook via vasthouden, ook tussenworpen): de Heks drinkt 1 slok, mits de Heks deze ronde actief is.
- **D6** **Incapabelheid:** ongeldige worp (steen van tafel, of scheef) = werper 1 slok. Er is geen worp-bak: alles op tafel is geldig.
- **D7** Magische effecten (D3, D4, D5) gelden bij **elke geldige worp**, ook tussenworpen, niet alleen bij je eindscore.

## Heks

- **H1** De Heks-titel blijft over rondes heen, tot de volgende geworpen 11.
- **H2** Is de Heks bij de start van een ronde afwezig: diens dubbel-slokken vervallen die ronde. De titel blijft. Een 11 van een actieve speler benoemt intussen wel een nieuwe Heks.
- **H3** **Fair play:** meldt een Heks zich af terwijl die nog geen 3 rondes Heks was (de benoemingsronde telt mee), dan toont de app een waarschuwing aan de tafel. Geen blokkade. Gooit de Heks zelf opnieuw 11, dan telt de oorspronkelijke benoemingsronde.

## Rondes en volgorde

- **R1** 1 spel = 1 ronde. Elke actieve speler heeft 1 beurt per ronde.
- **R2** Ronde 1: willekeurige starter (app loot, of handmatig kiezen).
- **R3** Volgende rondes: de laatste speler van de vorige ronde begint, daarna dezelfde richting. Voorbeeld A-B-C-D → D-A-B-C (D gooit dus twee beurten achter elkaar).
- **R4** De richting volgt de stoelvolgorde rond de tafel (de spelerstippen in de tafel-editor).
- **R5** Minimaal 2 actieve spelers om een ronde te starten.
- **R6** **Inloop:** een nieuwe speler doet mee vanaf de volgende ronde, op de plek van zijn stip.
- **R7** **Uitloop:** afmelden geldt vanaf de volgende ronde; wie zich midden in een ronde afmeldt, speelt die ronde nog uit.
- **R8** Doet de laatste speler van de vorige ronde niet meer mee, dan begint de eerstvolgende speler in de stoelvolgorde.
- **R9** **Beurt overslaan** (host, bij een weggevallen telefoon): die speler krijgt deze ronde geen score en telt niet mee voor de laagste score. Slaat iedereen over, dan drinkt niemand.
- **R10** **Stoppen met spelen** (zelf, of gekickt door de host): direct weg, ook uit volgende rondes. Tijdens je eigen beurt wordt die overgeslagen; nog niet geweest = deze ronde niet meer aan de beurt; al geweest = je score telt nog mee. Een vertrekkende Heks krijgt de fair-play-check (H3).

## Open vragen

Geen. (A1–A4 van 10 dec zijn beantwoord: geen worp-bak; A2 → T5/D2, A3 → D7, A4 → R8.)
