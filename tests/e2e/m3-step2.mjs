import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  installRiggedRandom,
  launchBrowser,
  newMobilePage,
  setQualityOff,
  withServer,
} from './helpers.mjs';

function scoreOf(a, b) {
  return Math.max(a, b) * 10 + Math.min(a, b);
}

function attachWsLogger(page, context) {
  const log = {
    sent: [],
    received: [],
    corruptNextDelta: false,
    activeWs: null,
    activeServer: null,
    async goOffline() {
      await context.setOffline(true);
      if (log.activeServer) {
        try {
          log.activeServer.close();
        } catch {
        }
        log.activeServer = null;
      }
      if (log.activeWs) {
        try {
          log.activeWs.close();
        } catch {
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

  function wireRoute(ws) {
    const server = ws.connectToServer();
    log.activeWs = ws;
    log.activeServer = server;
    ws.onMessage((msg) => {
      if (typeof msg === 'string' && msg.startsWith('{')) {
        try {
          log.sent.push(JSON.parse(msg));
        } catch {
        }
      }
      server.send(msg);
    });
    server.onMessage((msg) => {
      if (typeof msg === 'string' && msg.startsWith('{')) {
        try {
          const parsed = JSON.parse(msg);
          if (log.corruptNextDelta && parsed.t === 'delta') {
            log.corruptNextDelta = false;
            const bad = { ...parsed, prevVersion: parsed.prevVersion + 5, version: parsed.version + 6 };
            log.received.push(bad);
            ws.send(JSON.stringify(bad));
            return;
          }
          log.received.push(parsed);
        } catch {
        }
      }
      ws.send(msg);
    });
    ws.onClose(() => {
      if (log.activeWs === ws) log.activeWs = null;
      try {
        server.close();
      } catch {
      }
    });
    server.onClose(() => {
      if (log.activeServer === server) log.activeServer = null;
      try {
        ws.close();
      } catch {
      }
    });
  }

  page.routeWebSocket(/\/api\/rooms\/[A-Z]{4}\/ws$/, (ws) => {
    wireRoute(ws);
  });

  return log;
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

async function setupRoom(browser, baseUrl, options) {
  const hostCtx = await createMobileContext(browser);
  const joinCtx = await createMobileContext(browser);
  const hostPage = await newMobilePage(hostCtx);
  const joinErrors = [];
  let joinPage;
  if (options.allowOfflineErrors) {
    joinPage = await joinCtx.newPage();
    joinPage.on('pageerror', (err) => joinErrors.push(`pageerror: ${err.message}`));
    joinPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (!text.includes('ERR_INTERNET_DISCONNECTED')) {
          joinErrors.push(`console.error: ${text}`);
        }
      }
    });
  } else {
    joinPage = await newMobilePage(joinCtx);
  }

  if (options.hostQueue) await installRiggedRandom(hostPage, options.hostQueue);
  if (options.joinQueue) await installRiggedRandom(joinPage, options.joinQueue);

  const hostLog = attachWsLogger(hostPage, hostCtx);
  const joinLog = attachWsLogger(joinPage, joinCtx);

  await hostPage.goto(baseUrl);
  if (options.qualityOff) await setQualityOff(hostPage);
  await hostPage.getByRole('button', { name: 'Spelen' }).click();
  await hostPage.getByRole('button', { name: /Nieuwe speler/ }).click();
  await hostPage.getByLabel('Naam').fill('Anna');
  await hostPage.getByRole('button', { name: 'Opslaan', exact: true }).click();
  await hostPage.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
  await hostPage.getByRole('button', { name: 'Andere telefoons uitnodigen' }).click();

  const codeLocator = hostPage.locator('.room-code');
  await codeLocator.waitFor({ state: 'visible', timeout: 10000 });
  const code = (await codeLocator.textContent())?.trim() ?? '';
  assert(/^[A-Z]{4}$/.test(code), `Expected 4-letter room code, got ${code}`);

  await joinPage.goto(baseUrl);
  if (options.qualityOff) await setQualityOff(joinPage);
  await joinPage.locator('#home-code').fill(code);
  await joinPage.getByRole('button', { name: 'Meedoen' }).click();
  const inviteSheet = joinPage.locator('dialog.sheet-dialog.invite-sheet[open]');
  await inviteSheet.waitFor({ state: 'visible', timeout: 5000 });
  await inviteSheet.getByLabel('Naam').fill('Bram');
  await inviteSheet.getByRole('button', { name: 'Blauw', exact: true }).click();
  await inviteSheet.getByRole('button', { name: 'Meedoen in lobby' }).click();
  await inviteSheet.waitFor({ state: 'detached', timeout: 5000 });

  await hostPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
  await joinPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });

  await hostPage.getByRole('button', { name: 'Start het spel' }).click();
  await hostPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
  await joinPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });

  return { hostCtx, joinCtx, hostPage, joinPage, hostLog, joinLog, joinErrors, code };
}

async function dismissAnyBig(pageA, pageB) {
  await pageA.waitForTimeout(100);
  const deadline = Date.now() + 10000;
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
    await pageA.waitForTimeout(120);
  }
}

async function throwUntilValid3d(activePage, otherPage, activeLog, otherLog, sentStart, recvStart) {
  const throwBtn = activePage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
  await throwBtn.waitFor({ state: 'visible', timeout: 10000 });
  await throwBtn.click();

  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (
      (await activePage.locator('.big-moment').isVisible().catch(() => false)) ||
      (await otherPage.locator('.big-moment').isVisible().catch(() => false))
    ) {
      await dismissAnyBig(activePage, otherPage);
    }

    const recvSlice = otherLog.received.slice(recvStart);
    const throwDelta = recvSlice.find((m) => m.t === 'delta' && m.actions.some((a) => a.type === 'throw'));
    if (throwDelta) {
      const sentSlice = activeLog.sent.slice(sentStart);
      const hasEnd = sentSlice.some((m) => m.t === 'throwFrame' && m.frame?.end === true);
      if (hasEnd) return throwDelta;
    }

    if (await throwBtn.isVisible().catch(() => false)) {
      await throwBtn.click({ timeout: 5000 }).catch(() => {});
    }
    await activePage.waitForTimeout(120);
  }
  throw new Error('Timed out waiting for 3D streamed throw to settle');
}

async function testLiveThrowStreaming3d(browser, baseUrl) {
  const { hostCtx, joinCtx, hostPage, joinPage, hostLog, joinLog } = await setupRoom(browser, baseUrl, {
    qualityOff: false,
  });

  try {
    await hostPage.locator('.game canvas').waitFor({ state: 'visible', timeout: 15000 });
    await joinPage.locator('.game canvas').waitFor({ state: 'visible', timeout: 15000 });
    await hostPage.waitForTimeout(800);

    const turn = await detectActiveThrower(hostPage, joinPage);
    const activeLog = turn.activeRole === 'host' ? hostLog : joinLog;
    const otherLog = turn.activeRole === 'host' ? joinLog : hostLog;
    const activeName = turn.activeRole === 'host' ? 'Anna' : 'Bram';

    await turn.otherPage.locator('.watch-card').waitFor({ state: 'visible', timeout: 5000 });

    const sentStart = activeLog.sent.length;
    const recvStart = otherLog.received.length;

    const delta = await throwUntilValid3d(turn.activePage, turn.otherPage, activeLog, otherLog, sentStart, recvStart);
    const sentSlice = activeLog.sent.slice(sentStart);
    const recvSlice = otherLog.received.slice(recvStart);

    const sentFrames = sentSlice.filter((m) => m.t === 'throwFrame');
    assert(sentFrames.length >= 2, `Expected multiple sent throwFrame messages, got ${sentFrames.length}`);
    assert(
      sentFrames.some((m) => m.frame.at === 0 && m.frame.dice[0] !== null && m.frame.dice[1] !== null),
      `Expected initial throwFrame at=0 with both dice poses, got: ${JSON.stringify(sentFrames.slice(0, 4))}`,
    );
    assert(sentFrames.some((m) => m.frame.end === true), 'Expected final throwFrame with end=true');

    const firstRecvFrameIdx = recvSlice.findIndex((m) => m.t === 'throwFrame');
    const deltaIdx = recvSlice.indexOf(delta);
    assert(firstRecvFrameIdx !== -1, 'Expected watcher to receive throwFrame messages');
    assert(deltaIdx !== -1, 'Expected watcher to receive throw delta');
    assert(
      firstRecvFrameIdx < deltaIdx,
      `Expected throwFrame (${firstRecvFrameIdx}) before throw delta (${deltaIdx})`,
    );

    const throwAction = delta.actions.find((a) => a.type === 'throw');
    const expectedScore = scoreOf(throwAction.dice[0], throwAction.dice[1]);

    if (await turn.activePage.locator('.hud-bottom .action-row').isVisible().catch(() => false)) {
      const watchResult = turn.otherPage.locator('.watch-card .watch-result .result');
      await watchResult.waitFor({ state: 'visible', timeout: 5000 });
      const watchScore = Number((await watchResult.textContent())?.trim());
      const activeScore = Number((await turn.activePage.locator('.hud-bottom .result').textContent())?.trim());
      assert(watchScore === expectedScore, `Expected watch score ${expectedScore}, got ${watchScore}`);
      assert(activeScore === expectedScore, `Expected active score ${expectedScore}, got ${activeScore}`);
    } else {
      const rowText = await turn.otherPage.locator('.scoreboard li', { hasText: activeName }).textContent();
      assert(rowText?.includes(String(expectedScore)), `Expected scoreboard score ${expectedScore}, got ${rowText}`);
    }

    assertNoPageErrors(hostPage);
    assertNoPageErrors(joinPage);
  } finally {
    await hostCtx.close();
    await joinCtx.close();
  }
}

async function throwOff(page) {
  const btn = page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ });
  await btn.waitFor({ state: 'visible', timeout: 8000 });
  await btn.click();
}

async function rerollBothAndThrowOff(page) {
  await page.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
  await throwOff(page);
}

async function finishTurnOff(page, otherPage) {
  await throwOff(page);
  await rerollBothAndThrowOff(page);
  await page.locator('button.pass-btn').click();
  const confirmBtn = page.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
  if (await confirmBtn.isVisible().catch(() => false)) {
    await confirmBtn.click();
  }
  await dismissAnyBig(page, otherPage);
}

async function waitForDeltaMatching(log, fromIdx, predicate, label) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const slice = log.received.slice(fromIdx);
    const match = slice.find((m) => m.t === 'delta' && predicate(m));
    if (match) return match;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Timed out waiting for delta: ${label}`);
}

async function waitForMessage(items, fromIdx, predicate, label) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const match = items.slice(fromIdx).find(predicate);
    if (match) return match;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`Timed out waiting for message: ${label}`);
}

async function testDeltaPresenceAndRejoin(browser, baseUrl) {
  const queue = [
    2, 4, 1, 4, 2, 5, 3, 4,
    1, 3, 2, 4, 3, 5, 1, 5,
    2, 3, 4, 5, 2, 4, 1, 4,
    2, 5, 3, 4, 1, 3, 2, 4,
  ];
  const { hostCtx, joinCtx, hostPage, joinPage, hostLog, joinLog, joinErrors } = await setupRoom(browser, baseUrl, {
    qualityOff: true,
    allowOfflineErrors: true,
    hostQueue: queue,
    joinQueue: queue,
  });

  try {
    const turn1 = await detectActiveThrower(hostPage, joinPage);
    const activeLog = turn1.activeRole === 'host' ? hostLog : joinLog;
    const otherLog = turn1.activeRole === 'host' ? joinLog : hostLog;

    const hostMark = hostLog.received.length;
    const joinMark = joinLog.received.length;

    await throwOff(turn1.activePage);
    const throwDeltaHost = await waitForDeltaMatching(
      hostLog,
      hostMark,
      (m) => m.actions.some((a) => a.type === 'throw'),
      'throw on host',
    );
    const throwDeltaJoin = await waitForDeltaMatching(
      joinLog,
      joinMark,
      (m) => m.actions.some((a) => a.type === 'throw'),
      'throw on join',
    );
    assert(throwDeltaHost.version === throwDeltaHost.prevVersion + 1, 'Expected delta version === prevVersion + 1');
    assert(throwDeltaJoin.version === throwDeltaJoin.prevVersion + 1, 'Expected join delta version === prevVersion + 1');
    assert(
      !hostLog.received.slice(hostMark).some((m) => m.t === 'snapshot'),
      'Expected no full snapshot broadcast on throw',
    );
    assert(
      !joinLog.received.slice(joinMark).some((m) => m.t === 'snapshot'),
      'Expected no full snapshot broadcast on throw for joiner',
    );

    const resyncMark = otherLog.sent.length;
    const otherRecvMark = otherLog.received.length;
    const activeRecvMark = activeLog.received.length;
    otherLog.corruptNextDelta = true;

    await rerollBothAndThrowOff(turn1.activePage);
    await waitForMessage(otherLog.sent, resyncMark, (m) => m.t === 'resync', 'client resync request');
    await waitForMessage(otherLog.received, otherRecvMark, (m) => m.t === 'snapshot', 'server resync snapshot');
    assert(
      !activeLog.received.slice(activeRecvMark).some((m) => m.t === 'snapshot'),
      'Expected resync snapshot to be sent only to mismatched client',
    );

    await turn1.otherPage.locator('.watch-card .watch-result .result').waitFor({ state: 'visible', timeout: 5000 });
    const watchAfterResync = (await turn1.otherPage.locator('.watch-card .watch-result .result').textContent())?.trim();
    const activeAfterThrow = (await turn1.activePage.locator('.hud-bottom .result').textContent())?.trim();
    assert(
      watchAfterResync === activeAfterThrow,
      `Expected resynced watch score (${watchAfterResync}) to match active (${activeAfterThrow})`,
    );

    const stopMarkHost = hostLog.received.length;
    const stopMarkJoin = joinLog.received.length;
    await turn1.activePage.locator('button.pass-btn').click();
    await waitForDeltaMatching(hostLog, stopMarkHost, (m) => m.actions.some((a) => a.type === 'stop'), 'stop on host');
    await waitForDeltaMatching(joinLog, stopMarkJoin, (m) => m.actions.some((a) => a.type === 'stop'), 'stop on join');
    assert(
      !hostLog.received.slice(stopMarkHost).some((m) => m.t === 'snapshot'),
      'Expected no snapshot on stop',
    );

    if (turn1.activeRole === 'join') {
      await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 5000 });
      await finishTurnOff(hostPage, joinPage);
      await hostPage.locator('#round-title').waitFor({ state: 'visible', timeout: 8000 });
      await hostPage.getByRole('button', { name: 'Start ronde 2' }).click();
      await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 5000 });
      await finishTurnOff(hostPage, joinPage);
    }

    await joinPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 8000 });

    await joinLog.goOffline();

    await hostPage.locator('.scoreboard li.current.offline .presence-tag.offline', { hasText: 'offline' }).waitFor({
      state: 'visible',
      timeout: 5000,
    });
    await hostPage.locator('.watch-card .watch-name .presence-tag.offline', { hasText: 'offline' }).waitFor({
      state: 'visible',
      timeout: 5000,
    });
    await joinPage.locator('.scoreboard li.current.reconnecting .presence-tag.reconnecting', { hasText: 'verbinden…' }).waitFor({
      state: 'visible',
      timeout: 5000,
    });

    await hostPage.waitForTimeout(2500);
    const watchTextAfterWait = await hostPage.locator('.watch-card .watch-name').textContent();
    assert(watchTextAfterWait?.includes('Bram'), `Expected no auto-skip after 2.5s offline, got ${watchTextAfterWait}`);

    const skipMark = hostLog.received.length;
    const skipBtn = hostPage.locator('.watch-card button', { hasText: /overslaan/ });
    await skipBtn.waitFor({ state: 'visible', timeout: 5000 });
    await skipBtn.click();
    await waitForDeltaMatching(
      hostLog,
      skipMark,
      (m) => m.actions.some((a) => a.type === 'skipTurn'),
      'skipTurn delta',
    );
    assert(
      !hostLog.received.slice(skipMark).some((m) => m.t === 'snapshot'),
      'Expected no snapshot on skip',
    );

    await dismissAnyBig(hostPage, joinPage);
    await hostPage.locator('#round-title').waitFor({ state: 'visible', timeout: 8000 });
    await hostPage.locator('.round-screen .next .presence-tag.offline', { hasText: 'offline' }).waitFor({
      state: 'visible',
      timeout: 5000,
    });

    const startRoundMark = hostLog.received.length;
    await hostPage.getByRole('button', { name: 'Start voor Bram' }).click();
    await waitForDeltaMatching(
      hostLog,
      startRoundMark,
      (m) => m.actions.some((a) => a.type === 'startRound'),
      'startRound delta',
    );

    const rejoinRecvMark = joinLog.received.length;
    await joinLog.goOnline();
    await waitForMessage(joinLog.received, rejoinRecvMark, (m) => m.t === 'welcome', 'rejoin welcome');
    await joinPage.locator('.scoreboard .presence-tag.reconnecting').waitFor({ state: 'hidden', timeout: 8000 });
    await joinPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 8000 });
    assert(!(await joinPage.locator('.big-moment').isVisible().catch(() => false)), 'Expected quiet catch-up without old popups');

    await finishTurnOff(joinPage, hostPage);
    await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 8000 });

    await throwOff(hostPage);
    await joinPage.locator('.watch-card .watch-result .result').waitFor({ state: 'visible', timeout: 5000 });
    const midTurnScore = (await joinPage.locator('.watch-card .watch-result .result').textContent())?.trim();

    await joinPage.reload();
    await joinPage.locator('.watch-card .watch-result .result').waitFor({ state: 'visible', timeout: 10000 });
    const scoreAfterReload = (await joinPage.locator('.watch-card .watch-result .result').textContent())?.trim();
    assert(
      scoreAfterReload === midTurnScore,
      `Expected mid-turn score (${midTurnScore}) after reload, got ${scoreAfterReload}`,
    );

    await rerollBothAndThrowOff(hostPage);
    await hostPage.locator('button.pass-btn').click();
    const confirmLowest = hostPage.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' });
    if (await confirmLowest.isVisible().catch(() => false)) {
      await confirmLowest.click();
    }
    await dismissAnyBig(hostPage, joinPage);

    await hostPage.locator('#round-title').waitFor({ state: 'visible', timeout: 8000 });
    await joinPage.locator('#round-title').waitFor({ state: 'visible', timeout: 8000 });
    const roundTitleBeforeReload = (await joinPage.locator('#round-title').textContent())?.trim();

    await joinPage.reload();
    await joinPage.locator('#round-title').waitFor({ state: 'visible', timeout: 10000 });
    const roundTitleAfterReload = (await joinPage.locator('#round-title').textContent())?.trim();
    assert(
      roundTitleAfterReload === roundTitleBeforeReload,
      `Expected ${roundTitleBeforeReload} after reload, got ${roundTitleAfterReload}`,
    );
    const summaryText = await joinPage.locator('.round-screen .summary-table').textContent();
    assert(summaryText?.includes('Anna') && summaryText?.includes('Bram'), `Expected both players in summary table, got ${summaryText}`);

    await joinLog.goOffline();
    const bramRow = hostPage.locator('.round-screen .summary-table tr', { hasText: 'Bram' });
    await bramRow.locator('.presence-tag.offline', { hasText: 'offline' }).waitFor({ state: 'visible', timeout: 5000 });

    await hostPage.locator('.end-game-btn').click();
    await hostPage.locator('.confirm-sheet button', { hasText: 'Spel beëindigen' }).click();
    await hostPage.locator('#online-over', { hasText: 'Het spel is afgelopen' }).waitFor({ state: 'visible', timeout: 8000 });

    await joinLog.goOnline();
    await joinPage.locator('#online-over', { hasText: 'Het spel is afgelopen' }).waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.getByRole('button', { name: 'Bekijk de uitslag' }).waitFor({ state: 'visible', timeout: 5000 });
    await joinPage.getByRole('button', { name: 'Naar het begin' }).waitFor({ state: 'visible', timeout: 5000 });

    assertNoPageErrors(hostPage);
    assert(joinErrors.length === 0, `Unexpected browser errors on joinPage:\n${joinErrors.join('\n')}`);
  } finally {
    await hostCtx.close();
    await joinCtx.close();
  }
}

async function testExpiredRoomRejoin(browser, baseUrl) {
  const ctx = await createMobileContext(browser);
  const page = await ctx.newPage();
  const unexpectedErrors = [];
  page.on('pageerror', (err) => unexpectedErrors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (!text.includes('/api/rooms/ZZZZ/ws') && !text.includes('status of 404')) {
        unexpectedErrors.push(`console.error: ${text}`);
      }
    }
  });

  try {
    await page.goto(baseUrl);
    await page.evaluate(async () => {
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('keyval-store');
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains('keyval')) {
            req.result.createObjectStore('keyval');
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('keyval', 'readwrite');
          tx.objectStore('keyval').put(
            {
              code: 'ZZZZ',
              profile: { name: 'Bram', color: '#4f8fd6', diceStyle: 'standard', pipStyle: 'pips' },
            },
            'onlineRoom',
          );
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    });

    await page.reload();
    await page.locator('.error-text', { hasText: 'Dit spel bestaat niet (meer).' }).waitFor({
      state: 'visible',
      timeout: 10000,
    });
    const homeBtn = page.getByRole('button', { name: 'Naar het begin' });
    await homeBtn.waitFor({ state: 'visible', timeout: 5000 });
    await homeBtn.click();
    await page.getByRole('button', { name: 'Spelen' }).waitFor({ state: 'visible', timeout: 5000 });

    assert(unexpectedErrors.length === 0, `Unexpected browser errors:\n${unexpectedErrors.join('\n')}`);
  } finally {
    await ctx.close();
  }
}

async function runM3Step2(baseUrl) {
  const browser = await launchBrowser();
  try {
    await testLiveThrowStreaming3d(browser, baseUrl);
    await testDeltaPresenceAndRejoin(browser, baseUrl);
    await testExpiredRoomRejoin(browser, baseUrl);
    console.log('[m3-step2] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runM3Step2).catch((err) => {
  console.error(err);
  process.exit(1);
});
