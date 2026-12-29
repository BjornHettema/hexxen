# Hexxen E2E Tests

End-to-end Playwright test suite covering single-phone gameplay (3D physics and `3D off`), deterministic popup/rule flows, multi-phone online room synchronization, history/stats, coasters, paused games, tutorial, UI polish, and English smoke coverage against `wrangler dev`.

## Prerequisites

Install root dev dependencies and download Chromium for Playwright (or set `CHROMIUM_PATH` to a preinstalled Chromium/Chrome binary):

```sh
npm install
npx playwright install chromium
```

## Running the full suite

```sh
npm run test:e2e
```

On machines with a system Chrome binary:

```sh
CHROMIUM_PATH=/usr/bin/google-chrome npm run test:e2e
```

`tests/e2e/run.mjs` builds `@hexxen/web` via `build:vite`, starts `wrangler dev --port 8787 --ip 127.0.0.1` with an isolated temporary `--persist-to` directory and `--var FEEDBACK_ADMIN_KEY:e2e-admin-key`, runs all suites sequentially (collecting results without aborting on the first failure), prints a full pass/fail summary with timings, and cleans up the server and temp directory. Failure screenshots are written to `tests/e2e/artifacts/` (gitignored).

## Running individual scripts

Each script can also run standalone. If `http://127.0.0.1:8787` (or `BASE_URL`) is not already listening, the script starts and stops `wrangler dev` automatically (assuming `apps/web/dist` is built via `npm run build`).

```sh
node tests/e2e/single-phone.mjs
node tests/e2e/english-smoke.mjs
node tests/e2e/multi-phone.mjs
```

## Test suites

- `single-phone.mjs`: 3D physics round (`Hoog`) plus a 2-round `3D uit` game and `Speelgeschiedenis` verification.
- `rigged-popups.mjs`: Deterministic `crypto.getRandomValues` stub testing `11`, `21`, `31`, `32`, mid-round and round-end `witchDouble`, coward, and lowest popups.
- `multi-phone.mjs`: Two-phone lobby join, active thrower sync, `11` Witch `.big-wait` + dismiss relay, `.watch-card` sync, and host undo.
- `m3-step2.mjs`: Live throw streaming, offline/reconnecting presence, delta/resync recovery, and expired-room handling.
- `history-stats.mjs`: Cross-evening player totals, records, location stats, alias linking, recovery code, and PNG scorecard download (verifying text export buttons are removed).
- `m6-table.mjs`: Tavern room rendering, beer glasses, and `T7` crooked-die flow.
- `m67-coasters.mjs`: Round-table decals, starter coasters, and live Photo Coaster crop/sync.
- `m68-paused-tutorial.mjs`: Multi-game paused list (`pausedGames`) and 10-step interactive tutorial (player select, offline QR lobby & table preview, 8 dice steps, `Apprentice` badge unlock).
- `post-60-fixes.mjs`: HUD alignment, catch-up drinks, all-players-21 celebration, feedback POST/GET/DELETE auth (`401` unauth / `?key=`, `200` with `X-Admin-Key`).
- `ui-polish.mjs`: Bottom sheets, Android Back guard, `InviteJoinSheet`, offline Poke, `protocol === 3`, build stamp, `WhatsNewSheet`, and `361×720` Dutch button-fit audit.
- `english-smoke.mjs`: `en-GB` locale smoke test covering core gameplay, English History view, and PNG scorecard download.
