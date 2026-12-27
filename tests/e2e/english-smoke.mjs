import {
  assert,
  assertNoPageErrors,
  installRiggedRandom,
  launchBrowser,
  newMobilePage,
  saveFailureScreenshot,
  withServer,
} from './helpers.mjs';

async function dismissEnglishBig(page) {
  const big = page.locator('dialog.big-moment[open]');
  const visible = await big
    .waitFor({ state: 'visible', timeout: 2200 })
    .then(() => true)
    .catch(() => false);
  if (!visible) return false;
  const btn = big.locator('.big-actions button');
  await btn.waitFor({ state: 'visible', timeout: 5000 });
  await btn.click();
  await big.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  return true;
}

async function drainEnglishBig(page) {
  await page.waitForTimeout(80);
  while (await page.locator('dialog.big-moment[open]').isVisible().catch(() => false)) {
    await dismissEnglishBig(page);
  }
}

async function runEnglishSmoke(baseUrl) {
  const browser = await launchBrowser();
  const context = await browser.newContext({
    locale: 'en-GB',
    viewport: { width: 390, height: 844 },
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: baseUrl }).catch(() => {});
  const page = await newMobilePage(context);

  try {
    await installRiggedRandom(page, [0, 3, 2, 5, 1, 2, 0, 5, 2, 3, 4]);
    await page.goto(baseUrl);
    await page.getByRole('button', { name: 'English' }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: '3D off' }).click();
    await page.getByRole('button', { name: 'Back', exact: true }).click();

    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await page.getByRole('button', { name: /One phone/i }).click();
    await page.getByRole('button', { name: /New player/i }).click();
    await page.getByLabel('Name').fill('Alice');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: /New player/i }).click();
    await page.getByLabel('Name').fill('Bob');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await page.getByLabel('Location').fill('Red Lion');
    await page.getByRole('button', { name: 'Start the game' }).click();

    for (let turn = 0; turn < 2; turn++) {
      const passBtn = page.locator('.pass-screen button.primary');
      await passBtn.waitFor({ state: 'visible', timeout: 8000 });
      const passText = (await passBtn.textContent()) ?? '';
      assert(/I'm (Alice|Bob), let's roll!/.test(passText), `Expected English pass button, got "${passText}"`);
      await passBtn.click();

      if (turn === 0) {
        await page.getByRole('button', { name: 'Menu' }).click();
        const menuDialog = page.getByRole('dialog', { name: 'Menu' });
        await menuDialog.waitFor({ state: 'visible', timeout: 5000 });
        await menuDialog.getByRole('button', { name: 'Quit game' }).click();
        const exitDialog = page.getByRole('dialog', { name: 'Leave game?' });
        await exitDialog.waitFor({ state: 'visible', timeout: 5000 });
        assert(await exitDialog.getByRole('button', { name: 'Continue later' }).isVisible(), 'Expected Continue later button');
        assert(await exitDialog.getByRole('button', { name: 'End game' }).isVisible(), 'Expected End game button');
        await exitDialog.getByRole('button', { name: 'Close' }).click();
        await exitDialog.waitFor({ state: 'detached', timeout: 5000 });
        if (await menuDialog.isVisible().catch(() => false)) {
          await menuDialog.getByRole('button', { name: 'Close' }).click();
          await menuDialog.waitFor({ state: 'detached', timeout: 5000 });
        }
      }

      const throwBtn = page.locator('.hud-bottom button', { hasText: /^\s*Throw\s*$/ });
      await throwBtn.waitFor({ state: 'visible', timeout: 5000 });
      await throwBtn.click();
      await drainEnglishBig(page);

      const rerollBtn = page.getByRole('button', { name: 'Reroll both' });
      if (await rerollBtn.isVisible().catch(() => false)) {
        await rerollBtn.click();
        await throwBtn.waitFor({ state: 'visible', timeout: 5000 });
        await throwBtn.click();
        await drainEnglishBig(page);
      }

      const keepBtn = page.locator('button.pass-btn');
      await keepBtn.waitFor({ state: 'visible', timeout: 5000 });
      const keepText = (await keepBtn.textContent()) ?? '';
      assert(keepText.includes('Keep'), `Expected English Keep button, got "${keepText}"`);
      await keepBtn.click();

      const confirmKeep = page.locator('.confirm-sheet button', { hasText: 'End turn anyway' });
      if (
        await confirmKeep
          .waitFor({ state: 'visible', timeout: 250 })
          .then(() => true)
          .catch(() => false)
      ) {
        await confirmKeep.click();
      }
      if (turn === 1) {
        await dismissEnglishBig(page);
      }
      while (await page.locator('dialog.big-moment[open]').isVisible().catch(() => false)) {
        await dismissEnglishBig(page);
      }
    }

    const roundTitle = page.locator('#round-title');
    await roundTitle.waitFor({ state: 'visible', timeout: 10000 });
    const roundTitleText = await roundTitle.textContent();
    assert(roundTitleText === 'End of round 1', `Expected End of round 1, got "${roundTitleText}"`);

    await page.locator('.end-game-btn').click();
    await page.locator('.confirm-sheet button', { hasText: 'End game' }).click();

    await page.getByRole('heading', { name: 'Playing history' }).waitFor({ state: 'visible', timeout: 5000 });
    const body = (await page.locator('body').textContent()) ?? '';
    assert(body.includes('Red Lion'), `Expected English location detail to contain Red Lion, got ${body}`);
    assert(!body.includes('Speelgeschiedenis'), 'Unexpected Dutch text leaked into English History screen');

    await page.evaluate(() => {
      window.__hexxenCopied = '';
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            window.__hexxenCopied = text;
          },
        },
        configurable: true,
      });
    });
    await page.getByRole('button', { name: 'Share results' }).click();
    await page.getByRole('button', { name: 'Copied!' }).waitFor({ state: 'visible', timeout: 5000 });
    const exported = await page.evaluate(() => window.__hexxenCopied);
    assert(exported.includes('Player     Sip Low Wit  21 Chk'), `Expected English ASCII export header, got:\n${exported}`);
    assert(exported.includes('Chk=Chicken out'), `Expected English export legend, got:\n${exported}`);
    assert(exported.includes('1 round'), `Expected English singular round label, got:\n${exported}`);

    assertNoPageErrors(page);
    console.log('[english-smoke] PASS');
  } catch (err) {
    const shot = await saveFailureScreenshot(page, 'english-smoke');
    console.error(`[english-smoke] Saved failure screenshot: ${shot}`);
    throw err;
  } finally {
    await context.close();
    await browser.close();
  }
}

withServer(runEnglishSmoke).catch((err) => {
  console.error(err);
  process.exit(1);
});
