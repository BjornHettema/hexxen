import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  createProfile,
  installRiggedRandom,
  launchBrowser,
  newMobilePage,
  setQualityOff,
  withServer,
} from './helpers.mjs';

async function seedGameWithCockedThrow(page) {
  await page.evaluate(async () => {
    const now = Date.now();
    const record = {
      id: 'e2e-cocked-game',
      startedAt: now,
      profileIds: ['p-anna', 'p-bram'],
      table: {
        id: 't-e2e',
        name: 'E2E Table',
        shape: 'round',
        diameter: 120,
        length: 140,
        width: 80,
        seats: { 'p-anna': 0, 'p-bram': 0.5 },
        direction: 'cw',
        updatedAt: now,
      },
      actions: [
        { type: 'addPlayer', id: 'p-anna', name: 'Anna' },
        { type: 'addPlayer', id: 'p-bram', name: 'Bram' },
        { type: 'setSeatOrder', seatOrder: ['p-anna', 'p-bram'] },
        { type: 'startRound', starterId: 'p-anna' },
        { type: 'cockedThrow', cocked: [false, true] },
      ],
    };
    const profiles = [
      { id: 'p-anna', name: 'Anna', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips', createdAt: now },
      { id: 'p-bram', name: 'Bram', color: '#4f8fd6', diceStyle: 'casino', pipStyle: 'pips', createdAt: now },
    ];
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
        tx.objectStore('keyval').put(profiles, 'profiles');
        tx.objectStore('keyval').delete('pausedGames');
        tx.objectStore('keyval').put(record, 'currentGame');
        tx.oncomplete = () => {
          db.close();
          resolve(undefined);
        };
        tx.onerror = () => reject(tx.error);
      };
    });
  });
}

async function runM6Table(baseUrl) {
  const browser = await launchBrowser();
  try {
    const context = await createMobileContext(browser);
    const page = await newMobilePage(context);
    const failedRequests = [];

    page.on('requestfailed', (req) => {
      failedRequests.push(`requestfailed: ${req.url()} (${req.failure()?.errorText ?? 'unknown'})`);
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedRequests.push(`http ${res.status()}: ${res.url()}`);
      }
    });

    await page.goto(baseUrl);
    await page.locator('.home-backdrop').waitFor({ state: 'attached', timeout: 5000 });

    const bgInfo = await page.evaluate(async () => {
      const el = document.querySelector('.home-backdrop');
      const bg = el ? window.getComputedStyle(el).backgroundImage : '';
      const assets = [
        '/art/home-backdrop.webp',
        '/art/table-oak-albedo.webp',
        '/art/table-center-inlay.webp',
        '/art/plaque-07-twentyone.webp',
      ];
      const statuses = {};
      for (const path of assets) {
        const res = await fetch(path);
        statuses[path] = res.status;
      }
      return { bg, statuses };
    });

    assert(bgInfo.bg.includes('home-backdrop.webp'), `Expected home-backdrop.webp in backgroundImage, got ${bgInfo.bg}`);
    for (const [assetPath, status] of Object.entries(bgInfo.statuses)) {
      assert(status === 200, `Expected 200 for ${assetPath}, got ${status}`);
    }

    await page.getByRole('button', { name: 'Opgeslagen spelers' }).click();
    await page.getByRole('button', { name: /Nieuwe speler/ }).click();
    const diceStyleLabels = await page.locator('[aria-label="Stenen"] button').allTextContents();
    assert(
      diceStyleLabels.length === 3 &&
        diceStyleLabels[0]?.trim() === 'Standaard' &&
        diceStyleLabels[1]?.trim() === 'Casino' &&
        diceStyleLabels[2]?.trim() === 'Steen',
      `Expected dice styles [Standaard, Casino, Steen], got ${JSON.stringify(diceStyleLabels)}`,
    );
    await page.getByRole('button', { name: 'Annuleren' }).click();
    await page.getByRole('button', { name: 'Terug' }).click();

    await page.getByRole('button', { name: 'Spelen' }).click();
    await createProfile(page, 'Anna');
    await createProfile(page, 'Bram');
    await page.getByRole('button', { name: 'Start het spel' }).click();
    await page.locator('.pass-screen button.primary').click();

    const highCanvas = page.locator('canvas');
    await highCanvas.waitFor({ state: 'visible', timeout: 15000 });
    const highBox = await highCanvas.boundingBox();
    assert(highBox && highBox.width > 100 && highBox.height > 100, `Expected rendered canvas in high quality, got ${JSON.stringify(highBox)}`);
    await page.waitForTimeout(400);

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Instellingen' }).click();
    await page.getByRole('button', { name: 'Laag' }).click();
    await page.getByRole('button', { name: 'Sluiten' }).click();

    const lowCanvas = page.locator('canvas');
    await lowCanvas.waitFor({ state: 'visible', timeout: 10000 });
    const lowBox = await lowCanvas.boundingBox();
    assert(lowBox && lowBox.width > 100 && lowBox.height > 100, `Expected rendered canvas in low quality, got ${JSON.stringify(lowBox)}`);
    await page.waitForTimeout(300);

    await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('button', { name: 'Instellingen' }).click();
    await page.getByRole('button', { name: '3D uit' }).click();
    await page.getByRole('button', { name: 'Sluiten' }).click();
    await page.waitForTimeout(200);
    assert((await page.locator('canvas').count()) === 0, 'Expected canvas to be unmounted in 3D off mode');

    assertNoPageErrors(page);
    assert(failedRequests.length === 0, `Unexpected network failures:\n${failedRequests.join('\n')}`);
    await page.close();

    const riggedContext = await createMobileContext(browser);
    try {
      const riggedPage = await newMobilePage(riggedContext);
      await installRiggedRandom(riggedPage, [5, 3, 4, 1, 0]);
      await riggedPage.goto(baseUrl);
      await riggedPage.locator('.home-backdrop').waitFor({ state: 'attached', timeout: 5000 });
      await setQualityOff(riggedPage);
      await seedGameWithCockedThrow(riggedPage);
      await riggedPage.reload();

      await riggedPage.getByRole('button', { name: 'Verder spelen', exact: true }).click();
      await riggedPage.locator('.pass-screen button.primary').click();

      await riggedPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
      await riggedPage.locator('.hud-bottom .result').waitFor({ state: 'visible', timeout: 5000 });
      const score1 = (await riggedPage.locator('.hud-bottom .result').textContent())?.trim();
      assert(score1 === '64', `Expected 64 after throw-1 cocked rethrow, got ${score1}`);

      const hintAfterThrow1 = await riggedPage.locator('.hud-bottom .hint.small').textContent();
      assert(
        hintAfterThrow1 && !hintAfterThrow1.includes('Vasthouden al gebruikt'),
        `Expected holdUsed to remain false after cockedThrow, got hint: ${hintAfterThrow1}`,
      );

      await riggedPage.locator('button.die-chip').first().click();
      await riggedPage.getByRole('button', { name: 'Gooi 1 opnieuw' }).click();
      await riggedPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();

      const hintAfterHold = await riggedPage.locator('.hud-bottom .hint.small').textContent();
      assert(
        hintAfterHold && hintAfterHold.includes('Vasthouden al gebruikt'),
        `Expected holdUsed to be true after 1-die hold on throw 2, got hint: ${hintAfterHold}`,
      );

      await riggedPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
      await riggedPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
      await riggedPage.locator('.turn-done-pop .plaque-badge-21').waitFor({ state: 'visible', timeout: 5000 });

      assertNoPageErrors(riggedPage);
    } finally {
      await riggedContext.close();
    }
    console.log('[m6-table] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runM6Table).catch((err) => {
  console.error(err);
  process.exit(1);
});
