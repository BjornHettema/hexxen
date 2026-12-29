# CLAUDE.md: Hexxen

At the start of every session, read `docs/roadmap.md` (what to build next) and `handoff.md` (what was done, in detail). Update both before you stop.

## What this is

Phone app (PWA) for the drinking game Hexxen: digital 3D dice on a shared table. See `docs/plan.md`.

## Source of truth

- **GitHub (`BjornHettema/hexxen`, branch `main`) is the only source of truth.** Every session clones fresh.
- Rules: `docs/rules.md` (English translation of the rules card).
- `docs/rules-source-nl.md` is the original rules card. Do not change it without Bjorn's approval.
- Interpretations: `docs/rules-engine.md`. Every rule code (S1, T2, D3, H1, R4, A1 ...) has at least one test in `packages/engine`. When a rule changes: this document first, then the test, then the code.

## Conventions

- **No comments in code.** No JSDoc either. Bjorn does not read the code; explanations belong in `docs/` or in the commit message.
- **Everything in English:** all code (identifiers, strings, error messages, test names), docs, commit messages and any other back-end text. The game term "Heks" is `witch` in code.
- **Dutch only in the UI translation files:** the `nl` translation in `apps/web/src/i18n/index.ts` and `apps/web/src/content/rules.ts`. Nowhere else.
- Rule codes go in test names (e.g. `'D4: rolling 11 makes the thrower the witch'`), not in comments.
- TypeScript strict. The engine is pure: no DOM, no network, no `Math.random` (randomness is supplied from outside).
- Engine state is serializable data. Actions in, state + events out.
- UI text always goes through i18n (NL + EN), never hardcoded.
- Small commits, clear messages.
- Unused locals and parameters fail the typecheck (`noUnusedLocals`, `noUnusedParameters` in `tsconfig.base.json`).
- Game-event → popup/toast/sound mapping lives in `apps/web/src/game/eventFeed.ts` (pure, tested in `apps/web/test`). Keep `GameScreen` free of that logic.

## Checks before pushing

```bash
npm run typecheck
npm test            # engine, room and web tests
npm run build       # builds @hexxen/web
npm run test:e2e    # Playwright E2E suite (for UI, multiplayer, or engine changes)
```

## Live

https://hexxen.bjornhettema.workers.dev — Cloudflare Worker `hexxen` with static assets (`wrangler.jsonc`). Every push to `main` is built and deployed automatically by Workers Builds. Read build logs in the dashboard (Workers & Pages → hexxen → Deployments).

## Pushing

Push directly to `origin main` using local `git` and `gh` (`BjornHettema`).

If pushing from a cloud sandbox where credentials are not kept between sessions: Bjorn pastes a fine-grained PAT per session (repo `hexxen` only; Contents + Workflows: read/write). Use it only temporarily via `http.extraHeader`; never write it to git config, a remote URL or a file.

## Skills

Always follow `AGENTS.md` and the project skills under `.agents/skills/hexxen-*`. See the "Skills and tools per phase" table in `docs/plan.md`. For any HTML/CSS/JS, consult `modern-web-guidance` first.

## Working with Bjorn

Ask questions along the way about choices that affect the playing experience (he likes giving input as you go). Short, direct answers. Bjorn often operates from his Android phone without a PC; never block on PC-only terminal instructions when a phone-friendly path exists, and never print or log secret values.
