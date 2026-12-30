import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NPM_CMD, REPO_ROOT, startWrangler } from '../e2e/helpers.mjs';

const CHAOS_DIR = path.join(REPO_ROOT, 'tests', 'chaos');
const ARTIFACTS_DIR = path.join(CHAOS_DIR, 'artifacts');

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

function discoverSuites() {
  if (!fs.existsSync(CHAOS_DIR)) return [];
  return fs
    .readdirSync(CHAOS_DIR)
    .filter((name) => name.endsWith('.mjs') && name !== 'run.mjs')
    .sort()
    .map((name) => path.join('tests', 'chaos', name));
}

async function main() {
  const scripts = discoverSuites();
  if (scripts.length === 0) {
    console.log('[chaos] No chaos suites registered yet in tests/chaos/*.mjs.');
    return;
  }

  fs.rmSync(ARTIFACTS_DIR, { recursive: true, force: true });
  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

  if (process.env.SKIP_BUILD !== '1') {
    console.log('[chaos] Building @hexxen/web...');
    runNpm(['run', 'build:vite']);
  }

  const target = process.env.BASE_URL ?? 'auto';
  console.log(`[chaos] Starting wrangler dev (${target})...`);
  const server = await startWrangler(target);
  console.log(`[chaos] Listening at ${server.url} (inspector ${server.inspectorPort})`);

  const results = [];
  try {
    for (const script of scripts) {
      console.log(`[chaos] Running ${script}...`);
      const started = Date.now();
      const res = runCommand(process.execPath, [path.join(REPO_ROOT, script)], {
        ...process.env,
        BASE_URL: server.url,
        E2E_ARTIFACTS_DIR: ARTIFACTS_DIR,
      });
      const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
      results.push({ script, ok: res.ok, reason: res.reason, elapsedSec });
    }
  } finally {
    console.log('[chaos] Stopping wrangler dev...');
    await server.stop();
  }

  console.log('\n[chaos] Summary:');
  for (const r of results) {
    console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.script} (${r.elapsedSec}s)${r.ok ? '' : ` — ${r.reason}`}`);
  }
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    console.error(`\n[chaos] ${failed.length}/${results.length} suite(s) failed.`);
    process.exit(1);
  }
  console.log(`\n[chaos] All ${results.length} chaos suites passed.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
