import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  createProfile,
  installRiggedRandom,
  launchBrowser,
  newMobilePage,
  readShareLink,
  setQualityOff,
  withServer,
} from './helpers.mjs';

async function dismissAnyBig(pageA, pageB) {
  await pageA.waitForTimeout(100);
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const aVis = await pageA.locator('.big-moment').isVisible().catch(() => false);
    const bVis = await pageB.locator('.big-moment').isVisible().catch(() => false);
    if (!aVis && !bVis) return;
    for (const p of [pageA, pageB]) {
      const btn = p.locator('.big-moment .big-actions button');
      if (await btn.isVisible().catch(() => false)) {
        await btn.click().catch(() => {});
      }
    }
    await pageA.waitForTimeout(150);
  }
}

async function runUnifiedLobby(baseUrl) {
  const browser = await launchBrowser();
  const hostCtx = await createMobileContext(browser);
  const joinCtx = await createMobileContext(browser);
  const hostPage = await newMobilePage(hostCtx);
  const joinPage = await newMobilePage(joinCtx);

  try {
    await installRiggedRandom(hostPage, [0, 5, 2, 4, 3, 5, 1, 4, 2]);
    await installRiggedRandom(joinPage, [5, 1, 4, 2, 5, 2, 4, 3]);

    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);

    await hostPage.setViewportSize({ width: 361, height: 720 });
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await hostPage.locator('.play-qr-bar .room-code').waitFor({ state: 'visible', timeout: 10000 });
    const draftCode = (await hostPage.locator('.play-qr-bar .room-code').textContent())?.trim() ?? '';
    assert(/^[A-Z]{4}$/.test(draftCode), `Expected Always-Ready 4-letter draft code, got "${draftCode}"`);
    const qrFit = await hostPage.evaluate(() => {
      const codeEl = document.querySelector('.play-qr-bar .room-code');
      const barEl = document.querySelector('.play-qr-bar');
      if (!codeEl || !barEl) return null;
      const rect = codeEl.getBoundingClientRect();
      return {
        codeHeight: rect.height,
        codeClip: codeEl.scrollWidth - codeEl.clientWidth,
        barClip: barEl.scrollWidth - barEl.clientWidth,
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    assert(qrFit && qrFit.codeHeight < 36 && qrFit.codeClip <= 1 && qrFit.barClip <= 1 && qrFit.pageOverflow <= 0, `Expected 4-letter QR code to fit cleanly at 361x720, got ${JSON.stringify(qrFit)}`);
    await hostPage.setViewportSize({ width: 390, height: 844 });
    await hostPage.locator('.qr-mini-btn').click();
    const miniInvite = hostPage.locator('dialog.sheet-dialog[open]').filter({ has: hostPage.locator('.room-code') });
    await miniInvite.waitFor({ state: 'visible', timeout: 5000 });
    assert((await miniInvite.locator('svg').count()) > 0, 'Expected enlarged QR svg in RoomInviteSheet');
    await miniInvite.locator('button.btn.primary.block', { hasText: 'Sluiten' }).click();
    await miniInvite.waitFor({ state: 'detached', timeout: 5000 });
    await hostPage.locator('.topbar').getByRole('button', { name: 'Terug' }).click();
    await hostPage.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 5000 });

    await hostCtx.setOffline(true);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await createProfile(hostPage, 'Anna');
    await createProfile(hostPage, 'Bram');
    await hostPage.locator('#setup-location').fill('De Kroeg');
    await hostPage.getByRole('button', { name: 'Start het spel' }).click();

    await hostPage.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 5000 });
    const firstPassText = (await hostPage.locator('.pass-screen button.primary').textContent()) ?? '';
    const firstName = firstPassText.includes('Bram') ? 'Bram' : 'Anna';
    const secondName = firstName === 'Bram' ? 'Anna' : 'Bram';
    await hostPage.locator('.pass-screen button.primary').click();
    await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await hostPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await hostPage.locator('button.pass-btn').click();
    await hostPage.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 8000 });
    const passText = (await hostPage.locator('.pass-screen button.primary').textContent()) ?? '';
    assert(passText.includes(secondName), `Expected ${secondName} pass screen after offline turn 1, got "${passText}"`);

    await hostCtx.setOffline(false);
    await hostPage.locator('.pass-screen button.primary').click();
    await hostPage.getByRole('button', { name: 'Menu' }).click();
    const menu = hostPage.getByRole('dialog', { name: 'Menu' });
    await menu.waitFor({ state: 'visible', timeout: 5000 });
    await menu.getByRole('button', { name: 'Andere telefoons uitnodigen' }).click();

    const inviteSheet = hostPage.locator('dialog.sheet-dialog[open]').filter({ has: hostPage.locator('.room-code') });
    await inviteSheet.waitFor({ state: 'visible', timeout: 10000 });
    const code = (await inviteSheet.locator('.room-code').textContent())?.trim() ?? '';
    assert(/^[A-Z]{4}$/.test(code), `Expected 4-letter promoted room code, got "${code}"`);
    assert((await inviteSheet.locator('svg').count()) > 0, 'Expected QR svg inside RoomInviteSheet');
    const inviteLink = await readShareLink(hostPage, inviteSheet.locator('.lobby-code button.btn.small'));
    await inviteSheet.locator('button.btn.primary.block', { hasText: 'Sluiten' }).click();
    await inviteSheet.waitFor({ state: 'detached', timeout: 5000 });

    await joinPage.goto(baseUrl);
    await setQualityOff(joinPage);
    await joinPage.goto(inviteLink);
    const joinInvite = joinPage.locator('dialog.sheet-dialog.invite-sheet[open]');
    await joinInvite.waitFor({ state: 'visible', timeout: 5000 });

    const seatRadio = joinInvite.getByRole('radio', { name: new RegExp(`Plek overnemen: ${secondName}`) });
    await seatRadio.waitFor({ state: 'visible', timeout: 5000 });
    await seatRadio.click();
    assert((await seatRadio.getAttribute('aria-checked')) === 'true', `Expected ${secondName} seat radio checked`);
    const nameInput = joinInvite.getByLabel('Naam');
    if (await nameInput.isVisible().catch(() => false)) {
      await nameInput.fill(secondName);
    }
    await joinInvite.getByRole('button', { name: `Plek overnemen: ${secondName}` }).click();
    await joinInvite.waitFor({ state: 'detached', timeout: 5000 });

    await joinPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
    await hostPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });

    await joinPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 8000 });
    await hostPage.locator('.watch-card').waitFor({ state: 'visible', timeout: 8000 });

    await joinPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await joinPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await joinPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await joinPage.locator('button.pass-btn').click();
    const confirmKeep = joinPage.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
    if (await confirmKeep.waitFor({ state: 'visible', timeout: 300 }).then(() => true).catch(() => false)) {
      await confirmKeep.click();
    }
    await dismissAnyBig(hostPage, joinPage);

    await hostPage.locator('#round-title').waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('#round-title').waitFor({ state: 'visible', timeout: 10000 });
    assert((await hostPage.locator('#round-title').textContent()) === 'Einde ronde 1', 'Expected Einde ronde 1 on host');
    assert((await joinPage.locator('#round-title').textContent()) === 'Einde ronde 1', 'Expected Einde ronde 1 on joiner');

    assertNoPageErrors(
      hostPage,
      (err) => err.includes('ERR_INTERNET_DISCONNECTED') || err.includes('ERR_FAILED'),
    );
    assertNoPageErrors(joinPage);
    console.log('[unified-lobby] PASS');
  } finally {
    await hostCtx.close();
    await joinCtx.close();
    await browser.close();
  }
}

withServer(runUnifiedLobby).catch((err) => {
  console.error(err);
  process.exit(1);
});
