# AGENTS.md — Hexxen Always-On Rules

## Session Ritual
- Start: read `docs/roadmap.md` and `handoff.md` first.
- Respect **Inbox**: items marked "do not build until Bjorn says build" stay unbuilt until Bjorn approves.
- End: update `docs/roadmap.md` and `handoff.md` before pushing.

## Working with Bjorn
- Check **Known decisions** in `docs/roadmap.md` before changing behavior.
- Never guess on open gameplay or UX choices; ask short, direct questions.
- Keep replies short and direct. No code dumps unless asked.
- Phone-first (no PC assumed): Bjorn often operates from his Android phone without a PC. Never block on PC-only terminal instructions when a phone-friendly path exists (secure credential cards, Cloudflare MCP bindings, or mobile dashboard links), and never print or log secret values.

## Code Hygiene
- **ZERO comments** (`//`, `/* ... */`) and **ZERO JSDoc** (`/** ... */`) anywhere in code, tests, or scripts (including `.mjs`).
- TypeScript strict mode (`noUnusedLocals`, `noUnusedParameters` in `tsconfig.base.json`).

## Language & i18n
- 100% English in all code, identifiers, strings, error messages, tests, docs, and commits.
- Dutch is allowed **only** in `apps/web/src/i18n/index.ts` and `apps/web/src/content/rules.ts`.
- Game term `"Heks"` is always `witch` in code.
- All UI text must go through i18n (`useT()` / `translate()`), keeping `nl` and `en` keys in parity.

## Architecture & Rules
- `@hexxen/engine` is pure and deterministic: no DOM, no network, no `Math.random`; state + actions produce state + events.
- Rule-first workflow: update `docs/rules-engine.md` -> write rule-coded Vitest (`'D4: ...'`, never comments) -> implement in engine.
- Never edit `docs/rules-source-nl.md` without Bjorn's approval.
- Event -> popup/toast/sound mapping lives exclusively in `apps/web/src/game/eventFeed.ts` and is tested in `apps/web/test/eventFeed.test.ts` (keep `GameScreen` free of it).

## Verification & Push
- Run `npm run typecheck`, `npm test`, and `npm run build` before pushing; also run `npm run test:e2e` for UI, multiplayer, or engine changes.
- Make small, clear English commits and push to `origin main` (Workers Builds auto-deploys to `https://hexxen.bjornhettema.workers.dev`).
