# Hexxen E2E Tests

End-to-end Playwright test suite covering single-phone gameplay (3D physics and `3D off`), deterministic popup/rule flows, and multi-phone online room synchronization against `wrangler dev`.

## Prerequisites

Install root dev dependencies and download Chromium for Playwright:

```sh
npm install
npx playwright install chromium
```

## Running the full suite

```sh
npm run test:e2e
```

`tests/e2e/run.mjs` builds `@hexxen/web`, starts `wrangler dev --port 8787 --ip 127.0.0.1` with an isolated temporary `--persist-to` directory, runs all three test scripts sequentially, and terminates the Wrangler process tree and temporary directory on exit.

## Running individual scripts

Each script can also run standalone. If `http://127.0.0.1:8787` (or `BASE_URL`) is not already listening, the script starts and stops `wrangler dev` automatically (assuming `apps/web/dist` is already built via `npm run build`).

```sh
node tests/e2e/single-phone.mjs
node tests/e2e/rigged-popups.mjs
node tests/e2e/multi-phone.mjs
```

To target an already-running `npx wrangler dev --port 8787` server:

```sh
BASE_URL=http://127.0.0.1:8787 node tests/e2e/multi-phone.mjs
```

## Test suites

- `single-phone.mjs`: Plays a round in default `Hoog` (3D physics) mode handling random popups and cocked/off-table re-throws, then plays a 2-round game in `3D uit` mode and verifies the saved `2 rondes` entry in `Speelgeschiedenis`.
- `rigged-popups.mjs`: Runs in `3D uit` mode with a `crypto.getRandomValues` stub (`Uint32Array(1)` only, leaving `crypto.randomUUID()` intact) to deterministically test `11` Witch, `21`, `31`, `32` free throw, mid-round `witchDouble`, `41` immediate keep (coward + lowest), and round-end `witchDouble` before `lowest`.
- `multi-phone.mjs`: Uses two isolated Chromium contexts (Host + Guest `Chris`, and Joiner `Bram`) against `wrangler dev`, verifying lobby join, active-thrower detection, `11` Witch `.big-wait` + dismiss relay, next-turn `.watch-card` sync, and host undo sync.
