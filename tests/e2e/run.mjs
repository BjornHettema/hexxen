import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BASE_URL, NPM_CMD, REPO_ROOT, startWrangler } from './helpers.mjs';

const ARTIFACTS_DIR = path.join(REPO_ROOT, 'tests', 'e2e', 'artifacts');

function runCommand(cmd, args, env = process.env) {
  const res = spawnSync(cmd, args, {
    cwd: REPO_ROOT,
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (res.error) return { ok: false, reason: res.error.message };
  if (res.status !== 0) return { ok: false, reason: `exit ${res.status}` };
  return { ok: true, reason: '' };
}

function runNpm(args) {
  const res = process.env.npm_execpath
    ? runCommand(process.execPath, [process.env.npm_execpath, ...args])
    : process.platform === 'win32'
      ? runCommand('cmd.exe', ['/d', '/s', '/c', NPM_CMD, ...args])
      : runCommand(NPM_CMD, args);
  if (!res.ok) throw new Error(`npm ${args.join(' ')} failed (${res.reason})`);
}

async function main() {
  fs.rmSync(ARTIFACTS_DIR, { recursive: true, force: true });
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

  console.log('[e2e] Building @hexxen/web...');
  runNpm(['run', 'build:vite']);

  console.log(`[e2e] Starting wrangler dev at ${BASE_URL}...`);
  const server = await startWrangler(BASE_URL);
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
    'tests/e2e/badges.mjs',
    'tests/e2e/unified-lobby.mjs',
    'tests/e2e/room-security.mjs',
    'tests/e2e/english-smoke.mjs',
  ];

  const results = [];
  try {
    for (const script of scripts) {
      console.log(`[e2e] Running ${script}...`);
      const started = Date.now();
      const res = runCommand(process.execPath, [path.join(REPO_ROOT, script)], {
        ...process.env,
        BASE_URL,
        E2E_ARTIFACTS_DIR: ARTIFACTS_DIR,
      });
      const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
      results.push({ script, ok: res.ok, reason: res.reason, elapsedSec });
    }
  } finally {
    console.log('[e2e] Stopping wrangler dev...');
    await server.stop();
  }

  console.log('\n[e2e] Summary:');
  for (const r of results) {
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.script} (${r.elapsedSec}s)${r.ok ? '' : ` — ${r.reason}`}`);
  }
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.error(`\n[e2e] ${failed.length}/${results.length} suite(s) failed.`);
    process.exit(1);
  }
  console.log(`\n[e2e] All ${results.length} E2E suites passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
