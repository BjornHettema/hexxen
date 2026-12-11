---
name: hexxen-dev
description: Builds, verifies, tests end-to-end, and deploys Hexxen to Cloudflare Workers with strict code hygiene.
---

# Hexxen Development, Verification & Deployment

## Core Commands

Run from the repository root (`npm >= 22`, npm workspaces `@hexxen/engine`, `@hexxen/room`, `@hexxen/web`, `@hexxen/worker`):

- `npm run typecheck` — runs `tsc --noEmit` across all workspaces (`noUnusedLocals`, `noUnusedParameters` in `tsconfig.base.json`).
- `npm test` — runs Vitest (`vitest run`) across `packages/engine`, `packages/room`, and `apps/web`.
- `npm run build` — runs `npm run build -w @hexxen/web` (`tsc --noEmit && vite build`), producing `apps/web/dist` (static assets + PWA service worker).
- `npm run dev` — starts the Vite dev server for `@hexxen/web`.
- `npx wrangler dev --port 8787` — serves `apps/web/dist` via the `ASSETS` binding alongside the `Room` Durable Object (`ROOMS` binding).
- `npm run test:e2e` — builds `@hexxen/web` and runs the persistent Playwright suite in `tests/e2e/` against `wrangler dev --port 8787`.

## End-to-End Suite (`tests/e2e/`)

Playwright checks run headless Chromium in a mobile bar viewport (`390x844`, `nl-NL`) against local `wrangler dev --port 8787`:

- `tests/e2e/single-phone.mjs` — verifies a full local single-phone round with 3D enabled (`Hoog`) and multi-round play + history persistence in `3D uit` (`off`) mode.
- `tests/e2e/rigged-popups.mjs` — runs deterministic dice sequences in `3D off` mode by stubbing `crypto.getRandomValues` (for 1-element `Uint32Array` calls in `apps/web/src/lib/random.ts`), asserting popups/toasts for `11` Witch, `21`, `31`, `32` free throw, `44` double, coward + lowest, and Witch double at round end.
- `tests/e2e/multi-phone.mjs` — connects two isolated browser contexts (host + guest, and joiner) against `wrangler dev`, testing lobby join, turn sync, `11` dismiss relay before the 10s wait timeout, guest turn watch state, and host undo sync.
- Run individual scripts standalone against a running `wrangler dev --port 8787` (or via `node tests/e2e/run.mjs`) after `npm run build`.

## Pre-Push Checklist

1. **Zero comments & zero JSDoc**: Verify no `//`, `/* ... */`, or `/** ... */` comments exist in any modified or added source, test, or `.mjs` file.
2. **Docs updated**: Update `docs/roadmap.md` (tick completed items with today's date) and `handoff.md` (summarize changes and verification results) before pushing.
3. **All 4 checks green**:
   - `npm run typecheck` -> exit 0
   - `npm test` -> exit 0
   - `npm run build` -> exit 0
   - `npm run test:e2e` -> exit 0 (required for UI, engine, or multiplayer changes)
4. **Clean git history**: Make small, focused commits with English messages and push directly to `origin main`.

## Cloudflare Workers Deploy Check

`wrangler.jsonc` defines Worker `hexxen` (`apps/worker/src/index.ts`) with:
- Static assets from `./apps/web/dist` (`ASSETS` binding, `not_found_handling: "single-page-application"`, `run_worker_first: ["/api/*"]`).
- SQLite Durable Object namespace `ROOMS` (`class_name: "Room"`, migration `v1` `new_sqlite_classes: ["Room"]`).

Every push to `main` triggers Cloudflare Workers Builds auto-deploy to `https://hexxen.bjornhettema.workers.dev`. After pushing, verify the deployment build log and live URL (`Workers & Pages -> hexxen -> Deployments`).
