import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  launchBrowser,
  newMobilePage,
  withServer,
} from './helpers.mjs';

const EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;

function assertValidExport(text, label) {
  assert(typeof text === 'string' && text.length > 0, `${label}: expected non-empty export text`);
  assert(!EMOJI_RE.test(text), `${label}: export text must contain zero emojis, got:\n${text}`);
  const match = text.match(/```\n([\s\S]*?)\n```/);
  assert(match, `${label}: export text must contain a monospace fenced block`);
  const lines = match[1].split('\n');
  assert(lines.length >= 3, `${label}: expected header, divider, and at least one row`);
  for (const line of lines) {
    const len = Array.from(line).length;
    assert(len <= 36, `${label}: line exceeds 36 chars (${len}): "${line}"`);
  }
}

async function assertTouchTargets(page, contextLabel) {
  const failures = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('main.screen button'));
    const bad = [];
    for (const btn of buttons) {
      const style = window.getComputedStyle(btn);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.height < 47.5 || rect.width < 47.5) {
        bad.push({
          text: (btn.textContent || btn.getAttribute('aria-label') || '').trim(),
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
        });
      }
    }
    return bad;
  });
  assert(
    failures.length === 0,
    `${contextLabel}: interactive targets below 48px: ${JSON.stringify(failures)}`,
  );
}

function buildSeedEntries() {
  const now = Date.now();
  const hour = 60 * 60 * 1000;
  const actionsLocal = [
    { type: 'addPlayer', id: 'prof-anna', name: 'Anna' },
    { type: 'addPlayer', id: 'prof-bram', name: 'Bram' },
    { type: 'setSeatOrder', seatOrder: ['prof-anna', 'prof-bram'] },
    { type: 'startRound', starterId: 'prof-anna' },
    { type: 'throw', dice: [5, 4] },
    { type: 'stop' },
    { type: 'throw', dice: [6, 5] },
    { type: 'throw', dice: [6, 4] },
    { type: 'stop' },
  ];
  const actionsOnline = [
    { type: 'addPlayer', id: 'client-anna', name: 'Anna' },
    { type: 'addPlayer', id: 'guest-b', name: 'B.' },
    { type: 'setSeatOrder', seatOrder: ['client-anna', 'guest-b'] },
    { type: 'startRound', starterId: 'client-anna' },
    { type: 'throw', dice: [2, 1] },
    { type: 'throw', dice: [5, 3] },
    { type: 'throw', dice: [6, 3] },
    { type: 'stop' },
  ];

  return [
    {
      id: 'local-evening-1',
      mode: 'local',
      startedAt: now - 3 * hour,
      endedAt: now - 2 * hour,
      rounds: 5,
      location: '',
      players: [
        {
          id: 'prof-anna',
          profileId: 'pid-anna',
          name: 'Anna',
          color: '#d9a441',
          sips: 7,
          lowest: 2,
          witch: 1,
          twentyOnes: 1,
          cowards: 1,
        },
        {
          id: 'prof-bram',
          profileId: 'pid-bram',
          name: 'Bram',
          color: '#4f8fd6',
          sips: 4,
          lowest: 1,
          witch: 0,
          twentyOnes: 0,
          cowards: 0,
        },
      ],
      actions: actionsLocal,
    },
    {
      id: 'online-evening-2',
      mode: 'online',
      startedAt: now - 5 * hour,
      endedAt: now - 4 * hour,
      rounds: 8,
      location: 'De Stamkroeg',
      players: [
        {
          id: 'client-anna',
          profileId: 'pid-anna',
          name: 'Anna',
          color: '#d9a441',
          sips: 9,
          lowest: 3,
          witch: 2,
          twentyOnes: 3,
          cowards: 0,
        },
        {
          id: 'guest-b',
          name: 'B.',
          color: '#5bb37a',
          sips: 5,
          lowest: 1,
          witch: 1,
          twentyOnes: 1,
          cowards: 0,
        },
      ],
      actions: actionsOnline,
    },
  ];
}

async function seedHistory(page, entries) {
  await page.evaluate(async (seed) => {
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
        tx.objectStore('keyval').put(seed, 'history');
        tx.objectStore('keyval').put({}, 'playerAliases');
        tx.oncomplete = () => {
          db.close();
          resolve(undefined);
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  }, entries);
}

async function runHistoryStats(baseUrl) {
  const browser = await launchBrowser();
  try {
    const context = await createMobileContext(browser);
    const page = await newMobilePage(context);

    await page.addInitScript(() => {
      window.__copiedTexts = [];
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: undefined,
      });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.__copiedTexts.push(text);
          },
        },
      });
    });

    await page.goto(baseUrl);
    await seedHistory(page, buildSeedEntries());
    await page.reload();

    await page.getByRole('button', { name: 'Speelgeschiedenis' }).click();
    await page.locator('h1', { hasText: 'Speelgeschiedenis' }).waitFor({ state: 'visible', timeout: 5000 });

    await page.getByRole('tab', { name: 'Spellen' }).waitFor({ state: 'visible', timeout: 5000 });
    const gameItems = page.locator('.history-list .history-item');
    assert((await gameItems.count()) === 2, `Expected 2 history entries, got ${await gameItems.count()}`);
    await assertTouchTargets(page, 'Games tab');

    await gameItems.first().click();
    await page.locator('.location-btn').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('.location-btn').click();
    await page.getByLabel('Locatie').fill('Café de Hoek');
    await page.getByRole('button', { name: 'Opslaan' }).click();
    await page.locator('.location-btn', { hasText: 'Café de Hoek' }).waitFor({ state: 'visible', timeout: 5000 });

    await page.getByRole('button', { name: 'Deel uitslag' }).click();
    await page.getByRole('button', { name: 'Gekopieerd!' }).waitFor({ state: 'visible', timeout: 5000 });
    const eveningExports = await page.evaluate(() => window.__copiedTexts);
    assert(eveningExports.length === 1, `Expected 1 copied evening export, got ${eveningExports.length}`);
    assertValidExport(eveningExports[0], 'Evening export');
    await assertTouchTargets(page, 'Detail view');

    await page.getByRole('button', { name: 'Terug' }).click();
    await page.getByRole('tab', { name: 'Spelers' }).click();
    await page.locator('.history-table tbody tr').first().waitFor({ state: 'visible', timeout: 5000 });
    assert((await page.locator('.history-table tbody tr').count()) === 3, 'Expected 3 player rows before linking');
    await assertTouchTargets(page, 'Players tab');

    await page.getByRole('button', { name: 'Online', exact: true }).click();
    assert((await page.locator('.history-table tbody tr').count()) === 2, 'Expected 2 online player rows');

    await page.getByRole('button', { name: 'Eén telefoon', exact: true }).click();
    assert((await page.locator('.history-table tbody tr').count()) === 2, 'Expected 2 local player rows');

    await page.getByRole('button', { name: 'Alles', exact: true }).click();
    assert((await page.locator('.history-table tbody tr').count()) === 3, 'Expected 3 combined player rows');

    await page.getByRole('button', { name: 'Koppelen B.' }).click();
    await page.locator('.sheet-drawer').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('.sheet-drawer button.player-row', { hasText: 'Bram' }).click();
    await page.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
    assert((await page.locator('.history-table tbody tr').count()) === 2, 'Expected 2 player rows after linking B. to Bram');

    await page.getByRole('tab', { name: 'Records' }).click();
    await page.locator('.record-plaque').first().waitFor({ state: 'visible', timeout: 5000 });
    const recordsText = await page.locator('main.screen').textContent();
    assert(recordsText && recordsText.includes('Café de Hoek'), 'Expected edited location Café de Hoek in location stats');
    assert(recordsText.includes('De Stamkroeg'), 'Expected De Stamkroeg in location stats');
    await assertTouchTargets(page, 'Records tab');

    await page.getByRole('button', { name: 'Deel totaalstand' }).click();
    await page.getByRole('button', { name: 'Gekopieerd!' }).waitFor({ state: 'visible', timeout: 5000 });
    const allExports = await page.evaluate(() => window.__copiedTexts);
    assert(allExports.length === 2, `Expected 2 copied exports total, got ${allExports.length}`);
    assertValidExport(allExports[1], 'Overall export');

    await page.locator('.record-plaque').first().click();
    await page.locator('.location-btn').waitFor({ state: 'visible', timeout: 5000 });

    assertNoPageErrors(page);
    console.log('[history-stats] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runHistoryStats).catch((err) => {
  console.error(err);
  process.exit(1);
});
