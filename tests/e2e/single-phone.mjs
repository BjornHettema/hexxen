import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  createProfile,
  dismissBig,
  launchBrowser,
  maybeConfirmKeepLowest,
  newMobilePage,
  setQualityOff,
  withServer,
} from './helpers.mjs';

async function throwUntilSettled3d(page) {
  const throwBtn = page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
  await throwBtn.waitFor({ state: 'visible', timeout: 10000 });
  await throwBtn.click();
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (await page.locator('.big-moment').isVisible().catch(() => false)) {
      await dismissBig(page);
      continue;
    }
    if (await page.locator('.hud-bottom .action-row').isVisible().catch(() => false)) {
      await page.waitForTimeout(100);
      while (await page.locator('.big-moment').isVisible().catch(() => false)) {
        await dismissBig(page);
      }
      return;
    }
    if (await throwBtn.isVisible().catch(() => false)) {
      if (await page.locator('.big-moment').isVisible().catch(() => false)) {
        await dismissBig(page);
        continue;
      }
      await throwBtn.click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(100);
      continue;
    }
    await page.waitForTimeout(150);
  }
  throw new Error('Timed out waiting for 3D throw to settle');
}

async function throw3dOff(page) {
  const throwBtn = page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
  await throwBtn.waitFor({ state: 'visible', timeout: 5000 });
  await throwBtn.click();
  await page.waitForTimeout(80);
  while (await page.locator('.big-moment').isVisible().catch(() => false)) {
    await dismissBig(page);
  }
}

async function playQuickTurn3dOff(page, isLastInRound) {
  await throw3dOff(page);
  await page.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
  await throw3dOff(page);
  await page.locator('button.pass-btn').click();
  await maybeConfirmKeepLowest(page);
  if (isLastInRound) {
    await dismissBig(page);
  }
  while (await page.locator('.big-moment').isVisible().catch(() => false)) {
    await dismissBig(page);
  }
}

async function runSinglePhone(baseUrl) {
  const browser = await launchBrowser();
  try {
    const context = await createMobileContext(browser);
    const page = await newMobilePage(context);

    await page.goto(baseUrl);
    await page.getByRole('button', { name: 'Spelen' }).click();
    await page.getByRole('button', { name: /Eén telefoon/ }).click();

    await createProfile(page, 'Anna');
    await createProfile(page, 'Bram');
    await page.getByRole('button', { name: 'Verder' }).click();
    await page.getByRole('button', { name: 'Start het spel' }).click();

    await page.locator('.pass-screen button.primary').click();
    await throwUntilSettled3d(page);
    await page.locator('button.die-chip').first().click();
    await page.getByRole('button', { name: 'Gooi 1 opnieuw' }).click();
    await throwUntilSettled3d(page);
    await page.locator('button.pass-btn').click();
    while (await page.locator('.big-moment').isVisible().catch(() => false)) {
      await dismissBig(page);
    }

    await page.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 8000 });
    await page.locator('.pass-screen button.primary').click();
    await throwUntilSettled3d(page);
    await page.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await throwUntilSettled3d(page);
    await page.locator('button.pass-btn').click();
    await maybeConfirmKeepLowest(page);
    await dismissBig(page);
    while (await page.locator('.big-moment').isVisible().catch(() => false)) {
      await dismissBig(page);
    }

    const round1Title = await page.locator('#round-title').textContent();
    assert(round1Title === 'Einde ronde 1', `Expected Einde ronde 1, got ${round1Title}`);

    await page.locator('.end-game-btn').click();
    await page.locator('.confirm-sheet button', { hasText: 'Spel beëindigen' }).click();
    await page.getByRole('button', { name: 'Terug' }).click();
    await page.getByRole('button', { name: 'Terug' }).click();

    await setQualityOff(page);
    await page.getByRole('button', { name: 'Spelen' }).click();
    await page.getByRole('button', { name: /Eén telefoon/ }).click();
    await page.getByRole('button', { name: 'Verder' }).click();
    await page.getByRole('button', { name: 'Start het spel' }).click();

    await page.locator('.pass-screen button.primary').click();
    await playQuickTurn3dOff(page, false);
    await page.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 8000 });
    await page.locator('.pass-screen button.primary').click();
    await playQuickTurn3dOff(page, true);
    assert((await page.locator('#round-title').textContent()) === 'Einde ronde 1', 'Expected Einde ronde 1 in 3D off');

    await page.getByRole('button', { name: 'Start ronde 2' }).click();
    const sbText = await page.locator('.scoreboard').textContent();
    assert(sbText && sbText.includes('Ronde 2'), `Expected Ronde 2 on scoreboard, got ${sbText}`);

    await playQuickTurn3dOff(page, false);
    await page.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 8000 });
    await page.locator('.pass-screen button.primary').click();
    await playQuickTurn3dOff(page, true);
    assert((await page.locator('#round-title').textContent()) === 'Einde ronde 2', 'Expected Einde ronde 2');

    await page.locator('.end-game-btn').click();
    await page.locator('.confirm-sheet button', { hasText: 'Spel beëindigen' }).click();

    await page.locator('h1', { hasText: 'Speelgeschiedenis' }).waitFor({ state: 'visible', timeout: 5000 });
    const historyText = await page.locator('main.screen').textContent();
    assert(historyText && historyText.includes('2 rondes'), `Expected 2 rondes in history, got ${historyText}`);
    assert(historyText.includes('Anna') && historyText.includes('Bram'), 'Expected Anna and Bram in history');

    assertNoPageErrors(page);
    console.log('[single-phone] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runSinglePhone).catch((err) => {
  console.error(err);
  process.exit(1);
});
