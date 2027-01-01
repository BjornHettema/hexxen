import {
  assert,
  assertNoPageErrors,
  launchBrowser,
  newMobilePage,
  withServer,
} from './helpers.mjs';

async function seedData(page) {
  const now = Date.now();
  const profiles = [
    {
      id: 'prof-anna',
      name: 'Anna',
      color: '#d9a441',
      diceStyle: 'standard',
      pipStyle: 'pips',
      createdAt: now - 5000,
    },
    {
      id: 'prof-bas',
      name: 'Bas',
      color: '#c4473a',
      diceStyle: 'standard',
      pipStyle: 'pips',
      createdAt: now - 4000,
    },
  ];
  const entries = [
    {
      id: 'local-badges-1',
      mode: 'local',
      startedAt: now - 60000,
      endedAt: now - 30000,
      rounds: 1,
      location: 'Cafe de Kroeg',
      players: [
        {
          id: 'prof-anna',
          profileId: 'prof-anna',
          name: 'Anna',
          color: '#d9a441',
          sips: 2,
          lowest: 1,
          witch: 1,
          twentyOnes: 0,
          cowards: 0,
        },
        {
          id: 'prof-bas',
          profileId: 'prof-bas',
          name: 'Bas',
          color: '#c4473a',
          sips: 1,
          lowest: 0,
          witch: 0,
          twentyOnes: 0,
          cowards: 0,
        },
      ],
      actions: [
        { type: 'addPlayer', id: 'prof-anna', name: 'Anna' },
        { type: 'addPlayer', id: 'prof-bas', name: 'Bas' },
        { type: 'startRound', starterId: 'prof-anna' },
        { type: 'throw', dice: [5, 2] },
        { type: 'throw', dice: [1, 1] },
        { type: 'stop' },
        { type: 'throw', dice: [6, 3] },
        { type: 'stop' },
      ],
    },
  ];

  await page.evaluate(
    async ({ seedProfiles, seedEntries }) => {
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
          tx.objectStore('keyval').put(seedProfiles, 'profiles');
          tx.objectStore('keyval').put(seedEntries, 'history');
          tx.objectStore('keyval').put({}, 'playerAliases');
          tx.objectStore('keyval').put({ lang: 'nl', quality: 'off', hideWhatsNew: true }, 'settings');
          tx.oncomplete = () => {
            db.close();
            resolve(undefined);
          };
          tx.onerror = () => reject(tx.error);
        };
      });
    },
    { seedProfiles: profiles, seedEntries: entries },
  );
}

await withServer(async (baseUrl) => {
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({
      locale: 'nl-NL',
      viewport: { width: 361, height: 720 },
    });
    const page = await newMobilePage(context);

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await seedData(page);
    await page.reload({ waitUntil: 'domcontentloaded' });

    await page.getByRole('button', { name: 'Spelers' }).click();
    const annaTrigger = page.getByRole('button', { name: 'Bekijk medailles van Anna' });
    await annaTrigger.waitFor({ state: 'visible' });
    const rowText = await annaTrigger.textContent();
    assert(rowText?.includes('1/9'), `Expected Anna to show 1/9 badges retroactively, got "${rowText}"`);

    const pillCheck = await page.evaluate(() => {
      const el = document.querySelector('.profile-badge-count');
      if (!el) return { found: false, clip: 0 };
      return { found: true, clip: el.scrollWidth - el.clientWidth };
    });
    assert(pillCheck.found && pillCheck.clip <= 1, `Expected .profile-badge-count to fit without clipping, got ${JSON.stringify(pillCheck)}`);

    const overflowBefore = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    assert(!overflowBefore, 'Profiles screen overflowed horizontally at 361x720');

    await annaTrigger.click();
    const sheet = page.locator('dialog[open]');
    await sheet.waitFor({ state: 'visible' });
    const sheetText = await sheet.textContent();
    assert(sheetText?.includes('1 van 9 ontgrendeld'), `Expected 1 van 9 ontgrendeld, got "${sheetText}"`);
    const medaillesCount = (sheetText?.match(/Medailles/g) ?? []).length;
    assert(medaillesCount === 1, `Expected Medailles heading once in ProfileTrophySheet, got ${medaillesCount}`);
    assert(sheetText?.includes('Pechvogel'), 'Expected Pechvogel medallion in trophy case');
    assert(sheetText?.includes('Geluksvogel'), 'Expected Geluksvogel silhouette in trophy case');
    assert(sheetText?.includes('Heksenketel'), 'Expected Heksenketel silhouette in trophy case');
    assert(sheetText?.includes('100 Slokken'), 'Expected 100 Slokken silhouette in trophy case');
    assert(sheetText?.includes('IJzeren Heks'), 'Expected IJzeren Heks silhouette in trophy case');
    assert(sheetText?.includes('High Roller'), 'Expected High Roller silhouette in trophy case');
    assert(sheetText?.includes('Glazen nodig?'), 'Expected Glazen nodig? silhouette in trophy case');
    assert(sheetText?.includes('Leerling'), 'Expected Leerling silhouette in trophy case');

    const overflowSheet = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    assert(!overflowSheet, 'Profile trophy sheet overflowed horizontally at 361x720');

    await sheet.locator('button.btn.block', { hasText: 'Sluiten' }).click();
    await page.getByRole('button', { name: 'Terug' }).click();

    await page.getByRole('button', { name: 'Geschiedenis' }).click();
    await page.locator('.history-item').first().click();
    await page.getByText('Behaalde medailles', { exact: true }).waitFor({ state: 'visible' });
    const historyBody = await page.locator('main.screen').textContent();
    assert(historyBody?.includes('Pechvogel'), 'Expected Pechvogel chip in History detail');

    const overflowHistory = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    assert(!overflowHistory, 'History detail overflowed horizontally at 361x720');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Deel scorekaart' }).click();
    const download = await downloadPromise;
    const filename = download.suggestedFilename();
    assert(/^hexxen-recap-\d{4}-\d{2}-\d{2}\.png$/.test(filename), `Unexpected recap filename: ${filename}`);
    const filePath = await download.path();
    assert(filePath, 'Expected downloaded PNG path');
    const fs = await import('node:fs');
    const buf = fs.readFileSync(filePath);
    assert(buf.length > 10000, `Expected non-trivial PNG size, got ${buf.length}`);
    const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < magic.length; i++) {
      assert(buf[i] === magic[i], `Invalid PNG magic byte at index ${i}`);
    }
    await page.getByRole('button', { name: 'Scorekaart opgeslagen!' }).waitFor({ state: 'visible', timeout: 5000 });

    assertNoPageErrors(page);
    console.log('PASS: retroactive badge unlock, 361x720 trophy sheet, History badges, and PNG recap card verified');
  } finally {
    await browser.close();
  }
});
