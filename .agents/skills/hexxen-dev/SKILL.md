---
name: hexxen-dev
description: Builds, lints, verifies, tests end-to-end, and deploys Hexxen to Cloudflare Workers with strict code hygiene.
---

# Hexxen Development, Verification & Deployment

## Core Commands

Run from the repository root (`npm >= 22`, npm workspaces `@hexxen/engine`, `@hexxen/room`, `@hexxen/web`, `@hexxen/worker`):

- `npm run lint` — runs `scripts/check-conventions.mjs` (enforces zero comments/JSDoc, NL/EN i18n parity, `@hexxen/engine` purity, and Dutch leak detection).
- `npm run typecheck` — runs `tsc --noEmit` across all workspaces (`noUnusedLocals`, `noUnusedParameters` in `tsconfig.base.json`).
- `npm test` — runs Vitest (`vitest run`) across `packages/engine`, `packages/room`, `apps/web`, and `apps/worker`.
- `npm run build` — runs `npm run build -w @hexxen/web` (`tsc --noEmit && vite build`), producing `apps/web/dist` (static assets + PWA service worker).
- `npx wrangler deploy --dry-run` — validates the Cloudflare Worker bundle without deploying.
- `npm run dev` — starts the Vite dev server for `@hexxen/web`.
- `npx wrangler dev --port 8787` — serves `apps/web/dist` via the `ASSETS` binding alongside the `Room` Durable Object (`ROOMS` binding) and `PLAYERS` KV binding.
- `npm run test:e2e` — builds `@hexxen/web` and runs all Playwright suites in `tests/e2e/` against `wrangler dev --port 8787`.

## End-to-End Suite (`tests/e2e/`)

Playwright checks run headless Chromium in mobile viewports (`390x844` / `361x720`, `nl-NL`) against local `wrangler dev --port 8787`, orchestrated by `tests/e2e/run.mjs` (13 suites including `unified-lobby.mjs`, `badges.mjs`, `english-smoke.mjs`, `ui-polish.mjs`, etc.). Set `CHROMIUM_PATH` when Playwright browser revisions vary.

Run individual scripts standalone against a running `wrangler dev --port 8787` (or via `node tests/e2e/run.mjs`) after `npm run build`.

## E2E Selector & Offline Hygiene

- Use `{ exact: true }` for `'Opslaan'` / `'Save'` when TopBar `'Tafel opslaan'` is mounted.
- Scope nested sheet buttons with `getByRole('dialog', { name })` or `.btn.primary.block` instead of generic sheet/label queries.
- Ignore both `ERR_INTERNET_DISCONNECTED` and `ERR_FAILED` during `context.setOffline(true)` test segments.

## Worker Secrets & Read-Only Production KV

- `checkAdminKey` supports salted PBKDF2-SHA256 (`FEEDBACK_ADMIN_VERIFIER`) alongside `FEEDBACK_ADMIN_KEY`.
- Never print, echo, or log secret values; treat production Cloudflare KV (`hexxen-players`) as read-only from agent tools.

## Pre-Push Checklist

1. **Zero comments & zero JSDoc**: Verify no `//`, `/* ... */`, or `/** ... */` comments exist in any source, test, or `.mjs` file under `apps/`, `packages/`, `tests/`, or `scripts/`.
2. **Docs updated**: Update `docs/roadmap.md` and `handoff.md` before pushing.
3. **All checks green**:
   - `npm run lint` -> `[lint] All convention checks passed.`
   - `npm run typecheck` -> exit 0
   - `npm test` -> exit 0
   - `npm run build` -> exit 0
   - `npx wrangler deploy --dry-run` -> exit 0 (when Worker or room code changes)
   - `npm run test:e2e` -> exit 0 (required for UI, engine, or multiplayer changes)
4. **Clean git history**: Make small, focused commits with English messages and push directly to `origin main`.

## Cloudflare Workers Deploy Check

`wrangler.jsonc` defines Worker `hexxen` (`apps/worker/src/index.ts`) with:
- Static assets from `./apps/web/dist` (`ASSETS` binding, `not_found_handling: "single-page-application"`, `run_worker_first: ["/api/*"]`).
- SQLite Durable Object namespace `ROOMS` (`class_name: "Room"`, migration `v1` `new_sqlite_classes: ["Room"]`).
- KV namespace `PLAYERS` (`hexxen-players`) for `player:*`, `code:HEX-*`, and `feedback:*` entries.

Every push to `main` triggers Cloudflare Workers Builds auto-deploy to `https://hexxen.bjornhettema.workers.dev`. Note: for future Google Play distribution (`M7`), plan **Capacitor** rather than Bubblewrap/TWA due to 2026 Play Store wrapper rejections.
