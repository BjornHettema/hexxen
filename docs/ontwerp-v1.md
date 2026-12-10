# Ontwerp v1: zo moet het werken

Antwoorden uit de tweede vragenronde met Bjorn (10 dec 2026). Dit is de lat voor de eerste speelbare versie. Wijkt de bouw hiervan af, dan eerst overleggen.

## 1. Setup (spelers → tafel → stoelen)

1. **Spelers.** Profielen kiezen of nieuw maken. Met multi-device schuiven spelers aan via QR.
2. **Tafel.** Een opgeslagen tafel kiezen, of een nieuwe maken: **rond** of **rechthoek**, formaat met een **slider**. Om de tafel staan vierkante **stoelen**, één per speler, zodat je ziet of het formaat klopt.
3. **Stoelen slepen.** De **host** sleept elke stoel **vrij langs de tafelrand** naar de echte plek van die speler. Een pijl toont de speelrichting. De volgorde rond de tafel is de beurtvolgorde (engine R4).

- **Tafel opslaan** als vaste plek (naam, vorm, formaat, laatste stoelposities).
- **Snelstart:** zelfde tafel en spelers als vorige keer → "Zelfde als vorige keer?" en direct spelen.
- Bij multi-device plaatst **alleen de host** de stoelen.

## 2. Look

- v1: **alleen de tafel**, geen kamer of decor. Sfeer en omgeving komen later.
- **Realistisch** (echte materialen, schaduwen).
- **Kwaliteit-instelling:** hoog / laag / **3D uit** (alleen knoppen en cijfers). "3D uit" is ook de terugvaloptie voor oude telefoons.
- **Stenen-stijlen v1:**
  - **Standaard:** wit, zwarte ogen, afgeronde hoeken.
  - **Casino:** doorschijnend rood, witte ogen, scherpe hoeken.
  - **Steen (middeleeuws):** grijze steen, gebeitelde ogen, ruwe randen.
  - Meer stijlen later.
- **Ogen per speler instelbaar:** stippen of cijfers.
- **Profiel:** naam, kleur, stenen-stijl, ogen-variant.

## 3. Gooien

1. De stenen **zweven voor je** ("in je hand").
2. **Scherm vasthouden** → de stenen trekken magnetisch naar je vinger.
3. **Swipe omhoog** → de stenen vliegen naar de tafel.
4. Na de worp **zweeft de camera naar de stenen**; de ogen worden uitgelezen.
5. **Beslissen:**
   - Tik stenen aan om ze te **highlighten**.
   - **1 of 2 gehighlight** → knop **"Opnieuw"**. Eén steen gehighlight = alleen die opnieuw, de andere blijft liggen (= vasthouden, T4).
   - **Niets gehighlight** → dezelfde knop wordt **"Stop"**.
   - Vasthouden al gebruikt → je kunt alleen beide stenen kiezen.
   - Na je 1e worp (niet 21) staat er op de knop **"Stop (laf, +1 slok)"**.
   - Na de 3e getelde worp eindigt de beurt vanzelf.
6. De stenen komen **pas na je beslissing** terug in je hand.

- **Swipe-modus:** licht geholpen (standaard) en pure physics, te wisselen via dev-opties.
- **Van tafel = ongeldig:** de app meldt de slok en je gooit opnieuw.
- **Scheef liggen: niet in v1.** Komt later, samen met spullen op tafel (bierglazen bij elke stoel) waar stenen tegenaan kunnen vallen.

## 4. Camera

- Standen: **stoel-modus** (vanaf je eigen plek) en **bovenaanzicht**.
- **Multi-device, een ander gooit:** je kijkt vanaf je eigen stoel en zoomt in bij het uitlezen.
- **Rondgeven (1 telefoon):** scherm "Geef door aan X", daarna draait de camera naar de stoel van X.

## 5. Meldingen

- **Nieuwe Heks** en **einde ronde (laagste score):** speciale animatie op de telefoon van wie moet drinken.
- **De andere telefoons** krijgen een soortgelijke melding die **wijst naar de plek van die speler** (4th wall). De app weet waar iedereen zit en rekent de richting uit vanaf jouw stoel.
- Overige slokken (31, dubbel voor de Heks, laf, van tafel): kortere melding met namen, met dezelfde richting-pijl.
- Geluid + trillen (trillen werkt niet in iPhone-Safari).

## 6. Scorebord

- Onderdelen: **scores deze ronde**, **wie de Heks is** (hoed), **slokken totaal**, **worpen over** (+ of vasthouden nog kan).
- Elk onderdeel **aan/uit** in de instellingen.
- **Slokteller telt live mee**, maar is uit te zetten.

## 7. Tracker-modus (echte stenen)

- Invoer per worp **als getal**: één tik op een raster met de 21 mogelijke scores (21, 66 … 11). Daarnaast knoppen "van tafel" en "stop".
- Vasthouden is optioneel aan te vinken (alleen voor de stats).
- Altijd **undo**.

## 8. Planning en verwachting

- **Eerste test op je telefoon pas als 3D speelbaar is** (1 telefoon, rondgeven). Geen tussentijdse knoppen-versie om te testen.
- **Cloudflare:** Bjorn maakt een account aan; bij de eerste test koppelen we de repo eenmalig (Pages).
