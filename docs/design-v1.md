# Design v1: how it should work

Answers from the second question round with Bjorn (10 Dec 2026). This is the bar for the first playable version. If the build deviates from it, discuss first.

## 1. Setup (players → table → seats)

1. **Players.** Pick profiles or create new ones. With multi-device, players join via QR.
2. **Table.** Pick a saved table, or create a new one: **round** or **rectangle**, size set with a **slider**. Square **seats** stand around the table, one per player, so you can see whether the size fits.
3. **Drag seats.** The **host** drags each seat **freely along the table edge** to that player's real position. The numbers on the seats show the turn order (engine R4). Play direction is set with a small toggle with a clockwise turning arrow on one side and a counterclockwise one on the other.
4. **Table size** is set by dragging a gold handle on the table itself (round: the edge; rectangle: one corner for length and width together). No sliders, no cm.

- **Save table** as a fixed place (name, shape, size, last seat positions).
- **Quick start:** same table and players as last time → "Zelfde als vorige keer?" (Same as last time?) and play right away.
- With multi-device, **only the host** places the seats.

## 2. Look

- v1: **the table only**, no room or scenery. Atmosphere and surroundings come later.
- **Realistic** (real materials, shadows).
- **Quality setting:** high / low / **3D off** (only buttons and numbers). "3D off" is also the fallback for old phones.
- **Dice styles v1:**
  - **Standard:** white, black pips, rounded corners.
  - **Casino:** translucent red, white pips, sharp corners.
  - **Stone (medieval):** grey stone, chiseled pips, rough edges.
  - More styles later.
- **Pips per player configurable:** dots or numerals.
- **Profile:** name, color, dice style, pip variant.

## 3. Throwing

1. The dice **hover in front of you** ("in your hand").
2. **Hold the screen** → the dice are pulled magnetically toward your finger.
3. **Swipe up** → the dice fly to the table.
4. After the throw, **the camera floats to the dice**; the pips are read.
5. **Decide:** two buttons, **Houden** (Keep) and **Gooi opnieuw** (Throw again).
   - Default: the die you tap **stays in place** (hold, T4); the other one you throw again. Nothing tapped = both again.
   - The setting "Steen aantikken" (Tap a die) reverses this: tapped = throw again.
   - Hold already used → you always throw both dice.
   - After your 1st throw (not 21) the keep button shows a small red line **"+1 slok (laf)"** (+1 sip, coward). Keeping then shows a coward popup (chicken, cluck sound) with a Continue button.
   - The last player of a round sees **"laagste score!"** (lowest score) on the keep button when keeping would make them lowest; keeping then asks "Weet je het zeker?" (Are you sure?) first.
   - A 21 plays a fanfare and is circled on the scoreboard and round screen.
   - After the 3rd counted throw the turn ends automatically.
   - Highlight: a soft gold glow around the die.
6. The dice only return to your hand **after your decision**. When the turn ends (stop or 3rd throw), the dice stay on the table until the phone is passed on.

- **Swipe mode:** lightly assisted (default) and pure physics, switchable in dev options.
- **Off the table = invalid:** the app announces the sip and you throw again.
- **Tilted dice: not in v1.** Comes later, together with objects on the table (beer glasses at each seat) that dice can bump into.

## 4. Camera

- Modes: **seat mode** (from your own spot, eye level just behind the table edge; the hand always hovers above the edge) and **top view**. Throwing is always in seat mode: the camera locks to the seat until the dice land.
- After a throw the camera zooms out until both dice are in view.
- **Multi-device, someone else throws:** you watch from your own seat and zoom in when the pips are read.
- **Passing around (1 phone):** full-screen "Geef de telefoon aan X" (Give the phone to X), then the camera turns to X's seat.
- **End of round:** a separate full-screen round overview. The last player starts the next round and keeps the phone: no pass-around screen, throw right away.

## 5. Notifications

- **New Witch** (a witch raising a beer mug), **31** (everyone except the thrower drinks) and **end of round (lowest score):** full-screen popup. It does not go away by itself: after ~1.5 seconds a button "Proost!" (Cheers!) (or "Verder" (Continue)) appears, and the screen waits until someone presses it.
- **Edge glow** (changed 10 Dec, replaces the direction arrows): the drinker's phone glows on **all edges** in the drinker's colour; **the other phones** glow on **the edge facing the drinker** (4th wall). The app knows where everyone sits and calculates the direction from your seat.
- Other sips (31, double for the Witch, coward, off the table): shorter notification with names, with the same edge glow.
- **Off the table** (clumsy): big popup with Continue on the thrower's phone (toast elsewhere), slide-whistle sound on every phone.
- **Water reminder:** popup on every phone after every 5 rounds (setting: off / 3 / 5 / 10).
- **31:** "Alle anderen drinken!" (everyone else drinks) with its own happy tune.
- Sounds per popup: Witch eerie glide with cackle, lowest/full tie glass clink and glugs, 31 party tune, coward cluck, water drip.
- Sound + vibration: on throwing, tapping a die, dice landing, sips and big moments. Android via the Vibration API; iPhone (iOS 18+) via the haptic tick of a switch element. On iPhone this works reliably on touch; vibration on landing dice may not fire there.

## 6. Scoreboard

- Parts: **scores this round**, **who the Witch is** (hat), **total sips**, **throws left** (+ whether hold is still possible).
- Each part can be switched **on/off** in the settings, and the whole scoreboard can be hidden.
- With more than 3 players the board is compact: previous, current and next player, with a fold-out button for the full list. The current player is marked with a small ▶ arrow.
- Below the players, the **lowest score of the round so far** stays pinned, with who threw it.
- **Sip counter counts live**, but can be turned off.

## 7. Tracker mode (real dice)

- Input per throw **as a number**: one tap on a grid with the 21 possible scores (21, 66 ... 11). Next to it buttons "van tafel" (off the table) and "stop".
- Hold can optionally be ticked (for the stats only).
- Always **undo**.

## 8. Planning and expectations

- **First test on your phone only once 3D is playable** (1 phone, passing around). No interim buttons-only version to test.
- **Cloudflare:** Bjorn creates an account; at the first test we link the repo once (Pages).

## 9. End of game and history (added 10 Dec)

- The round screen has an **End game** button under "Start round N" (asks for confirmation). With several phones only the host sees it.
- After ending, the results are saved with date and time on the phone (with several phones: on every phone). **History** on the home screen lists past games; tapping one shows per player: sips, times lowest, Witch, 21s, cowardice. Results can be deleted.
