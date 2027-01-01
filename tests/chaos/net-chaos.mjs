import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  createProfile,
  installRiggedRandom,
  launchBrowser,
  newMobilePage,
  readShareLink,
  saveFailureScreenshot,
  setQualityOff,
  withServer,
} from '../e2e/helpers.mjs';

function attachWsChaos(page, context) {
  const log = {
    sent: [],
    received: [],
    activeWs: null,
    activeServer: null,
    async goOffline() {
      await context.setOffline(true);
      if (log.activeServer) {
        try {
          log.activeServer.close();
        } catch {
          void 0;
        }
        log.activeServer = null;
      }
      if (log.activeWs) {
        try {
          log.activeWs.close();
        } catch {
          void 0;
        }
        log.activeWs = null;
      }
    },
    async goOnline() {
      await context.setOffline(false);
      await page.evaluate(() => {
        window.dispatchEvent(new Event('online'));
      });
    },
  };

  page.routeWebSocket(/\/api\/rooms\/[A-Z]{4}\/ws$/, (ws) => {
    const server = ws.connectToServer();
    log.activeWs = ws;
    log.activeServer = server;
    ws.onMessage((msg) => {
      if (typeof msg === 'string' && msg.startsWith('{')) {
        try {
          log.sent.push(JSON.parse(msg));
        } catch {
          void 0;
        }
      }
      server.send(msg);
    });
    server.onMessage((msg) => {
      if (typeof msg === 'string' && msg.startsWith('{')) {
        try {
          log.received.push(JSON.parse(msg));
        } catch {
          void 0;
        }
      }
      ws.send(msg);
    });
    ws.onClose(() => {
      if (log.activeWs === ws) log.activeWs = null;
      try {
        server.close();
      } catch {
        void 0;
      }
    });
    server.onClose(() => {
      if (log.activeServer === server) log.activeServer = null;
      try {
        ws.close();
      } catch {
        void 0;
      }
    });
  });

  return log;
}

async function testHttpBodyCaps(baseUrl) {
  const over4k = JSON.stringify({ category: 'bug', message: 'x'.repeat(4200) });
  assert(Buffer.byteLength(over4k, 'utf8') > 4096, 'Expected test payload > 4096 bytes');

  const fb413 = await fetch(`${baseUrl}/api/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: over4k,
  });
  assert(fb413.status === 413, `Expected 413 on /api/feedback > 4 KB, got ${fb413.status}`);

  const reg413 = await fetch(`${baseUrl}/api/players/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: 'x'.repeat(4200) }),
  });
  assert(reg413.status === 413, `Expected 413 on /api/players/register > 4 KB, got ${reg413.status}`);

  const room413 = await fetch(`${baseUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hostClientId: 'a'.repeat(4200) }),
  });
  assert(room413.status === 413, `Expected 413 on /api/rooms > 4 KB, got ${room413.status}`);

  const promote413 = await fetch(`${baseUrl}/api/rooms/promote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pad: 'p'.repeat(270_000) }),
  });
  assert(promote413.status === 413, `Expected 413 on /api/rooms/promote > 256 KB, got ${promote413.status}`);

  const fbOk = await fetch(`${baseUrl}/api/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ category: 'bug', message: 'chaos body cap probe', author: 'chaos' }),
  });
  assert(fbOk.status === 200, `Expected 200 on valid /api/feedback payload, got ${fbOk.status}`);
  console.log('[net-chaos] HTTP body caps (413) PASS');
}

async function testWsMessageCap(baseUrl) {
  const createRes = await fetch(`${baseUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hostClientId: 'ws-cap-host-0001' }),
  });
  assert(createRes.status === 200, `Expected 200 creating room for WS cap test, got ${createRes.status}`);
  const { code, token } = await createRes.json();
  const wsUrl = `${baseUrl.replace(/^http/, 'ws')}/api/rooms/${code}/ws`;

  await new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const messages = [];
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error(`Timed out in WS cap test; received ${JSON.stringify(messages)}`));
    }, 10000);

    let step = 0;
    ws.addEventListener('open', () => {
      ws.send(
        JSON.stringify({
          t: 'hello',
          clientId: 'ws-cap-host-0001',
          protocol: 4,
          token,
          profile: { name: 'CapHost', color: '#d9a441', diceStyle: 'standard', pipStyle: 'pips' },
        }),
      );
    });

    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      messages.push(msg);
      if (step === 0 && msg.t === 'welcome') {
        step = 1;
        const huge = JSON.stringify({ t: 'setLocation', location: 'A'.repeat(66_000) });
        assert(huge.length > 65_536, 'Expected oversized WS frame > 65536');
        ws.send(huge);
        return;
      }
      if (step === 1 && msg.t === 'error') {
        try {
          assert(msg.code === 'BAD_MESSAGE', `Expected BAD_MESSAGE on >64 KB WS frame, got ${msg.code}`);
          assert(msg.message === 'Message too large', `Expected Message too large, got ${msg.message}`);
        } catch (err) {
          clearTimeout(timer);
          ws.close();
          reject(err);
          return;
        }
        step = 2;
        ws.send('{not-valid-json');
        return;
      }
      if (step === 2 && msg.t === 'error') {
        try {
          assert(msg.code === 'BAD_MESSAGE', `Expected BAD_MESSAGE on invalid JSON, got ${msg.code}`);
        } catch (err) {
          clearTimeout(timer);
          ws.close();
          reject(err);
          return;
        }
        step = 3;
        ws.send(JSON.stringify({ t: 'resync' }));
        return;
      }
      if (step === 3 && msg.t === 'snapshot') {
        clearTimeout(timer);
        ws.close();
        resolve();
      }
    });

    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`WS cap test socket error: ${String(err)}`));
    });
  });

  console.log('[net-chaos] 64 KB WS message cap PASS');
}

async function detectActiveThrower(hostPage, joinPage) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    for (const [activePage, otherPage, activeRole] of [
      [hostPage, joinPage, 'host'],
      [joinPage, hostPage, 'join'],
    ]) {
      const throwBtn = activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
      if (await throwBtn.isVisible().catch(() => false)) {
        return { activePage, otherPage, activeRole };
      }
    }
    await hostPage.waitForTimeout(100);
  }
  throw new Error('Timed out detecting active thrower');
}

async function dismissAnyBig(pages) {
  await pages[0].waitForTimeout(120);
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    let anyVisible = false;
    for (const p of pages) {
      if (await p.locator('.big-moment').isVisible().catch(() => false)) {
        anyVisible = true;
        const btn = p.locator('.big-moment .big-actions button');
        if (await btn.isVisible().catch(() => false)) {
          await btn.click().catch(() => {});
        }
      }
    }
    if (!anyVisible) return;
    await pages[0].waitForTimeout(150);
  }
}

async function readScoreboardText(page) {
  const text = await page.locator('.scoreboard').innerText();
  return text.replace(/\s+/g, ' ').trim();
}

async function testOfflineOutboxAndUndoRace(baseUrl) {
  const browser = await launchBrowser();
  const hostCtx = await createMobileContext(browser);
  const joinCtx = await createMobileContext(browser);
  const hostPage = await newMobilePage(hostCtx);
  const joinPage = await newMobilePage(joinCtx);

  try {
    await installRiggedRandom(hostPage, [4, 3, 5, 1, 3, 2, 4, 2, 5, 2, 4, 1, 5, 3, 3, 1]);
    await installRiggedRandom(joinPage, [5, 2, 4, 2, 3, 1, 5, 3, 4, 1, 5, 1, 4, 3, 5, 2]);

    const hostWs = attachWsChaos(hostPage, hostCtx);
    const joinWs = attachWsChaos(joinPage, joinCtx);

    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await hostPage.locator('.play-qr-bar .room-code').waitFor({ state: 'visible', timeout: 10000 });
    await createProfile(hostPage, 'Anna');
    const code = (await hostPage.locator('.play-qr-bar .room-code').textContent())?.trim() ?? '';
    assert(/^[A-Z]{4}$/.test(code), `Expected 4-letter room code, got "${code}"`);

    await joinPage.goto(baseUrl);
    await setQualityOff(joinPage);
    await joinPage.goto(`${baseUrl}/?room=${code}`);
    const joinInvite = joinPage.locator('dialog.sheet-dialog.invite-sheet[open]');
    await joinInvite.waitFor({ state: 'visible', timeout: 8000 });
    await joinInvite.getByLabel('Naam').fill('Bram');
    await joinInvite.getByRole('button', { name: 'Meedoen in lobby' }).click();
    await joinInvite.waitFor({ state: 'detached', timeout: 8000 });

    await hostPage.getByText('Bram').first().waitFor({ state: 'visible', timeout: 10000 });
    await hostPage.getByRole('button', { name: 'Start het spel' }).click();

    await hostPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });

    const { activePage, otherPage, activeRole } = await detectActiveThrower(hostPage, joinPage);
    const activeWs = activeRole === 'host' ? hostWs : joinWs;

    await activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await activePage.getByRole('button', { name: 'Gooi beide opnieuw' }).waitFor({ state: 'visible', timeout: 6000 });

    const sentBeforeOffline = activeWs.sent.length;
    await activeWs.goOffline();
    await activePage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await activePage.locator('button.pass-btn').waitFor({ state: 'visible', timeout: 6000 });

    await activeWs.goOnline();
    const replayDeadline = Date.now() + 12000;
    let replayedAction = null;
    while (Date.now() < replayDeadline) {
      const recentSent = activeWs.sent.slice(sentBeforeOffline);
      replayedAction = recentSent.find((m) => m.t === 'action' && typeof m.actionId === 'string' && m.action?.type === 'throw');
      const hasWelcomeAfter = activeWs.received.filter((m) => m.t === 'welcome').length >= 2;
      if (replayedAction && hasWelcomeAfter) break;
      await activePage.waitForTimeout(150);
    }
    assert(replayedAction, 'Expected queued mid-throw action with actionId to replay after reconnect');

    await activePage.waitForTimeout(400);
    await activePage.locator('button.pass-btn').click();
    const confirmKeep = activePage.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
    if (await confirmKeep.waitFor({ state: 'visible', timeout: 300 }).then(() => true).catch(() => false)) {
      await confirmKeep.click();
    }
    await otherPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 10000 });
    console.log('[net-chaos] Mid-throw offline outbox replay PASS');

    let throwerPage = otherPage;
    if (throwerPage === hostPage) {
      await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
      await hostPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
      await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
      await hostPage.locator('button.pass-btn').click();
      const ck = hostPage.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
      if (await ck.waitFor({ state: 'visible', timeout: 300 }).then(() => true).catch(() => false)) {
        await ck.click();
      }
      await dismissAnyBig([hostPage, joinPage]);
      const nextRoundBtn = hostPage.getByRole('button', { name: /Volgende ronde|Start ronde/i });
      if (await nextRoundBtn.isVisible().catch(() => false)) {
        await nextRoundBtn.click();
      }
      const next = await detectActiveThrower(hostPage, joinPage);
      if (next.activePage === hostPage) {
        await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
        await hostPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
        await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
        await hostPage.locator('button.pass-btn').click();
        const ck2 = hostPage.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
        if (await ck2.waitFor({ state: 'visible', timeout: 300 }).then(() => true).catch(() => false)) {
          await ck2.click();
        }
        await joinPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 10000 });
      }
      throwerPage = joinPage;
    }

    await throwerPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await throwerPage.getByRole('button', { name: 'Gooi beide opnieuw' }).waitFor({ state: 'visible', timeout: 6000 });
    await throwerPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    const raceThrowBtn = throwerPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
    await raceThrowBtn.waitFor({ state: 'visible', timeout: 6000 });

    await hostPage.getByRole('button', { name: 'Menu' }).click();
    const menuDialog = hostPage.getByRole('dialog', { name: 'Menu' });
    await menuDialog.waitFor({ state: 'visible', timeout: 5000 });
    const undoBtn = menuDialog.locator('button.menu-quick-btn').first();
    await undoBtn.waitFor({ state: 'visible', timeout: 5000 });
    await hostPage.waitForTimeout(300);
    assert(!(await undoBtn.isDisabled()), 'Expected host Undo button to be enabled after thrower action');

    await Promise.all([undoBtn.click(), raceThrowBtn.click()]);
    await dismissAnyBig([hostPage, joinPage]);

    await hostPage.waitForTimeout(1000);
    const hostRoundVisible = await hostPage.locator('#round-title').isVisible().catch(() => false);
    const joinRoundVisible = await joinPage.locator('#round-title').isVisible().catch(() => false);
    assert(
      hostRoundVisible === joinRoundVisible,
      `Host and joiner diverged on round screen after undo/action race: host=${hostRoundVisible}, join=${joinRoundVisible}`,
    );
    if (!hostRoundVisible) {
      const hostSb = await readScoreboardText(hostPage);
      const joinSb = await readScoreboardText(joinPage);
      assert(hostSb === joinSb, `Scoreboard diverged after undo/action race:\nhost: ${hostSb}\njoin: ${joinSb}`);
    }
    console.log('[net-chaos] Simultaneous host undo + thrower action convergence PASS');

    assertNoPageErrors(
      hostPage,
      (err) => err.includes('ERR_INTERNET_DISCONNECTED') || err.includes('ERR_FAILED') || err.includes('WebSocket'),
    );
    assertNoPageErrors(
      joinPage,
      (err) => err.includes('ERR_INTERNET_DISCONNECTED') || err.includes('ERR_FAILED') || err.includes('WebSocket'),
    );
  } catch (err) {
    await saveFailureScreenshot(hostPage, 'net-chaos-race-host');
    await saveFailureScreenshot(joinPage, 'net-chaos-race-join');
    throw err;
  } finally {
    await hostCtx.close();
    await joinCtx.close();
    await browser.close();
  }
}

async function testMidTurnPromoteAndClaim(baseUrl) {
  const browser = await launchBrowser();
  const hostCtx = await createMobileContext(browser);
  const joinCtx = await createMobileContext(browser);
  const hostPage = await newMobilePage(hostCtx);
  const joinPage = await newMobilePage(joinCtx);

  try {
    await installRiggedRandom(hostPage, [0, 4, 3, 5, 1, 3, 2, 4, 2]);
    await installRiggedRandom(joinPage, [5, 2, 4, 1, 5, 3, 4, 2]);

    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);

    await hostCtx.setOffline(true);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await createProfile(hostPage, 'Anna');
    await createProfile(hostPage, 'Bram');
    await hostPage.getByRole('button', { name: 'Start het spel' }).click();

    await hostPage.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 6000 });
    const firstPassText = (await hostPage.locator('.pass-screen button.primary').textContent()) ?? '';
    const secondName = firstPassText.includes('Bram') ? 'Anna' : 'Bram';
    await hostPage.locator('.pass-screen button.primary').click();
    await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await hostPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await hostPage.locator('button.pass-btn').click();
    await hostPage.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 8000 });

    await hostPage.locator('.pass-screen button.primary').click();
    await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await hostPage.getByRole('button', { name: 'Gooi beide opnieuw' }).waitFor({ state: 'visible', timeout: 6000 });

    await hostCtx.setOffline(false);
    await hostPage.getByRole('button', { name: 'Menu' }).click();
    const menu = hostPage.getByRole('dialog', { name: 'Menu' });
    await menu.waitFor({ state: 'visible', timeout: 5000 });
    await menu.getByRole('button', { name: 'Andere telefoons uitnodigen' }).click();

    const inviteSheet = hostPage.locator('dialog.sheet-dialog[open]').filter({ has: hostPage.locator('.room-code') });
    await inviteSheet.waitFor({ state: 'visible', timeout: 10000 });
    const code = (await inviteSheet.locator('.room-code').textContent())?.trim() ?? '';
    assert(/^[A-Z]{4}$/.test(code), `Expected 4-letter promoted room code, got "${code}"`);
    const inviteLink = await readShareLink(hostPage, inviteSheet.locator('.lobby-code button.btn.small'));
    await inviteSheet.locator('button.btn.primary.block', { hasText: 'Sluiten' }).click();
    await inviteSheet.waitFor({ state: 'detached', timeout: 5000 });

    await joinPage.goto(baseUrl);
    await setQualityOff(joinPage);
    await joinPage.goto(inviteLink);
    const joinInvite = joinPage.locator('dialog.sheet-dialog.invite-sheet[open]');
    await joinInvite.waitFor({ state: 'visible', timeout: 8000 });

    const seatRadio = joinInvite.getByRole('radio', { name: new RegExp(`Plek overnemen: ${secondName}`) });
    await seatRadio.waitFor({ state: 'visible', timeout: 5000 });
    await seatRadio.click();
    const nameInput = joinInvite.getByLabel('Naam');
    if (await nameInput.isVisible().catch(() => false)) {
      await nameInput.fill(secondName);
    }
    await joinInvite.getByRole('button', { name: `Plek overnemen: ${secondName}` }).click();
    await joinInvite.waitFor({ state: 'detached', timeout: 8000 });

    await hostPage.locator('.watch-card').waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.getByRole('button', { name: 'Gooi beide opnieuw' }).waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('button.pass-btn').waitFor({ state: 'visible', timeout: 5000 });
    await joinPage.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
    await joinPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 6000 });

    await joinPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await joinPage.locator('button.pass-btn').waitFor({ state: 'visible', timeout: 6000 });
    await joinPage.locator('button.pass-btn').click();
    const confirmKeep = joinPage.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
    if (await confirmKeep.waitFor({ state: 'visible', timeout: 300 }).then(() => true).catch(() => false)) {
      await confirmKeep.click();
    }
    await dismissAnyBig([hostPage, joinPage]);

    await hostPage.locator('#round-title').waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('#round-title').waitFor({ state: 'visible', timeout: 10000 });
    assert((await hostPage.locator('#round-title').textContent()) === 'Einde ronde 1', 'Expected Einde ronde 1 on host');
    assert((await joinPage.locator('#round-title').textContent()) === 'Einde ronde 1', 'Expected Einde ronde 1 on joiner');
    console.log('[net-chaos] Mid-turn QR promote + claimSeatId convergence PASS');

    assertNoPageErrors(
      hostPage,
      (err) => err.includes('ERR_INTERNET_DISCONNECTED') || err.includes('ERR_FAILED'),
    );
    assertNoPageErrors(joinPage);
  } catch (err) {
    await saveFailureScreenshot(hostPage, 'net-chaos-promote-host');
    await saveFailureScreenshot(joinPage, 'net-chaos-promote-join');
    throw err;
  } finally {
    await hostCtx.close();
    await joinCtx.close();
    await browser.close();
  }
}

async function testPerIpRateLimits(baseUrl) {
  const claimResponses = await Promise.all(
    Array.from({ length: 15 }, () =>
      fetch(`${baseUrl}/api/players/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.10' },
        body: JSON.stringify({ code: 'HEX-2222-3333' }),
      }),
    ),
  );
  const claim429 = claimResponses.find((r) => r.status === 429);
  assert(claim429, 'Expected HTTP 429 after exhausting /api/players/claim rate limit');
  const claimBody = await claim429.json();
  assert(claimBody.error === 'Too many requests', `Unexpected 429 body: ${JSON.stringify(claimBody)}`);

  const writeResponses = await Promise.all(
    Array.from({ length: 48 }, (_, i) =>
      fetch(`${baseUrl}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.20' },
        body: JSON.stringify({ category: 'bug', message: `rate-limit-${i}`, author: 'chaos' }),
      }),
    ),
  );
  const write429 = writeResponses.find((r) => r.status === 429);
  assert(write429, 'Expected HTTP 429 after exhausting /api/feedback write rate limit');
  console.log('[net-chaos] Per-IP rate limits (429) PASS');
}

async function runNetChaos(baseUrl) {
  const parsed = new URL(baseUrl);
  assert(
    parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost',
    `Refusing to run net-chaos against non-local host: ${baseUrl}`,
  );
  await testHttpBodyCaps(baseUrl);
  await testWsMessageCap(baseUrl);
  await testOfflineOutboxAndUndoRace(baseUrl);
  await testMidTurnPromoteAndClaim(baseUrl);
  await testPerIpRateLimits(baseUrl);
  console.log('[net-chaos] ALL PASS');
}

withServer(runNetChaos).catch((err) => {
  console.error(err);
  process.exit(1);
});
