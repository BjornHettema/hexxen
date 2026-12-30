import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  dismissBig,
  installRiggedRandom,
  launchBrowser,
  newMobilePage,
  setQualityOff,
  withServer,
} from './helpers.mjs';

async function detectActiveThrower(hostPage, joinPage) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    for (const [activePage, otherPage] of [
      [hostPage, joinPage],
      [joinPage, hostPage],
    ]) {
      const passBtn = activePage.locator('.pass-screen button.primary');
      if (await passBtn.isVisible().catch(() => false)) {
        await passBtn.click();
        await activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 5000 });
        return { activePage, otherPage };
      }
      const throwBtn = activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
      if (await throwBtn.isVisible().catch(() => false)) {
        return { activePage, otherPage };
      }
    }
    await hostPage.waitForTimeout(150);
  }
  throw new Error('Timed out detecting active thrower');
}

async function runMultiPhone(baseUrl) {
  const browser = await launchBrowser();
  try {
    const hostCtx = await createMobileContext(browser);
    const joinCtx = await createMobileContext(browser);
    const hostPage = await newMobilePage(hostCtx);
    const joinPage = await newMobilePage(joinCtx);

    await installRiggedRandom(hostPage, [0, 0, 4, 3, 5, 2]);
    await installRiggedRandom(joinPage, [0, 0, 4, 3, 5, 2]);

    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await hostPage.getByRole('button', { name: /Nieuwe speler/ }).click();
    await hostPage.getByLabel('Naam').fill('Anna');
    await hostPage.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await hostPage.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });

    const codeLocator = hostPage.locator('.room-code');
    await codeLocator.waitFor({ state: 'visible', timeout: 10000 });
    const code = (await codeLocator.textContent())?.trim() ?? '';
    assert(/^[A-Z]{4}$/.test(code), `Expected 4-letter room code, got ${code}`);

    await hostPage.getByRole('button', { name: /Nieuwe speler/ }).click();
    await hostPage.getByLabel('Naam').fill('Chris');
    await hostPage.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await hostPage.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });

    await joinPage.goto(baseUrl);
    await setQualityOff(joinPage);
    await joinPage.locator('#home-code').fill(code);
    await joinPage.getByRole('button', { name: 'Meedoen' }).click();
    const inviteSheet = joinPage.locator('dialog.sheet-dialog.invite-sheet[open]');
    await inviteSheet.waitFor({ state: 'visible', timeout: 5000 });
    await inviteSheet.getByLabel('Naam').fill('Bram');
    await inviteSheet.locator('.color-pill').click();
    await inviteSheet.getByRole('button', { name: 'Blauw', exact: true }).click();
    await inviteSheet.getByRole('button', { name: 'Meedoen in lobby' }).click();
    await inviteSheet.waitFor({ state: 'detached', timeout: 5000 });

    await hostPage.locator('strong', { hasText: 'Spelers (3)' }).waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('strong', { hasText: 'Spelers (3)' }).waitFor({ state: 'visible', timeout: 10000 });

    await hostPage.getByRole('button', { name: 'Start het spel' }).click();

    const turn1 = await detectActiveThrower(hostPage, joinPage);
    await turn1.activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();

    const waitNotice = turn1.otherPage.locator('.big-moment .big-wait');
    await waitNotice.waitFor({ state: 'visible', timeout: 5000 });
    assert((await waitNotice.textContent())?.includes('Wachten tot'), 'Expected .big-wait on watching phone');

    const activeBig = turn1.activePage.locator('.big-moment');
    await activeBig.waitFor({ state: 'visible', timeout: 5000 });
    assert((await activeBig.locator('h2').textContent())?.includes('Jij bent de Heks!'), 'Expected Witch heading on active phone');
    const cheersBtn = activeBig.locator('.big-actions button', { hasText: /Proost!/ });
    await cheersBtn.waitFor({ state: 'visible', timeout: 5000 });
    const dismissedAt = Date.now();
    await cheersBtn.click();

    await turn1.otherPage.locator('.big-moment').waitFor({ state: 'hidden', timeout: 2000 });
    assert(Date.now() - dismissedAt < 2000, 'Expected dismiss relay to close .big-moment within 2s');

    await turn1.activePage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await turn1.activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await turn1.activePage.locator('button.pass-btn').click();

    const turn2 = await detectActiveThrower(hostPage, joinPage);
    await turn2.otherPage.locator('.watch-card').waitFor({ state: 'visible', timeout: 5000 });
    assert(!(await turn2.otherPage.locator('.watch-card .watch-result').isVisible().catch(() => false)), 'Expected no watch result before throw');

    await turn2.activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await turn2.otherPage.locator('.watch-card .watch-result').waitFor({ state: 'visible', timeout: 5000 });
    await turn2.activePage.locator('.hud-bottom .result').waitFor({ state: 'visible', timeout: 5000 });
    await turn2.activePage.waitForTimeout(100);
    if (await turn2.activePage.locator('.big-moment').isVisible().catch(() => false)) {
      await dismissBig(turn2.activePage);
      await turn2.otherPage.locator('.big-moment').waitFor({ state: 'hidden', timeout: 2500 }).catch(() => {});
    }

    await hostPage.getByRole('button', { name: 'Menu' }).click();
    await hostPage.getByRole('button', { name: /Laatste actie ongedaan maken/ }).click();

    await turn2.otherPage.locator('.watch-card .watch-result').waitFor({ state: 'hidden', timeout: 5000 });
    await turn2.activePage.locator('.hud-bottom .result').waitFor({ state: 'hidden', timeout: 5000 });

    assertNoPageErrors(hostPage);
    assertNoPageErrors(joinPage);
    console.log('[multi-phone] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runMultiPhone).catch((err) => {
  console.error(err);
  process.exit(1);
});
