---
name: hexxen-rules-events
description: Implements Hexxen game rules, deterministic badge triggers (B1..B7), event-to-feedback routing, local vs online sound/popup gating, and NL/EN bar-phrasing parity.
---

# Hexxen Rules, Event Feed & Localization

## Rule-First Engine Workflow

1. **Specs first**: Update `docs/rules-engine.md` (`S1..S5`, `T1..T7`, `D1..D7`, `H1..H3`, `R1..R10`, `B1..B7`) before changing engine behavior. Never modify `docs/rules-source-nl.md` without Bjorn's explicit approval.
2. **Rule-coded tests second**: Add or update Vitest cases in `packages/engine/test/` (or `packages/room/test/`) with the rule code in the test description string (for example `'D4: rolling 11 makes the thrower the witch'` or `'B1: ending a turn on 11 unlocks unlucky-11'`), never in code comments.
3. **Pure engine third**: Implement rules in `packages/engine` (`apply`, `replay`, `scoreOf`, `rankValue`, `sipsByPlayer`, `earnedBadgeEvents`, `badgesByPlayer`, `BADGE_IDS`, `SCORES_HIGH_TO_LOW`). Keep `@hexxen/engine` 100% pure and deterministic (no DOM, no network, no `Math.random`).

## Key Rule Reminder (`T5` / `D2`)

- Rolling `32` awards a free throw **and** counts toward the 2-roll stop minimum: cowardice applies only when stopping with `turn.validThrows === 1 && turn.lastScore !== 21` (fixed in `FB-23-2`).
- Crooked die (`T7`, `cockedThrow`): `0` sips, silent minor toast, single-die free rethrow preserving `holdUsed`. Keep copy aligned between `apps/web/src/content/rules.ts` and `docs/rules-engine.md`.

## Event-to-Feedback Mapping (`eventFeed.ts`)

All `GameEvent` -> popup (`Big`), toast (`FeedToast`), and sound (`FeedSound`) translation lives in `feedFor` inside `apps/web/src/game/eventFeed.ts` and is unit-tested in `apps/web/test/eventFeed.test.ts`. Keep `apps/web/src/game/GameScreen.tsx` free of event-interpretation logic.

### Local-Only vs All-Phone Routing

- **`quiet` flag on `Big`**:
  - `11` (`witch`), `31` (`thirtyOne`), and round-end `lowest` / `everyone` set `quiet: true` unless the phone controls the relevant player (`opts.controls(...)` or `everyone`). `BigMoment` in `apps/web/src/game/Notifications.tsx` only plays `witchy()`, `party()`, and `drinkTune()` when `!big.quiet`.
- **Sounds (`FeedSound`)**:
  - `coin` (`freeThrow`, `32`): pushed only when `opts.controls(e.playerId)` is true.
  - `badgeChime` (newly unlocked badge in live play): pushed once per batch when any new unlocked badge toast is emitted.
  - `fanfare` (`thrown` with `score === 21`) and `slideWhistle` (`invalidThrow`): play on all phones.
- **Popups vs toasts**:
  - `roundStarted`: emits Round 50 / Round 100 tavern milestone toasts in `eventFeed.ts`.
  - `witchDouble`: `Big` (`kind: 'witchDouble'`) on the Witch's phone (`ownSingle(e.playerIds)`), and `FeedToast` (`kind: 'drink'`) on all other phones.
  - `coward` & `incapable` (`clumsy`): `Big` only when `ownSingle(e.playerIds)` is true; `FeedToast` elsewhere.
  - `badge`: non-blocking `.toast.badge` banner with Tarnished Brass medallion when `priorEvents` is passed and `!opts.hasBadge?.(playerId, badgeId)` (with `badgeChime` deduplicated once per batch).
  - `turnSkipped`, `playerQuit`, `playerAdded`: emitted as toasts only when `opts.online` is true.

### Wait Sync & Quiet Wake

- In `feedFor`, online `witch` and `lowest` big popups include `key: "${kind}:${base + i}"` and, for non-controlling phones, `waitFor: [...]`.
- `BigMoment` gives only the Witch / drinker a continue button (after the 1600ms burst delay); waiting phones show `WAIT_SECONDS = 10` countdown (`big.waitingFor`) and dismiss early when the `dismiss` relay arrives.
- In `GameScreen.tsx`, when `src.quiet` is true (reconnect/wake catch-up window), `feed.lastRound` still updates state, while sounds, toasts, and big popups are suppressed.

## NL + EN i18n Parity & Bar Phrasing

- Keep keys strictly identical between `nl` and `en` in `apps/web/src/i18n/index.ts` (enforced by `npm run lint`). Never hardcode UI text outside i18n; read strings via `useT()` or `translate()`.
- Keep `"Heks"` in Dutch UI copy and `witch` in all English code/identifiers/tests.
- **Bar phrasing rule**: Drink notices must use player names (`{name}` / `{names}`), never `"Jij"` — except `"Jij bent de Heks!"` (`big.witchYou`) and `"Jij gooide 31."` (`big.thirtyOneYou`).
