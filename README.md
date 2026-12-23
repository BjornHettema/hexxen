# Hexxen

A local, cosy but dangerous variant of Mexxen, now on your phone.

Forgot the dice at the bar? Throw realistic 3D dice on a shared virtual tavern table, everyone from their own phone and their own seat. Brought real dice? Tracker mode is planned on the roadmap.

Live app: https://hexxen.bjornhettema.workers.dev (auto-deployed from `main` via Cloudflare Workers Builds).

## Rules

- [Official rules](docs/rules.md) (Bjorn H., tested with Sam d.M. and Tobias K.)
- [How the app applies the rules](docs/rules-engine.md)

## Structure

```text
packages/engine   game rules in pure TypeScript (with Vitest tests)
packages/room     shared multiplayer protocol & RoomCore (with Vitest tests)
apps/worker       Cloudflare Worker + Durable Object Room + KV (with Vitest tests)
apps/web          React + Vite + R3F + Rapier PWA (NL/EN, with Vitest tests)
scripts/          automated convention checks (lint)
tests/e2e/        Playwright end-to-end suites against wrangler dev
docs/             rules, roadmap, templates
```

## Development

```bash
nvm use            # Node 22
npm install
npm run lint       # zero-comment, i18n parity, engine purity, Dutch-leak checks
npm run typecheck  # strict TypeScript across all workspaces
npm test           # Vitest across engine, room, web, and worker
npm run build      # typecheck + production build in apps/web/dist
npm run test:e2e   # Playwright E2E suite (set CHROMIUM_PATH to use system Chrome)
npm run dev        # local Vite dev server
```

Play responsibly. Water is fine too.
