import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE_URL, NPM_CMD, REPO_ROOT, startWrangler } from './helpers.mjs';

function runStep(cmd, args, env = process.env) {
  const res = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
}

function runNpm(args) {
  if (process.env.npm_execpath) {
    runStep(process.execPath, [process.env.npm_execpath, ...args]);
    return;
  }
  if (process.platform === 'win32') {
    runStep('cmd.exe', ['/d', '/s', '/c', NPM_CMD, ...args]);
    return;
  }
  runStep(NPM_CMD, args);
}

async function main() {
  console.log('[e2e] Building @hexxen/web...');
  runNpm(['run', 'build']);

  console.log(`[e2e] Starting wrangler dev at ${BASE_URL}...`);
  const server = await startWrangler(BASE_URL);
  try {
    const scripts = [
      'tests/e2e/single-phone.mjs',
      'tests/e2e/rigged-popups.mjs',
      'tests/e2e/multi-phone.mjs',
      'tests/e2e/m3-step2.mjs',
      'tests/e2e/history-stats.mjs',
      'tests/e2e/m6-table.mjs',
      'tests/e2e/m67-coasters.mjs',
      'tests/e2e/m68-paused-tutorial.mjs',
      'tests/e2e/post-60-fixes.mjs',
      'tests/e2e/ui-polish.mjs',
    ];
    for (const script of scripts) {
      console.log(`[e2e] Running ${script}...`);
      runStep(process.execPath, [path.join(REPO_ROOT, script)], {
        ...process.env,
        BASE_URL,
      });
    }
    console.log('[e2e] All E2E suites passed.');
  } finally {
    console.log('[e2e] Stopping wrangler dev...');
    await server.stop();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
