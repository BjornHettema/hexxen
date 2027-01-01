# Engine rules

How the app applies the [official rules](rules.md) in detail. Decisions come from the question round of 10 Dec 2026. **The engine (`packages/engine`) follows this document; every rule below gets a test.**

We use the codes (S1, T2, D3 ...) in tests.

## Score

- **S1** Score = highest die × 10 + lowest die. `6+2 = 62`, `3+5 = 53`, `3+3 = 33`.
- **S2** Doubles count as a plain number (no Mexxen 100 system).
- **S3** 21 is the highest score in the game.
- **S4** Ranking, high to low (21 possible scores):
  `21 > 66 > 65 > 64 > 63 > 62 > 61 > 55 > 54 > 53 > 52 > 51 > 44 > 43 > 42 > 41 > 33 > 32 > 31 > 22 > 11`
- **S5** Your **last** throw is your score, not your best.

## Throws in a turn

- **T1** At most 3 counted throws per turn. Each player has their own 3 throws (the first player does not set the maximum, unlike in Mexxen).
- **T2** A **32** does not count toward the limit (free extra throw), also on throw 3. No limit on the number of 32s. Stopping on a 32 is allowed; your score is then 32.
- **T3** An **invalid throw** (die off the table, or landing inside a beer glass) does not count: the thrower drinks 1 (D6) and throws again. A crooked/tilted die on the table is handled by **T7**; if off-table and crooked occur on the same roll, `invalidThrow` takes precedence.
- **T4** **Hold:** once per turn you may leave 1 die from your previous throw in place and throw only the other. Counts as a normal throw. Only possible from the second throw. Does not reset after a 32.
- **T5** **Stopping:**
  - after the 1st throw on 21: allowed, no penalty;
  - after the 1st valid throw on anything else: allowed, but cowardice (D2). A `32` does not count toward the 3-throw limit (**T2**), **but it does count as a valid roll toward the 2-roll minimum** — so `[32, stop]` is cowardice (only 1 valid roll), whereas `[32, X, stop]` (for any valid second roll `X`, including `32` or `54`) and `[41, 32, stop]` are free (`validThrows >= 2`). Invalid (**T3**) and crooked (**T7**) throws do not count as valid rolls;
  - after throw 2 or 3: free;
  - after the 3rd counted throw the turn is over.
- **T6** Throwing on after a 21 is allowed (dumb, but allowed).
- **T7** **Crooked die (`cockedThrow`):** a crooked/tilted die on the table costs **0 sips**, does **not** advance the throw counter (stays at 0/1/2), leaves any flat die fixed on the table, and allows a free rethrow of **only** the crooked die(s) without consuming **T4** Hold. If off-table (`invalidThrow`, +1 sip) and crooked occur on the same roll, `invalidThrow` (T3/D6) takes precedence.

## Sips

- **D1** **Lowest score** at the end of the round: 1 sip. Tie: all lowest players drink. If fewer than 2 players finished the round with a score (because everyone else was skipped or quit), nobody drinks for lowest score.
- **D2** **Cowardice:** stopping after only 1 valid throw on anything other than 21 = 1 sip (including `[32, stop]`, whereas `[32, X, stop]` has 2 valid throws and is free). If it also turns out to be the lowest score: 2 in total (cowardice + the normal lowest-score sip), not 3.
- **D3** **31** (on any valid throw, including intermediate throws): all other active players drink 1 sip.
- **D4** **11 = Witch** (on any valid throw):
  - the thrower becomes (or stays) Witch;
  - all active players toast: everyone drinks 1 sip, the Witch too;
  - there is **no** separate double-sip on top for that 11. So: the new Witch drinks 1, the old Witch drinks only the toast (direct handover), a Witch who throws 11 again drinks 1.
- **D5** **Double** (22, 33, 44, 55, 66) on any valid throw, by anyone (including the Witch, including via hold, including intermediate throws): the Witch drinks 1 sip, provided the Witch is active this round.
- **D6** **Incapable:** invalid throw (die off the table, or landing inside a beer glass) = thrower drinks 1 sip. There is no throwing tray: everything flat on the table is valid. A crooked/tilted die on the table costs 0 sips (**T7**).
- **D7** Magical effects (D3, D4, D5) apply on **every valid throw**, including intermediate throws, not only on your final score.

## Witch

- **H1** The Witch title carries over between rounds, until the next 11 is thrown.
- **H2** If the Witch is absent at the start of a round: their double-sips lapse for that round. The title stays, though leaving (`playerStatusChanged` to `absent`) resets the `iron-witch` consecutive-round streak (**B5**). Meanwhile, an 11 from an active player does appoint a new Witch.
- **H3** **Fair play:** if a Witch leaves while they have not yet been Witch for 3 rounds (the round of appointment counts), the app shows a warning to the table. No blocking. If the Witch throws 11 again themselves, the original appointment round counts. `roundsAsWitch` counts elapsed calendar rounds since appointment (including any rounds the Witch was absent).

## Rounds and order

- **R1** 1 game = 1 round. Each active player has 1 turn per round.
- **R2** Round 1: random starter (the app draws, or pick manually).
- **R3** Following rounds: the last player of the previous round starts, then the same direction. Example A-B-C-D → D-A-B-C (so D throws two turns in a row).
- **R4** The direction follows the seating order around the table (the player dots in the table editor).
- **R5** At least 2 active players are needed to start a round.
- **R6** **Joining:** a new player joins from the next round, at the place of their dot.
- **R7** **Leaving:** signing off takes effect from the next round; someone who signs off in the middle of a round still plays out that round.
- **R8** If the last player of the previous round is no longer playing, the next player in seating order starts.
- **R9** **Skip turn** (host, when a phone drops out): that player gets no score this round and does not count toward the lowest score. If fewer than 2 players finish with a score, nobody drinks for lowest score.
- **R10** **Quit playing** (by yourself, or kicked by the host): gone immediately, also from following rounds. During your own turn, that turn is skipped; not yet had your turn = no turn this round; already had it = your score still counts for lowest score (**D1**), but you do not receive mid-round drinks (**D3** 31, **D4** Witch toast, **D5** Witch double). A departing Witch gets the fair-play check (H3).

## Badges (Deterministic Event Achievements)

Badges are derived purely from `GameEvent[]` with zero randomness. A game only awards badges when at least 2 distinct players participate.

- **B1** (`unlucky-11` — Unlucky): `turnEnded` with `score === 11 && !coward` (excludes throw-1 coward stops).
- **B2** (`lucky-32` — Lucky): 3 or more `thrown` events with `score === 32` inside a single turn.
- **B3** (`witch-cauldron` — Witch's Cauldron): 3 or more `drink` events in one game with `reason === 'witchDouble'`, `causedBy !== null`, and `playerIds.includes(causedBy)` (doubles `22–66` thrown by the Witch themselves).
- **B4** (`centurion-100` — Centurion): cumulative sips `>= 100` for a player in one game.
- **B5** (`iron-witch` — Iron Witch): remain the active Witch for 10 consecutive completed rounds (`roundEnded.round - appointedInRound + 1 >= 10`, preserving `appointedInRound` when the Witch rolls `11` again themselves; cleared if the Witch leaves (`playerStatusChanged` to `absent`), quits, or another player rolls `11`).
- **B6** (`high-roller` — High Roller): end 3 consecutive completed rounds on `21` (`roundEnded` where the player's entry in `results` has `score === 21` for 3 consecutive `roundEnded` events; any `roundEnded` where the player finishes with `score !== 21` or is absent/skipped from `results` resets their streak to `0`).
- **B7** (`need-glasses` — Need Glasses?): 3 or more `invalidThrow` events by the same player inside a single round (reset on `roundStarted`).
- **B8** (`apprentice` — Apprentice): awarded to the selected or newly created player profile upon completing the interactive tutorial (not emitted by `earnedBadgeEvents` during regular games).
- **B9** (`daredevil` — Daredevil): throwing again in the same turn after rolling a `21` (**T6**). Awarded at the first `thrown`, `invalidThrow`, or `cockedThrow` event that follows a `thrown` event with `score === 21` by the same player, before that turn's `turnEnded`. At most once per player per game. A new turn resets it, so a `21` at the end of one turn never counts toward the next.

## Dice trust

- **S-3** Digital dice are rolled by the 3D physics on the thrower's own phone, and the room server accepts the reported faces after checking that each is an integer from 1 to 6. This is a deliberate choice (1 Jan 2027): Hexxen is played by friends at one bar table who can see each other, so the app relies on social trust instead of server-side dice. A modified phone could report any score. Do not move dice generation to the server.

## Open questions

None. (A1-A4 of 10 Dec are answered: no throwing tray; A2 → T5/D2, A3 → D7, A4 → R8.)
