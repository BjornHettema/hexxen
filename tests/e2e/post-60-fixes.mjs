import {
  E2E_ADMIN_KEY,
  assert,
  assertNoPageErrors,
  createMobileContext,
  createProfile,
  dismissBig,
  installRiggedRandom,
  launchBrowser,
  newMobilePage,
  setQualityOff,
  withServer,
} from './helpers.mjs';

async function throwOff(page) {
  const throwBtn = page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
  await throwBtn.waitFor({ state: 'visible', timeout: 5000 });
  await throwBtn.click();
}

async function runPost60Fixes(baseUrl) {
  const browser = await launchBrowser();
  try {
    const queue = [
      0,
      0, 0,
      1, 0,
      1, 0,
      3, 3,
      1, 0,
      1, 0,
    ];
    const ctx = await createMobileContext(browser);
    const page = await newMobilePage(ctx);
    await installRiggedRandom(page, queue);

    await page.goto(baseUrl);
    await setQualityOff(page);
    await page.getByRole('button', { name: 'Spelen' }).click();
    await createProfile(page, 'Anna');
    await createProfile(page, 'Bram');

    await page.locator('#setup-location').fill('Café de Hoek');
    await page.getByRole('button', { name: 'Start het spel' }).click();

    await page.locator('.pass-screen button.primary').click();
    const ringBefore = (await page.locator('.throw-ring').textContent())?.trim();
    assert(ringBefore === '0/3', `Expected ThrowRing 0/3 before throw 1, got ${ringBefore}`);

    await throwOff(page);
    await dismissBig(page, /Proost!/, /Jij bent de Heks!/);

    const ringAfter1 = (await page.locator('.throw-ring').textContent())?.trim();
    assert(ringAfter1 === '1/3', `Expected ThrowRing 1/3 after throw 1, got ${ringAfter1}`);

    const keepBtn = page.locator('button.pass-btn');
    assert(!(await keepBtn.isDisabled()), 'Expected Keep enabled with 0 dice tapped');
    await page.locator('button.die-chip').first().click();
    assert(await keepBtn.isDisabled(), 'Expected Keep disabled when 1 die is selected to reroll');
    await page.locator('button.die-chip').first().click();
    assert(!(await keepBtn.isDisabled()), 'Expected Keep re-enabled after deselecting die');

    await page.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await throwOff(page);
    await page.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await throwOff(page);

    const p2Btn = page.locator('.pass-screen button.primary');
    await p2Btn.waitFor({ state: 'visible', timeout: 8000 });
    await p2Btn.click();

    await throwOff(page);
    await page.locator('.big-moment.witchDouble').waitFor({ state: 'visible', timeout: 5000 });
    assert(
      (await page.locator('.big-double-score').textContent())?.trim() === '44',
      'Expected rolled double score 44 visible inside witchDouble popup',
    );
    await dismissBig(page, /Proost!/, /Dubbel: Anna drinkt!/);

    await page.locator('button.pass-btn').click();
    await page.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' }).click();
    await dismissBig(page, /Verder/, /Laf!/);
    await dismissBig(page, /Verder/, /Bram drinkt!/);
    assert((await page.locator('#round-title').textContent()) === 'Einde ronde 1', 'Expected Einde ronde 1');

    await page.getByRole('button', { name: 'Start ronde 2' }).click();
    await throwOff(page);
    const badgeBox = await page.locator('.plaque-badge-21').boundingBox();
    assert(badgeBox && badgeBox.width >= 120, `Expected .plaque-badge-21 width >= 120, got ${JSON.stringify(badgeBox)}`);
    await page.locator('button.pass-btn').click();

    await page.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 8000 });
    await page.locator('.pass-screen button.primary').click();

    const layout = await page.evaluate(() => {
      const scoreCell = document.querySelector('.scoreboard li .score')?.getBoundingClientRect();
      const sipsCell = document.querySelector('.scoreboard li .sips')?.getBoundingClientRect();
      const lowCell = document.querySelector('.sb-lowest-score')?.getBoundingClientRect();
      const hudBtns = [...document.querySelectorAll('.hud-top .hud-right > *')].map((el) => {
        const r = el.getBoundingClientRect();
        return { cx: r.left + r.width / 2, top: r.top };
      });
      return { scoreCell, sipsCell, lowCell, hudBtns };
    });
    assert(layout.scoreCell && layout.sipsCell && layout.lowCell, 'Expected scoreboard cells');
    const scoreCx = layout.scoreCell.left + layout.scoreCell.width / 2;
    const lowCx = layout.lowCell.left + layout.lowCell.width / 2;
    const sipsCx = layout.sipsCell.left + layout.sipsCell.width / 2;
    assert(
      Math.abs(lowCx - scoreCx) < 4,
      `Expected lowest score aligned with score column (${scoreCx}), got ${lowCx} (sips ${sipsCx})`,
    );
    assert(layout.hudBtns.length >= 2, 'Expected at least 2 right HUD items');
    for (let i = 1; i < layout.hudBtns.length; i++) {
      assert(Math.abs(layout.hudBtns[i].cx - layout.hudBtns[0].cx) < 2, 'Expected .hud-right items vertically aligned');
      assert(layout.hudBtns[i].top > layout.hudBtns[i - 1].top, 'Expected .hud-right items stacked top to bottom');
    }

    await throwOff(page);
    await page.locator('button.pass-btn').click();
    await page.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' }).click();

    const all21 = page.locator('.big-moment.allTwentyOne');
    await all21.waitFor({ state: 'visible', timeout: 5000 });
    const glowBoxShadow = await page.evaluate(() => {
      const el = document.querySelector('.edge-glow');
      return el ? getComputedStyle(el).boxShadow : '';
    });
    assert(glowBoxShadow && !glowBoxShadow.includes('0px 0px 0px'), `Expected soft .edge-glow without hard border, got ${glowBoxShadow}`);
    assert((await all21.textContent())?.includes('Iedereen 21!'), 'Expected all-21 celebration title');
    await dismissBig(page, /Proost!/, /Iedereen 21!/);

    await page.locator('.end-game-btn').click();
    await page.locator('.confirm-sheet button', { hasText: 'Spel beëindigen' }).click();
    await page.locator('h1', { hasText: 'Speelgeschiedenis' }).waitFor({ state: 'visible', timeout: 5000 });
    assert((await page.locator('main.screen').textContent())?.includes('Café de Hoek'), 'Expected pre-game location saved in History');

    const fbPost = await fetch(`${baseUrl}/api/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'idea',
        message: 'Test feedback from E2E suite',
        author: 'Bjorn',
        context: { screen: 'game', round: 2 },
      }),
    });
    assert(fbPost.ok, `Expected POST /api/feedback 200, got ${fbPost.status}`);
    const { id: fbId } = await fbPost.json();
    assert(typeof fbId === 'string' && fbId.length > 0, 'Expected feedback id');

    const fbListNoAuth = await fetch(`${baseUrl}/api/feedback`);
    assert(fbListNoAuth.status === 401, `Expected unauthenticated GET /api/feedback 401, got ${fbListNoAuth.status}`);

    const fbListQuery = await fetch(`${baseUrl}/api/feedback?key=${encodeURIComponent(E2E_ADMIN_KEY)}`);
    assert(fbListQuery.status === 401, `Expected query-key GET /api/feedback 401, got ${fbListQuery.status}`);

    const fbList = await fetch(`${baseUrl}/api/feedback`, {
      headers: { 'X-Admin-Key': E2E_ADMIN_KEY },
    });
    assert(fbList.ok, `Expected GET /api/feedback 200, got ${fbList.status}`);
    const { items } = await fbList.json();
    assert(items.some((x) => x.id === fbId && x.message === 'Test feedback from E2E suite'), 'Expected feedback item in list');

    const fbDel = await fetch(`${baseUrl}/api/feedback/${fbId}`, {
      method: 'DELETE',
      headers: { 'X-Admin-Key': E2E_ADMIN_KEY },
    });
    assert(fbDel.ok, `Expected DELETE /api/feedback/${fbId} 200, got ${fbDel.status}`);

    const vapidRes = await fetch(`${baseUrl}/api/push/vapid-key`);
    assert(vapidRes.ok, `Expected GET /api/push/vapid-key 200, got ${vapidRes.status}`);
    const vapidJson = await vapidRes.json();
    assert(vapidJson.enabled === true && typeof vapidJson.publicKey === 'string', 'Expected VAPID public key');

    assertNoPageErrors(page);
    await ctx.close();

    const hostCtx = await createMobileContext(browser);
    const joinCtx = await createMobileContext(browser);
    const hostPage = await hostCtx.newPage();
    const hostErrors = [];
    hostPage.on('pageerror', (err) => hostErrors.push(`pageerror: ${err.message}`));
    hostPage.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('ERR_INTERNET_DISCONNECTED')) {
        hostErrors.push(`console.error: ${msg.text()}`);
      }
    });
    const joinPage = await joinCtx.newPage();
    const joinErrors = [];
    joinPage.on('pageerror', (err) => joinErrors.push(`pageerror: ${err.message}`));
    joinPage.on('console', (msg) => {
      if (msg.type() === 'error' && !msg.text().includes('ERR_INTERNET_DISCONNECTED')) {
        joinErrors.push(`console.error: ${msg.text()}`);
      }
    });

    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await hostPage.getByRole('button', { name: /Nieuwe speler/ }).click();
    await hostPage.getByLabel('Naam').fill('Anna');
    await hostPage.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await hostPage.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
    await hostPage.getByRole('button', { name: 'Andere telefoons uitnodigen' }).click();
    await hostPage.locator('.room-code').waitFor({ state: 'visible', timeout: 10000 });

    const code = (await hostPage.locator('.room-code').textContent())?.trim() ?? '';
    assert(/^[A-Z]{4}$/.test(code), `Expected 4-letter room code, got ${code}`);
    await hostPage.locator('#lobby-location').fill('De Stamkroeg');
    await hostPage.locator('#lobby-location').blur();

    await joinPage.goto(baseUrl);
    await setQualityOff(joinPage);
    await joinPage.locator('#home-code').fill(code);
    await joinPage.getByRole('button', { name: 'Meedoen' }).click();
    const inviteSheet = joinPage.locator('dialog.sheet-dialog.invite-sheet[open]');
    await inviteSheet.waitFor({ state: 'visible', timeout: 5000 });
    await inviteSheet.getByLabel('Naam').fill('Bram');
    await inviteSheet.getByRole('button', { name: 'Blauw', exact: true }).click();
    await inviteSheet.getByRole('button', { name: 'Meedoen in lobby' }).click();
    await inviteSheet.waitFor({ state: 'detached', timeout: 5000 });

    await hostPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('strong', { hasText: 'De Stamkroeg' }).waitFor({ state: 'visible', timeout: 10000 });

    await hostPage.getByRole('button', { name: 'Start het spel' }).click();
    await hostPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });

    const throwBtnSel = '.hud-bottom button';
    const firstRole = await Promise.race([
      hostPage.locator(throwBtnSel, { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 10000 }).then(() => 'host'),
      joinPage.locator(throwBtnSel, { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 10000 }).then(() => 'join'),
    ]);
    const witchPage = firstRole === 'host' ? hostPage : joinPage;
    const witchCtx = firstRole === 'host' ? hostCtx : joinCtx;
    const otherPage = firstRole === 'host' ? joinPage : hostPage;

    const rigNow = async (page, values) => {
      await page.evaluate((queue) => {
        const items = [...queue];
        const orig = Crypto.prototype.getRandomValues;
        Crypto.prototype.getRandomValues = function (arr) {
          if (arr instanceof Uint32Array && arr.length === 1 && items.length > 0) {
            arr[0] = items.shift();
            return arr;
          }
          return orig.call(this, arr);
        };
      }, values);
    };
    await rigNow(witchPage, [0, 0, 5, 4, 5, 4]);
    await rigNow(otherPage, [3, 3, 5, 4]);

    await throwOff(witchPage);
    await dismissBig(witchPage, /Proost!/, /Jij bent de Heks!/);
    await dismissAny(otherPage);
    await witchPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await throwOff(witchPage);
    await witchPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await throwOff(witchPage);

    await otherPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 8000 });

    let witchWs = null;
    let witchServer = null;
    await witchPage.routeWebSocket(/\/api\/rooms\/[A-Z]{4}\/ws$/, (ws) => {
      witchWs = ws;
      witchServer = ws.connectToServer();
    });
    await witchPage.reload();
    await witchPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
    await witchCtx.setOffline(true);
    try {
      await witchServer?.close();
    } catch {
      witchServer = null;
    }
    try {
      await witchWs?.close();
    } catch {
      witchWs = null;
    }

    await throwOff(otherPage);
    await otherPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await throwOff(otherPage);
    await otherPage.locator('button.pass-btn').click();
    const confirmOther = otherPage.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
    if (await confirmOther.isVisible().catch(() => false)) await confirmOther.click();
    await dismissAny(otherPage);
    await otherPage.locator('#round-title').waitFor({ state: 'visible', timeout: 8000 });

    await witchCtx.setOffline(false);
    await witchPage.evaluate(() => window.dispatchEvent(new Event('online')));
    const catchUp = witchPage.locator('.big-moment.catchUpDrinks');
    await catchUp.waitFor({ state: 'visible', timeout: 10000 });
    const catchUpText = (await catchUp.textContent()) ?? '';
    assert(catchUpText.includes('Terwijl je weg was'), `Expected catch-up title, got ${catchUpText}`);
    assert(catchUpText.includes('44'), `Expected missed double 44 in catch-up popup, got ${catchUpText}`);
    await dismissBig(witchPage, /Verder/, /Terwijl je weg was/);

    await witchPage.locator('#round-title').waitFor({ state: 'visible', timeout: 8000 });
    await hostPage.locator('#round-title').waitFor({ state: 'visible', timeout: 8000 });
    await hostPage.locator('.end-game-btn').click();
    await hostPage.locator('.confirm-sheet button', { hasText: 'Spel beëindigen' }).click();
    await hostPage.getByRole('button', { name: 'Bekijk de uitslag' }).waitFor({ state: 'visible', timeout: 8000 });
    await hostPage.getByRole('button', { name: 'Bekijk de uitslag' }).click();
    await hostPage.locator('h1', { hasText: 'Speelgeschiedenis' }).waitFor({ state: 'visible', timeout: 8000 });
    assert((await hostPage.locator('main.screen').textContent())?.includes('De Stamkroeg'), 'Expected De Stamkroeg in host History');

    await joinPage.getByRole('button', { name: 'Bekijk de uitslag' }).waitFor({ state: 'visible', timeout: 8000 });
    await joinPage.getByRole('button', { name: 'Bekijk de uitslag' }).click();
    await joinPage.locator('h1', { hasText: 'Speelgeschiedenis' }).waitFor({ state: 'visible', timeout: 8000 });
    assert((await joinPage.locator('main.screen').textContent())?.includes('De Stamkroeg'), 'Expected De Stamkroeg in guest History');

    assert(hostErrors.length === 0, `Host page errors:\n${hostErrors.join('\n')}`);
    assert(joinErrors.length === 0, `Join page errors:\n${joinErrors.join('\n')}`);
    await hostCtx.close();
    await joinCtx.close();

    console.log('[post-60-fixes] PASS');
  } finally {
    await browser.close();
  }
}

async function dismissAny(page) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const visible = await page.locator('.big-moment').isVisible().catch(() => false);
    if (!visible) return;
    const btn = page.locator('.big-moment .big-actions button');
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
    }
    await page.waitForTimeout(120);
  }
}

withServer(runPost60Fixes).catch((err) => {
  console.error(err);
  process.exit(1);
});
