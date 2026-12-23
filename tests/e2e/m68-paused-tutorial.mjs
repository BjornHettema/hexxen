import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  createProfile,
  launchBrowser,
  newMobilePage,
  setQualityOff,
  withServer,
} from './helpers.mjs';

async function startAndPauseLocalGame(page, existing) {
  await page.getByRole('button', { name: 'Spelen', exact: true }).click();
  await page.getByRole('button', { name: /Eén telefoon/ }).click();
  if (!existing) {
    await createProfile(page, 'Anna');
    await createProfile(page, 'Bram');
  } else {
    for (const name of ['Anna', 'Bram']) {
      const box = page.locator('[role="checkbox"]', { hasText: name });
      if ((await box.getAttribute('aria-checked')) !== 'true') await box.click();
    }
  }
  await page.getByRole('button', { name: 'Verder' }).click();
  await page.getByRole('button', { name: 'Start het spel' }).click();
  await page.locator('.pass-screen button.primary').click();
  await page.getByRole('button', { name: 'Menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await menu.waitFor({ state: 'visible', timeout: 5000 });
  await menu.getByRole('button', { name: 'Stoppen met spel' }).click();
  const exit = page.getByRole('dialog', { name: 'Spel verlaten?' });
  await exit.waitFor({ state: 'visible', timeout: 5000 });
  assert((await exit.getByRole('button', { name: 'Annuleren' }).count()) === 0, 'Expected no Cancel button in LocalExitSheet');
  await exit.getByRole('button', { name: 'Opslaan & stoppen' }).click();
  const confirmSave = page.locator('dialog.sheet-dialog.confirm-sheet[open]');
  await confirmSave.waitFor({ state: 'visible', timeout: 5000 });
  await confirmSave.getByRole('button', { name: 'Opslaan & stoppen' }).click();
  await exit.waitFor({ state: 'detached', timeout: 5000 });
}

async function runM68PausedAndTutorial(baseUrl) {
  const browser = await launchBrowser();
  try {
    const context = await createMobileContext(browser);
    const page = await newMobilePage(context);

    await page.goto(baseUrl);
    await setQualityOff(page);

    await startAndPauseLocalGame(page, false);
    await page.getByRole('button', { name: 'Verder spelen', exact: true }).waitFor({ state: 'visible', timeout: 5000 });

    await startAndPauseLocalGame(page, true);
    await page.getByRole('button', { name: 'Verder spelen (2)' }).click();

    const pausedSheet = page.getByRole('dialog', { name: 'Gepauzeerde spellen' });
    await pausedSheet.waitFor({ state: 'visible', timeout: 5000 });
    assert((await pausedSheet.locator('li').count()) === 2, 'Expected 2 paused games listed');

    await pausedSheet.locator('li').first().getByRole('button', { name: 'Weggooien' }).click();
    const confirmDiscard = page.locator('dialog.sheet-dialog.confirm-sheet[open]');
    await confirmDiscard.waitFor({ state: 'visible', timeout: 5000 });
    await confirmDiscard.getByRole('button', { name: 'Weggooien' }).click();
    await confirmDiscard.waitFor({ state: 'detached', timeout: 5000 });
    assert((await pausedSheet.locator('li').count()) === 1, 'Expected 1 paused game remaining after discard');

    await pausedSheet.locator('li').first().getByRole('button', { name: 'Verder' }).click();
    await page.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('.pass-screen button.primary').click();
    await page.getByRole('button', { name: 'Menu' }).click();
    const menu2 = page.getByRole('dialog', { name: 'Menu' });
    await menu2.waitFor({ state: 'visible', timeout: 5000 });
    await menu2.getByRole('button', { name: 'Stoppen met spel' }).click();
    const exit2 = page.getByRole('dialog', { name: 'Spel verlaten?' });
    await exit2.waitFor({ state: 'visible', timeout: 5000 });
    await exit2.getByRole('button', { name: 'Beëindigen & stoppen' }).click();
    const confirmEnd = page.locator('dialog.sheet-dialog.confirm-sheet[open]');
    await confirmEnd.waitFor({ state: 'visible', timeout: 5000 });
    await confirmEnd.getByRole('button', { name: 'Beëindigen & stoppen' }).click();
    await confirmEnd.waitFor({ state: 'detached', timeout: 5000 });

    assert((await page.getByRole('button', { name: 'Uitleg', exact: true }).count()) === 0, 'Expected no Tutorial button on Home');
    await page.getByRole('button', { name: 'Spelregels' }).click();
    await page.getByRole('button', { name: 'Interactieve uitleg starten' }).waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('button', { name: 'Interactieve uitleg starten' }).click();
    await page.locator('.tutorial-coach').waitFor({ state: 'visible', timeout: 5000 });

    for (let i = 1; i <= 7; i++) {
      assert((await page.locator('.tutorial-coach').textContent())?.includes(`Stap ${i} / 8`), `Expected step ${i}`);
      if (i === 1) {
        await page.locator('.tutorial-coach button.die-chip').nth(1).waitFor({ state: 'visible', timeout: 5000 });
        await page.locator('.tutorial-coach button.die-chip').nth(1).click();
        assert(await page.locator('.tutorial-coach button.pass-btn').isDisabled(), 'Expected Keep disabled when 1 die selected in tutorial');
        await page.locator('.tutorial-coach').getByRole('button', { name: 'Gooi 1 opnieuw' }).click();
        await page.locator('.tutorial-coach .result', { hasText: '65' }).waitFor({ state: 'visible', timeout: 5000 });
      }
      const nextBtn = page.locator('.tutorial-coach').getByRole('button', { name: 'Volgende' });
      await nextBtn.waitFor({ state: 'visible', timeout: 5000 });
      await nextBtn.click();
    }
    assert((await page.locator('.tutorial-coach').textContent())?.includes('Stap 8 / 8'), 'Expected step 8');
    await page.locator('.tutorial-coach').getByRole('button', { name: 'Klaar' }).click();
    await page.locator('h1', { hasText: 'Spelregels' }).waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('button', { name: 'Terug' }).click();

    await page.getByRole('button', { name: 'Speelgeschiedenis' }).click();
    await page.locator('h1', { hasText: 'Speelgeschiedenis' }).waitFor({ state: 'visible', timeout: 5000 });
    assert((await page.locator('main.screen').textContent())?.includes('Nog geen'), 'Expected tutorial not saved to History');

    assertNoPageErrors(page);
    await context.close();
    console.log('[m68-paused-tutorial] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runM68PausedAndTutorial).catch((err) => {
  console.error(err);
  process.exit(1);
});
