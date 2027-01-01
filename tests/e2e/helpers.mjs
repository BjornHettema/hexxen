import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const BASE_URL = process.env.BASE_URL ?? 'http://127.0.0.1:8787';
export const E2E_ADMIN_KEY = process.env.FEEDBACK_ADMIN_KEY ?? 'e2e-admin-key';
export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const NPM_CMD = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const pageErrorsMap = new WeakMap();

export function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export async function isServerUp(url = BASE_URL) {
  try {
    const res = await fetch(url);
    return res.status === 200;
  } catch {
    return false;
  }
}

export async function waitForServer(url = BASE_URL, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isServerUp(url)) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

function removeDirWithRetry(dir) {
  for (let i = 0; i < 6; i++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
      return;
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
    }
  }
}

export function allocateFreePort(host = '127.0.0.1') {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, host, () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

export async function startWrangler(url = BASE_URL) {
  let host = '127.0.0.1';
  let port = '8787';
  let resolvedUrl = url;
  if (url === 'auto') {
    port = String(await allocateFreePort(host));
    resolvedUrl = `http://${host}:${port}`;
  } else {
    const parsed = new URL(url);
    host = parsed.hostname || '127.0.0.1';
    port = parsed.port || '8787';
    resolvedUrl = url;
  }
  const inspectorPort = process.env.WRANGLER_INSPECTOR_PORT ?? String(await allocateFreePort(host));
  const persistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hexxen-e2e-'));
  const wranglerBin = path.join(REPO_ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const logs = [];
  const MAX_LOG_CHUNKS = 200;
  const pushLog = (chunk) => {
    logs.push(chunk.toString());
    if (logs.length > MAX_LOG_CHUNKS) logs.shift();
  };
  const child = spawn(
    process.execPath,
    [
      wranglerBin,
      'dev',
      '--port',
      port,
      '--inspector-port',
      String(inspectorPort),
      '--ip',
      host,
      '--persist-to',
      persistDir,
      '--var',
      `FEEDBACK_ADMIN_KEY:${E2E_ADMIN_KEY}`,
    ],
    {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  child.stdout.on('data', pushLog);
  child.stderr.on('data', pushLog);

  let exited = false;
  let exitCode = null;
  child.on('exit', (code) => {
    exited = true;
    exitCode = code;
  });

  const stop = async () => {
    if (!exited && child.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      } else {
        child.kill('SIGTERM');
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    removeDirWithRetry(persistDir);
  };

  try {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (exited) {
        throw new Error(`wrangler dev exited early with code ${exitCode}:\n${logs.join('')}`);
      }
      if (await isServerUp(resolvedUrl)) {
        return { stop, persistDir, url: resolvedUrl, port: Number(port), inspectorPort: Number(inspectorPort) };
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`Timed out waiting for wrangler dev at ${resolvedUrl}:\n${logs.join('')}`);
  } catch (err) {
    await stop();
    throw err;
  }
}

export async function withServer(fn) {
  if (BASE_URL !== 'auto' && (await isServerUp(BASE_URL))) {
    return await fn(BASE_URL);
  }
  const server = await startWrangler(BASE_URL);
  try {
    return await fn(server.url);
  } finally {
    await server.stop();
  }
}

export async function launchBrowser() {
  const executablePath = process.env.CHROMIUM_PATH;
  return chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
}

export async function createMobileContext(browser) {
  return browser.newContext({
    locale: 'nl-NL',
    viewport: { width: 390, height: 844 },
  });
}

export async function newMobilePage(context) {
  const page = await context.newPage();
  const errors = [];
  pageErrorsMap.set(page, errors);
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  return page;
}

export function assertNoPageErrors(page, ignore) {
  const errors = (pageErrorsMap.get(page) ?? []).filter((err) => !(ignore && ignore(err)));
  assert(errors.length === 0, `Unexpected browser errors:\n${errors.join('\n')}`);
}

export async function installRiggedRandom(page, queue) {
  await page.addInitScript((values) => {
    const items = [...values];
    const orig = Crypto.prototype.getRandomValues;
    Crypto.prototype.getRandomValues = function (arr) {
      if (arr instanceof Uint32Array && arr.length === 1 && items.length > 0) {
        arr[0] = items.shift();
        return arr;
      }
      return orig.call(this, arr);
    };
  }, queue);
}

export async function setQualityOff(page) {
  await page.getByRole('button', { name: 'Instellingen' }).click();
  await page.getByRole('button', { name: '3D uit' }).click();
  await page.getByRole('button', { name: 'Terug' }).click();
}

export async function createProfile(page, name) {
  await page.getByRole('button', { name: /Nieuwe speler/ }).click();
  await page.getByLabel('Naam').fill(name);
  await page.getByRole('button', { name: 'Opslaan', exact: true }).click();
}

export async function readShareLink(page, shareButton) {
  await page.evaluate(() => {
    window.__sharedText = '';
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data) => {
        window.__sharedText = data.text ?? '';
      },
    });
  });
  await shareButton.click();
  await page.waitForFunction(() => window.__sharedText.includes('/?room='), null, { timeout: 5000 });
  const text = await page.evaluate(() => window.__sharedText);
  const link = text.match(/https?:\/\/\S+\/\?room=[A-Z]{4}&k=[2-9A-Z]{8}/)?.[0];
  assert(link, `Expected a share link with a room code and invite key, got "${text}"`);
  return link;
}

export async function dismissBig(page, buttonPattern, headingPattern) {
  const big = page.locator('.big-moment');
  await big.waitFor({ state: 'visible', timeout: 10000 });
  if (headingPattern) {
    const heading = await big.locator('h2').textContent();
    assert(heading && headingPattern.test(heading), `Expected big moment heading ${headingPattern}, got ${heading}`);
  }
  const btn = buttonPattern
    ? big.locator('.big-actions button').filter({ hasText: buttonPattern })
    : big.locator('.big-actions button');
  await btn.waitFor({ state: 'visible', timeout: 10000 });
  await btn.click();
  await btn.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
}

export async function maybeConfirmKeepLowest(page) {
  const confirmBtn = page.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
  const visible = await confirmBtn
    .waitFor({ state: 'visible', timeout: 250 })
    .then(() => true)
    .catch(() => false);
  if (visible) {
    await confirmBtn.click();
    return true;
  }
  return false;
}

export async function saveFailureScreenshot(page, label) {
  const dir = process.env.E2E_ARTIFACTS_DIR ?? path.join(REPO_ROOT, 'tests', 'e2e', 'artifacts');
  fs.mkdirSync(dir, { recursive: true });
  const safe = label.replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
  const outPath = path.join(dir, `${safe}-${Date.now()}.png`);
  await page.screenshot({ path: outPath, fullPage: true }).catch(() => {});
  return outPath;
}
