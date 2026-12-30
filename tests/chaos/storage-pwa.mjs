import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import {
  allocateFreePort,
  assert,
  assertNoPageErrors,
  createMobileContext,
  isServerUp,
  launchBrowser,
  newMobilePage,
  REPO_ROOT,
  saveFailureScreenshot,
  withServer,
} from '../e2e/helpers.mjs';

const NEW_RECOVERY_RE = /^HEX-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;

const PLAYER_COLORS = [
  '#d9a441',
  '#c4473a',
  '#4f8fd6',
  '#5bb37a',
  '#8f5bd6',
  '#e07b39',
  '#3fb6b0',
  '#d65b9a',
  '#9cc43c',
  '#e8e1d3',
  '#6d7a8a',
  '#f2dc5d',
];

function ignoreOfflineErrors(err) {
  return err.includes('ERR_INTERNET_DISCONNECTED') || err.includes('ERR_FAILED') || err.includes('Failed to fetch');
}

function parsePngDimensions(buf) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  assert(buf.length >= 24, `PNG buffer too small (${buf.length} bytes)`);
  for (let i = 0; i < sig.length; i++) {
    assert(buf[i] === sig[i], `Invalid PNG signature byte at index ${i}`);
  }
  const chunkType = buf.subarray(12, 16).toString('ascii');
  assert(chunkType === 'IHDR', `Expected IHDR chunk, got ${chunkType}`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

async function seedIdb(page, entries) {
  await page.evaluate(async (kvPairs) => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('keyval-store');
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('keyval')) {
          req.result.createObjectStore('keyval');
        }
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('keyval', 'readwrite');
        const store = tx.objectStore('keyval');
        for (const [k, v] of kvPairs) {
          if (v === '__DELETE__') store.delete(k);
          else store.put(v, k);
        }
        tx.oncomplete = () => {
          db.close();
          resolve(undefined);
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, entries);
}

async function readIdb(page, key) {
  return page.evaluate(async (k) => {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('keyval-store');
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('keyval')) {
          req.result.createObjectStore('keyval');
        }
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('keyval', 'readonly');
        const getReq = tx.objectStore('keyval').get(k);
        getReq.onsuccess = () => {
          const val = getReq.result;
          db.close();
          resolve(val);
        };
        getReq.onerror = () => {
          db.close();
          reject(getReq.error);
        };
      };
    });
  }, key);
}

function makePausedRecord(id, updatedAt) {
  return {
    id,
    startedAt: updatedAt - 10000,
    updatedAt,
    profileIds: ['p1', 'p2'],
    table: { id: 't1', name: 'Oak', shape: 'round', seats: [{ playerId: 'p1', angle: 0 }, { playerId: 'p2', angle: Math.PI }] },
    actions: [
      { type: 'addPlayer', id: 'p1', name: 'Anna' },
      { type: 'addPlayer', id: 'p2', name: 'Bas' },
      { type: 'setSeatOrder', seatOrder: ['p1', 'p2'] },
      { type: 'startRound', starterId: 'p1' },
      { type: 'throw', dice: [5, 3] },
    ],
  };
}

function makeHistoryEntry(id, rounds, endedAt, players, actions = []) {
  return {
    id,
    mode: 'local',
    startedAt: endedAt - 60000,
    endedAt,
    rounds,
    location: 'Chaos Tavern',
    players,
    actions,
  };
}

function makeTwelvePlayers() {
  const names = [
    'MaximiliaanVanDeBar1',
    'BartholomeusDeKroeg2',
    'ConstantijnVanHexx03',
    'FrederikaDeBrouwer04',
    'HendrikusTapperij005',
    'WilhelminaDobbelst06',
    'JohannesVanHetVat007',
    'MargarethaProostOp08',
    'SebastiaanKroegbaas9',
    'ChristiaanBiervilt10',
    'ElisabethHeksenket11',
    'AlexanderLaatsteSl12',
  ];
  return names.map((name, idx) => {
    assert(name.length === 20, `Expected 20-char name, got ${name.length} for ${name}`);
    return {
      id: `p-${idx + 1}`,
      profileId: `prof-${idx + 1}`,
      name,
      color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
      sips: (12 - idx) * 3,
      lowest: idx % 4,
      witch: idx % 3,
      twentyOnes: idx % 2,
      cowards: idx % 5,
    };
  });
}

async function runPausedAndHistoryLimits(browser, baseUrl) {
  const context = await createMobileContext(browser);
  const page = await newMobilePage(context);
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    const now = Date.now();
    const pausedList = [
      makePausedRecord('pg-1', now - 80000),
      makePausedRecord('pg-2', now - 70000),
      makePausedRecord('pg-3', now - 60000),
      { id: 'pg-bad', startedAt: now - 90000, updatedAt: now - 90000, profileIds: [], table: null, actions: [{ type: 'throw', dice: [9, 9] }] },
      makePausedRecord('pg-4', now - 50000),
      makePausedRecord('pg-5', now - 40000),
      makePausedRecord('pg-6', now - 30000),
      makePausedRecord('pg-7', now - 20000),
      makePausedRecord('pg-8', now - 10000),
    ];
    const legacyCurrent = makePausedRecord('pg-legacy', now - 1000);

    const historyEntries = [];
    for (let i = 0; i < 215; i++) {
      historyEntries.push(
        makeHistoryEntry(`hist-${i}`, 2, now - i * 1000, [
          { id: 'p-a', name: 'Alpha', color: '#d9a441', sips: 2, lowest: 1, witch: 0, twentyOnes: 0, cowards: 0 },
          { id: 'p-b', name: 'Beta', color: '#4f8fd6', sips: 1, lowest: 0, witch: 1, twentyOnes: 0, cowards: 0 },
          { id: 'p-s', name: 'Self', color: '#5bb37a', sips: 3, lowest: 0, witch: 0, twentyOnes: 1, cowards: 0 },
        ]),
      );
    }

    const circularAliases = {
      'name:alpha': 'name:beta',
      'name:beta': 'name:alpha',
      'name:self': 'name:self',
      'profile:loop-a': 'profile:loop-b',
      'profile:loop-b': 'profile:loop-c',
      'profile:loop-c': 'profile:loop-a',
    };

    await seedIdb(page, [
      ['settings', { lang: 'nl', quality: 'off', hideWhatsNew: true }],
      ['pausedGames', pausedList],
      ['currentGame', legacyCurrent],
      ['history', historyEntries],
      ['playerAliases', circularAliases],
    ]);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 10000 });

    const storedPaused = await readIdb(page, 'pausedGames');
    const storedLegacy = await readIdb(page, 'currentGame');
    assert(storedLegacy === undefined, 'Legacy currentGame key should be deleted after migration');
    assert(Array.isArray(storedPaused) && storedPaused.length === 5, `Expected 5 pausedGames after eviction, got ${storedPaused?.length}`);
    const ids = storedPaused.map((g) => g.id);
    assert(
      ids.join(',') === 'pg-legacy,pg-8,pg-7,pg-6,pg-5',
      `Expected 5 most recent valid paused games, got ${ids.join(',')}`,
    );

    await page.getByRole('button', { name: 'Speelgeschiedenis' }).click();
    await page.locator('.history-list').waitFor({ state: 'visible', timeout: 10000 });
    const renderedCount = await page.locator('.history-list > li').count();
    assert(renderedCount === 200, `Expected history to prune 215 entries to 200, rendered ${renderedCount}`);

    await page.getByRole('tab', { name: 'Spelers' }).click();
    await page.locator('table').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('tab', { name: 'Records' }).click();
    await page.locator('.oak-section').first().waitFor({ state: 'visible', timeout: 10000 });

    assertNoPageErrors(page);
    console.log('[PASS] pausedGames > 5 eviction, legacy currentGame migration, history > 200 pruning, and circular playerAliases');
  } finally {
    await context.close();
  }
}

async function runCorruptIdbProbes(browser, baseUrl) {
  const probes = [
    {
      name: 'corrupt-profiles-non-array',
      seed: [
        ['settings', { lang: 'nl', quality: 'off', hideWhatsNew: true }],
        ['profiles', 'not-an-array'],
      ],
    },
    {
      name: 'corrupt-tables-non-array',
      seed: [
        ['settings', { lang: 'nl', quality: 'off', hideWhatsNew: true }],
        ['tables', { broken: true }],
      ],
    },
    {
      name: 'corrupt-settings-invalid-lang-and-scoreboard',
      seed: [
        ['settings', { lang: 'xx-invalid', quality: 'off', scoreboard: 'bad-scoreboard', hideWhatsNew: true }],
      ],
    },
    {
      name: 'corrupt-history-null-and-partial-elements',
      seed: [
        ['settings', { lang: 'nl', quality: 'off', hideWhatsNew: true }],
        ['history', [null, { id: 'partial-only' }]],
      ],
    },
    {
      name: 'corrupt-paused-null-with-legacy',
      seed: [
        ['settings', { lang: 'nl', quality: 'off', hideWhatsNew: true }],
        ['pausedGames', [null, makePausedRecord('pg-ok', Date.now() - 5000)]],
        ['currentGame', makePausedRecord('pg-legacy', Date.now() - 1000)],
      ],
    },
    {
      name: 'corrupt-player-identity',
      seed: [
        ['settings', { lang: 'nl', quality: 'off', hideWhatsNew: true }],
        ['playerIdentity', { playerId: 12345, recoveryCode: 999 }],
      ],
    },
  ];

  const failures = [];
  for (const probe of probes) {
    const context = await createMobileContext(browser);
    const page = await newMobilePage(context);
    const probeErrors = [];
    page.on('pageerror', (err) => probeErrors.push(err.message));
    try {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await seedIdb(page, probe.seed);
      await page.reload({ waitUntil: 'domcontentloaded' });
      const playVisible = await page
        .getByRole('button', { name: 'Spelen', exact: true })
        .waitFor({ state: 'visible', timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      if (!playVisible || probeErrors.length > 0) {
        const shot = await saveFailureScreenshot(page, `chaos-${probe.name}`);
        failures.push({
          probe: probe.name,
          playVisible,
          errors: probeErrors,
          screenshot: shot,
        });
        console.error(`[FAIL] IDB probe "${probe.name}": playVisible=${playVisible}, errors=${JSON.stringify(probeErrors)}`);
      } else {
        console.log(`[PASS] IDB probe "${probe.name}" survived without white-screen`);
      }
    } finally {
      await context.close();
    }
  }
  return failures;
}

async function runLegacyRecoveryUpgrade(baseUrl) {
  const regRes = await fetch(`${baseUrl}/api/players/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: 'ChaosNewPlayer', badges: { 'unlucky-11': 1700000000000 } }),
  });
  assert(regRes.status === 200, `Expected 200 from register, got ${regRes.status}`);
  const regData = await regRes.json();
  assert(NEW_RECOVERY_RE.test(regData.recoveryCode), `Expected HEX-XXXX-XXXX, got ${regData.recoveryCode}`);

  const compactCode = regData.recoveryCode.replaceAll('-', '').toLowerCase();
  const claimNewRes = await fetch(`${baseUrl}/api/players/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: compactCode }),
  });
  assert(claimNewRes.status === 200, `Expected 200 claiming normalized code, got ${claimNewRes.status}`);
  const claimNewData = await claimNewRes.json();
  assert(claimNewData.playerId === regData.playerId, 'Claimed playerId mismatch');

  const missingLegacyRes = await fetch(`${baseUrl}/api/players/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'HEX-7K4M' }),
  });
  assert(missingLegacyRes.status === 404, `Expected 404 for unknown legacy HEX-XXXX code, got ${missingLegacyRes.status}`);

  const invalidRes = await fetch(`${baseUrl}/api/players/claim`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: 'BAD' }),
  });
  assert(invalidRes.status === 400, `Expected 400 for invalid recovery code, got ${invalidRes.status}`);

  const persistDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hexxen-legacy-kv-'));
  const wranglerBin = path.join(REPO_ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
  const legacyPlayerId = 'legacy-chaos-player-1';
  const legacyCode = 'HEX-7K4M';
  const legacyRecord = {
    playerId: legacyPlayerId,
    displayName: 'LegacyHero',
    recoveryCode: legacyCode,
    badges: { 'unlucky-11': 1700000000000 },
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
  };

  const putKv = (key, value) => {
    const res = spawnSync(
      process.execPath,
      [
        wranglerBin,
        'kv',
        'key',
        'put',
        '--local',
        '--persist-to',
        persistDir,
        '--binding',
        'PLAYERS',
        key,
        value,
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true },
    );
    assert(res.status === 0, `Local KV seed failed for ${key}: ${res.stderr || res.stdout}`);
  };

  let child = null;
  try {
    putKv(`player:${legacyPlayerId}`, JSON.stringify(legacyRecord));
    putKv(`code:${legacyCode}`, legacyPlayerId);

    const port = await allocateFreePort('127.0.0.1');
    const inspectorPort = await allocateFreePort('127.0.0.1');
    const legacyUrl = `http://127.0.0.1:${port}`;
    const logs = [];
    child = spawn(
      process.execPath,
      [
        wranglerBin,
        'dev',
        '--port',
        String(port),
        '--inspector-port',
        String(inspectorPort),
        '--ip',
        '127.0.0.1',
        '--persist-to',
        persistDir,
      ],
      { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
    );
    child.stdout.on('data', (chunk) => {
      logs.push(chunk.toString());
      if (logs.length > 100) logs.shift();
    });
    child.stderr.on('data', (chunk) => {
      logs.push(chunk.toString());
      if (logs.length > 100) logs.shift();
    });

    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      if (await isServerUp(legacyUrl)) break;
      await new Promise((r) => setTimeout(r, 300));
    }
    assert(await isServerUp(legacyUrl), `Timed out waiting for legacy-KV wrangler dev at ${legacyUrl}:\n${logs.join('')}`);

    const firstClaim = await fetch(`${legacyUrl}/api/players/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: legacyCode }),
    });
    assert(firstClaim.status === 200, `Legacy claim expected 200, got ${firstClaim.status}`);
    const upgraded = await firstClaim.json();
    assert(upgraded.playerId === legacyPlayerId, 'Upgraded playerId mismatch');
    assert(NEW_RECOVERY_RE.test(upgraded.recoveryCode), `Expected auto-upgraded HEX-XXXX-XXXX, got ${upgraded.recoveryCode}`);
    assert(upgraded.legacyRecoveryCode === legacyCode, `Expected legacyRecoveryCode=${legacyCode}, got ${upgraded.legacyRecoveryCode}`);

    const secondLegacyClaim = await fetch(`${legacyUrl}/api/players/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: legacyCode }),
    });
    assert(secondLegacyClaim.status === 200, `Old alias claim expected 200, got ${secondLegacyClaim.status}`);
    const secondData = await secondLegacyClaim.json();
    assert(secondData.recoveryCode === upgraded.recoveryCode, 'Old alias should keep resolving to upgraded code');

    const newCodeClaim = await fetch(`${legacyUrl}/api/players/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: upgraded.recoveryCode }),
    });
    assert(newCodeClaim.status === 200, `New upgraded code claim expected 200, got ${newCodeClaim.status}`);
    const newData = await newCodeClaim.json();
    assert(newData.playerId === legacyPlayerId, 'New upgraded code should resolve to same playerId');

    const badgeSyncOldAlias = await fetch(`${legacyUrl}/api/players/badges`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: legacyPlayerId,
        recoveryCode: legacyCode,
        badges: { 'lucky-32': 1700000005000 },
      }),
    });
    assert(badgeSyncOldAlias.status === 200, `Badge sync via old alias expected 200, got ${badgeSyncOldAlias.status}`);
    const syncData = await badgeSyncOldAlias.json();
    assert(syncData.recoveryCode === upgraded.recoveryCode, 'Badge sync should return upgraded code');
    assert(syncData.badges['unlucky-11'] === 1700000000000 && syncData.badges['lucky-32'] === 1700000005000, 'Badge merge mismatch');

    console.log(`[PASS] Legacy ${legacyCode} auto-upgraded to ${upgraded.recoveryCode} while old alias remained valid`);
  } finally {
    if (child?.pid) {
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      } else {
        child.kill('SIGTERM');
      }
      await new Promise((r) => setTimeout(r, 300));
    }
    for (let i = 0; i < 6; i++) {
      try {
        fs.rmSync(persistDir, { recursive: true, force: true });
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
  }
}

async function runOfflineAndSwSuite(browser, baseUrl) {
  const swRes = await fetch(`${baseUrl}/sw.js`);
  assert(swRes.status === 200, `Expected 200 for /sw.js, got ${swRes.status}`);
  const swText = await swRes.text();
  assert(swText.includes('importScripts("/push-sw.js")'), 'sw.js missing push-sw.js import');
  assert(swText.includes('skipWaiting()') && swText.includes('clientsClaim()'), 'sw.js missing skipWaiting/clientsClaim');
  assert(swText.includes('hexxen-art'), 'sw.js missing hexxen-art runtime cache');
  assert(swText.includes('version\\.json'), 'sw.js NavigationRoute missing version.json denylist');

  const precacheMatch = swText.match(/precacheAndRoute\(\[(.*?)\]/);
  assert(precacheMatch, 'Could not locate precacheAndRoute manifest in sw.js');
  assert(!precacheMatch[1].includes('version.json'), 'version.json must NOT be precached in sw.js');

  const versionRes = await fetch(`${baseUrl}/version.json`);
  assert(versionRes.status === 200, `Expected 200 for /version.json, got ${versionRes.status}`);
  const versionJson = await versionRes.json();
  assert(typeof versionJson.buildId === 'string' && versionJson.buildId.length > 0, 'version.json missing buildId');
  assert(versionJson.protocol === 3, `Expected protocol 3, got ${versionJson.protocol}`);
  console.log('[PASS] Workbox precache sanity and version.json check');

  const context = await createMobileContext(browser);
  try {
    const warmPage = await newMobilePage(context);
    await warmPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await seedIdb(warmPage, [['settings', { lang: 'nl', quality: 'off', hideWhatsNew: true }]]);
    const swReady = await warmPage.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const reg = await navigator.serviceWorker.ready;
      return Boolean(reg.active);
    });
    assert(swReady, 'Service worker did not activate');
    await warmPage.reload({ waitUntil: 'networkidle' });
    const controlled = await warmPage.evaluate(() => Boolean(navigator.serviceWorker.controller));
    assert(controlled, 'Service worker did not take control after reload');
    await warmPage.close();

    await context.setOffline(true);
    const offlinePage = await newMobilePage(context);
    await offlinePage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await offlinePage.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await offlinePage.getByRole('button', { name: 'Spelregels' }).click();
    await offlinePage.getByRole('heading', { name: 'Spelregels' }).waitFor({ state: 'visible', timeout: 10000 });
    await offlinePage.getByRole('button', { name: 'Terug' }).click();
    await offlinePage.getByRole('button', { name: 'Instellingen' }).click();
    await offlinePage.getByRole('heading', { name: 'Instellingen' }).waitFor({ state: 'visible', timeout: 10000 });
    assertNoPageErrors(offlinePage, ignoreOfflineErrors);
    await offlinePage.close();
    await context.setOffline(false);
    console.log('[PASS] Cold airplane-mode offline boot and navigation');
  } finally {
    await context.close();
  }

  const mismatchContext = await createMobileContext(browser);
  try {
    const page = await newMobilePage(mismatchContext);
    let docLoadCount = 0;
    page.on('domcontentloaded', () => {
      docLoadCount += 1;
    });
    await page.route('**/version.json*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ buildId: 'chaos-forced-mismatch', protocol: 3 }),
      });
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3500);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(1500);

    const guardVal = await page.evaluate(() => sessionStorage.getItem('hexxen:autoReloadAt'));
    assert(guardVal && Number(guardVal) > 0, 'Expected hexxen:autoReloadAt guard in sessionStorage');
    assert(docLoadCount <= 2, `Infinite reload loop detected: ${docLoadCount} document loads`);
    assertNoPageErrors(page);
    console.log(`[PASS] version.json build-ID mismatch guard (${docLoadCount} document loads, zero infinite loops)`);
  } finally {
    await mismatchContext.close();
  }
}

async function runRecapCardSuite(browser, baseUrl) {
  const context = await browser.newContext({
    locale: 'nl-NL',
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
  });
  const page = await newMobilePage(context);
  try {
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    const now = Date.now();
    const twelve = makeTwelvePlayers();
    const entryZero = makeHistoryEntry('recap-zero-rounds', 0, now - 10000, twelve, []);
    const badgeActions = [
      ...twelve.map((p) => ({ type: 'addPlayer', id: p.id, name: p.name })),
      { type: 'setSeatOrder', seatOrder: twelve.map((p) => p.id) },
      { type: 'startRound', starterId: twelve[0].id },
      { type: 'throw', dice: [5, 2] },
      { type: 'throw', dice: [1, 1] },
      { type: 'stop' },
    ];
    const entryHundred = makeHistoryEntry('recap-hundred-rounds', 100, now - 5000, twelve, badgeActions);

    await seedIdb(page, [
      ['settings', { lang: 'nl', quality: 'off', hideWhatsNew: true }],
      ['history', [entryHundred, entryZero]],
    ]);

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Speelgeschiedenis' }).click();
    await page.locator('.history-list').waitFor({ state: 'visible', timeout: 10000 });

    const verifyCardAt = async (index, label) => {
      await page.locator('.history-list > li button').nth(index).click();
      const shareBtn = page.getByRole('button', { name: /Deel scorekaart/i });
      await shareBtn.waitFor({ state: 'visible', timeout: 10000 });
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 15000 }),
        shareBtn.click(),
      ]);
      const filePath = await download.path();
      assert(filePath, `${label}: download path missing`);
      const buf = fs.readFileSync(filePath);
      const dims = parsePngDimensions(buf);
      assert(
        dims.width === 1080 && dims.height === 1350,
        `${label}: expected 1080x1350 PNG, got ${dims.width}x${dims.height}`,
      );
      await page.getByRole('button', { name: 'Terug' }).click();
      await page.locator('.history-list').waitFor({ state: 'visible', timeout: 10000 });
    };

    await verifyCardAt(0, '100-rounds-12-players');
    await verifyCardAt(1, '0-rounds-12-players');
    assertNoPageErrors(page);
    console.log('[PASS] 1080x1350 PNG recap card generation (12 players, 20-char names, 0 & 100 rounds, missing photos)');
  } finally {
    await context.close();
  }
}

function runWorkerPiiAudit() {
  const workerFiles = [
    path.join(REPO_ROOT, 'apps', 'worker', 'src', 'index.ts'),
    path.join(REPO_ROOT, 'apps', 'worker', 'src', 'helpers.ts'),
    path.join(REPO_ROOT, 'apps', 'worker', 'src', 'push.ts'),
  ];
  const forbiddenPatterns = [
    /displayName/,
    /playerName/,
    /\bauthor\b/,
    /CF-Connecting-IP/,
    /X-Admin-Key/,
    /recoveryCode/,
    /\bplayerId\b/,
    /\btoken\b/,
    /\bsecret\b/i,
    /privateJwk/,
    /p256dh/,
    /sub\.endpoint/,
  ];

  let logEventCount = 0;
  let consoleCount = 0;
  const leaks = [];

  for (const file of workerFiles) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(REPO_ROOT, file);

    const logEventCalls = [...src.matchAll(/logEvent\s*\(([\s\S]*?)\)\s*;/g)];
    for (const m of logEventCalls) {
      logEventCount += 1;
      const body = m[1];
      for (const re of forbiddenPatterns) {
        if (re.test(body)) {
          leaks.push(`${rel}: logEvent(${body.replace(/\s+/g, ' ').trim()}) matched ${re}`);
        }
      }
    }

    const consoleCalls = [...src.matchAll(/console\.(?:log|warn|error|info|debug)\s*\(([\s\S]*?)\)\s*;/g)];
    for (const m of consoleCalls) {
      consoleCount += 1;
      const body = m[1];
      if (body.includes('JSON.stringify({ event')) continue;
      for (const re of forbiddenPatterns) {
        if (re.test(body)) {
          leaks.push(`${rel}: console call (${body.replace(/\s+/g, ' ').trim()}) matched ${re}`);
        }
      }
    }
  }

  assert(logEventCount >= 8, `Expected >= 8 logEvent calls in worker, found ${logEventCount}`);
  assert(leaks.length === 0, `Worker PII leak detected:\n${leaks.join('\n')}`);
  console.log(`[PASS] Worker zero-PII audit (${logEventCount} logEvent calls, ${consoleCount} console calls, 0 leaks)`);
}

await withServer(async (baseUrl) => {
  runWorkerPiiAudit();
  await runLegacyRecoveryUpgrade(baseUrl);

  const browser = await launchBrowser();
  try {
    await runPausedAndHistoryLimits(browser, baseUrl);
    await runOfflineAndSwSuite(browser, baseUrl);
    await runRecapCardSuite(browser, baseUrl);
    const corruptFailures = await runCorruptIdbProbes(browser, baseUrl);
    assert(
      corruptFailures.length === 0,
      `Corrupt IDB payloads crashed the app (${corruptFailures.length} probe(s)):\n${JSON.stringify(corruptFailures, null, 2)}`,
    );
  } finally {
    await browser.close();
  }
});
