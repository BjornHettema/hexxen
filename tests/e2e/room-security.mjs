import {
  E2E_ADMIN_KEY,
  assert,
  assertNoPageErrors,
  createProfile,
  launchBrowser,
  newMobilePage,
  readShareLink,
  saveFailureScreenshot,
  setQualityOff,
  withServer,
} from './helpers.mjs';

const PROTOCOL = 4;
const profile = (name, color) => ({ name, color, diceStyle: 'standard', pipStyle: 'pips' });

function openSocket(baseUrl, code) {
  const ws = new WebSocket(`${baseUrl.replace(/^http/, 'ws')}/api/rooms/${code}/ws`);
  const received = [];
  const waiting = [];
  ws.addEventListener('message', (event) => {
    if (event.data === 'pong') return;
    const msg = JSON.parse(String(event.data));
    received.push(msg);
    for (const w of [...waiting]) {
      if (!w.match(msg)) continue;
      waiting.splice(waiting.indexOf(w), 1);
      w.resolve(msg);
    }
  });
  const next = (match, label) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${label}: ${JSON.stringify(received)}`)), 8000);
      waiting.push({
        match,
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      });
    });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve);
    ws.addEventListener('error', () => reject(new Error('Socket failed to open')));
  });
  const ask = (msg, match, label) => {
    const reply = next(match, label);
    ws.send(JSON.stringify(msg));
    return reply;
  };
  return { ws, received, ready, ask, next };
}

const isError = (code) => (msg) => msg.t === 'error' && msg.code === code;

async function attackDraftRoom(baseUrl) {
  const host = 'security-host-0001';
  const res = await fetch(`${baseUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hostClientId: host }),
  });
  const { code, token } = await res.json();
  assert(typeof token === 'string' && token.length === 64, 'Expected POST /api/rooms to return the host token');

  const attacker = openSocket(baseUrl, code);
  await attacker.ready;
  const hijack = { t: 'hello', clientId: host, protocol: PROTOCOL, profile: profile('Mallory', '#4f8fd6') };
  await attacker.ask(hijack, isError('AUTH_FAILED'), 'AUTH_FAILED on host hijack');
  await attacker.ask({ ...hijack, token: 'guess' }, isError('AUTH_FAILED'), 'AUTH_FAILED on wrong token');
  await attacker.ask({ t: 'end' }, isError('NOT_JOINED'), 'NOT_JOINED on end');
  assert(!JSON.stringify(attacker.received).includes(token), 'Host token leaked to the attacker');

  const real = openSocket(baseUrl, code);
  await real.ready;
  const welcome = await real.ask(
    {
      t: 'syncHostRoster',
      clientId: host,
      protocol: PROTOCOL,
      token,
      host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
      guests: [{ id: 'prof-bram', profile: profile('Bram', '#c4473a') }],
    },
    (msg) => msg.t === 'welcome',
    'host welcome',
  );
  const key = welcome.snapshot.inviteKey;
  assert(/^[2-9A-Z]{8}$/.test(key), `Expected invite key for the host, got ${key}`);

  const claim = {
    t: 'hello',
    clientId: 'security-thief-01',
    protocol: PROTOCOL,
    profile: profile('Thief', '#5bb37a'),
    claimSeatId: 'prof-bram',
  };
  await attacker.ask(claim, isError('SEAT_TAKEN'), 'rejected keyless claim');
  await attacker.ask({ ...claim, clientId: 'prof-anna', claimSeatId: undefined }, isError('AUTH_FAILED'), 'rejected public id reuse');
  attacker.ws.close();
  real.ws.close();

  const open = await (await fetch(`${baseUrl}/api/rooms/${code}`)).json();
  assert(open.exists && !('claimableSeats' in open) && !('hostName' in open), `Public lookup leaks names: ${JSON.stringify(open)}`);
  const invited = await (await fetch(`${baseUrl}/api/rooms/${code}`, { headers: { 'X-Room-Invite': key } })).json();
  assert(invited.hostName === 'Anna' && invited.claimableSeats?.length === 1, 'Expected names with a valid invite key');
  console.log('[room-security] draft hijack, keyless claim and public lookup blocked');
  return code;
}

async function testRateLimits(baseUrl, code) {
  const ip = { 'CF-Connecting-IP': '203.0.113.9' };
  const lookups = [];
  for (let i = 0; i < 40; i++) lookups.push((await fetch(`${baseUrl}/api/rooms/${code}`, { headers: ip })).status);
  assert(lookups.includes(429), `Expected 429 after a room lookup burst, got ${lookups.join()}`);
  const wrong = [];
  for (let i = 0; i < 8; i++) {
    wrong.push((await fetch(`${baseUrl}/api/feedback`, { headers: { ...ip, 'X-Admin-Key': `wrong-${i}` } })).status);
  }
  assert(wrong[0] === 401 && wrong.includes(429), `Expected 401 then 429 on wrong admin keys, got ${wrong.join()}`);
  const locked = await fetch(`${baseUrl}/api/feedback`, { headers: { ...ip, 'X-Admin-Key': E2E_ADMIN_KEY } });
  assert(locked.status === 429, `Expected the burst to stay locked, got ${locked.status}`);
  console.log('[room-security] room lookup and admin rate limits PASS');
}

async function testClaimUndoAndTakeover(baseUrl) {
  const browser = await launchBrowser();
  const size = { locale: 'nl-NL', viewport: { width: 361, height: 720 } };
  const hostCtx = await browser.newContext(size);
  const basCtx = await browser.newContext(size);
  const casCtx = await browser.newContext(size);
  const hostPage = await newMobilePage(hostCtx);
  const basPage = await newMobilePage(basCtx);
  const casPage = await newMobilePage(casCtx);
  try {
    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await createProfile(hostPage, 'Anna');
    await createProfile(hostPage, 'Bram');
    await hostPage.locator('.play-qr-bar .room-code').waitFor({ state: 'visible', timeout: 10000 });
    await hostPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    const link = await readShareLink(hostPage, hostPage.locator('.play-qr-share'));

    await basPage.goto(link);
    const invite = basPage.locator('dialog.sheet-dialog.invite-sheet[open]');
    await invite.getByRole('radio', { name: /Plek overnemen: Bram/ }).click();
    await invite.getByLabel('Naam').fill('Bas');
    await invite.getByRole('button', { name: 'Plek overnemen: Bram' }).last().click();
    const notice = hostPage.locator('.room-notice', { hasText: 'Bas speelt nu op een eigen telefoon voor Bram.' });
    await notice.waitFor({ state: 'visible', timeout: 8000 });
    await hostPage.waitForTimeout(500);
    await hostPage.screenshot({ path: `${process.env.E2E_ARTIFACTS_DIR ?? '/tmp'}/room-seat-claimed.png` });
    await notice.getByRole('button', { name: 'Ongedaan maken' }).click();
    await basPage.getByText('Je bent uit het spel gehaald').first().waitFor({ state: 'visible', timeout: 8000 });
    await hostPage.locator('.player-row', { hasText: 'Bram' }).waitFor({ state: 'visible', timeout: 8000 });
    assert((await hostPage.locator('.room-notice').count()) === 0, 'Expected the claim notice to close after undo');
    console.log('[room-security] seat claim notice and undo PASS');

    await casPage.goto(link);
    const casInvite = casPage.locator('dialog.sheet-dialog.invite-sheet[open]');
    await casInvite.getByRole('radio', { name: /nieuwe speler/i }).click().catch(() => undefined);
    await casInvite.getByLabel('Naam').fill('Cas');
    await casInvite.getByRole('button', { name: 'Meedoen in lobby' }).click();
    await hostPage.locator('strong', { hasText: 'Spelers (3)' }).waitFor({ state: 'visible', timeout: 10000 });

    await hostCtx.setOffline(true);
    await hostPage.goto('about:blank').catch(() => undefined);
    const offlineAt = Date.now();
    const takeOver = casPage.getByRole('button', { name: 'Word host' });
    await casPage.waitForTimeout(20_000);
    assert(!(await takeOver.isVisible()), 'Takeover must stay hidden before 30 seconds');
    await takeOver.waitFor({ state: 'visible', timeout: 20_000 });
    assert(Date.now() - offlineAt >= 29_000, 'Takeover appeared too early');
    await casPage.screenshot({ path: `${process.env.E2E_ARTIFACTS_DIR ?? '/tmp'}/room-take-over.png` });
    await takeOver.click();
    await casPage.getByRole('button', { name: 'Start het spel' }).waitFor({ state: 'visible', timeout: 8000 });
    await takeOver.waitFor({ state: 'detached', timeout: 5000 });
    assertNoPageErrors(casPage);
    console.log('[room-security] 30 second host takeover PASS');
  } catch (err) {
    await saveFailureScreenshot(hostPage, 'room-security-host');
    await saveFailureScreenshot(basPage, 'room-security-bas');
    await saveFailureScreenshot(casPage, 'room-security-cas');
    throw err;
  } finally {
    await browser.close();
  }
}

async function testActionLimitRollover(baseUrl) {
  const clientId = 'security-marathon-1';
  const host = profile('Anna', '#d9a441');
  const actions = [
    { type: 'addPlayer', id: 'prof-anna', name: 'Anna' },
    { type: 'addPlayer', id: 'prof-bram', name: 'Bram' },
    { type: 'setSeatOrder', seatOrder: ['prof-anna', 'prof-bram'] },
  ];
  while (actions.length < 3800) {
    actions.push(actions.length === 3 ? { type: 'startRound', starterId: 'prof-anna' } : { type: 'startRound' });
    for (const dice of [[5, 4], [6, 3]]) actions.push({ type: 'throw', dice }, { type: 'stop' });
  }
  const res = await fetch(`${baseUrl}/api/rooms/promote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      hostClientId: clientId,
      phase: 'playing',
      host: { id: 'prof-anna', profile: host },
      guests: [{ id: 'prof-bram', profile: profile('Bram', '#c4473a') }],
      table: { shape: 'round', diameter: 94, length: 160, width: 90, seats: { 'prof-anna': 0, 'prof-bram': 0.5 }, direction: 'cw' },
      actions,
    }),
  });
  assert(res.ok, `Expected to seed a ${actions.length} action room, got ${res.status}: ${res.ok ? '' : await res.text()}`);
  const { code, token } = await res.json();

  const browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'nl-NL', viewport: { width: 361, height: 720 } });
  const page = await newMobilePage(context);
  try {
    await page.goto(baseUrl);
    await setQualityOff(page);
    await page.evaluate(
      ({ room, id }) =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('keyval-store');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction('keyval', 'readwrite');
            tx.objectStore('keyval').put(id, 'clientId');
            tx.objectStore('keyval').put(room, 'onlineRoom');
            tx.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        }),
      { room: { code, profile: host, token }, id: clientId },
    );
    await page.reload();
    const notice = page.locator('.room-notice', { hasText: 'bijna vol' });
    await notice.waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${process.env.E2E_ARTIFACTS_DIR ?? '/tmp'}/room-almost-full.png` });
    await notice.getByRole('button', { name: 'Nieuwe kamer' }).click();
    await page.locator('.confirm-sheet').getByRole('button', { name: 'Nieuwe kamer' }).click();
    const fresh = page.locator('.play-qr-bar .room-code');
    await fresh.waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForFunction((old) => document.querySelector('.play-qr-bar .room-code')?.textContent !== old, code);
    const old = await (await fetch(`${baseUrl}/api/rooms/${code}`)).json();
    assert(old.phase === 'ended', `Expected the full room to end, got ${old.phase}`);
    await page.locator('.topbar').getByRole('button', { name: 'Terug' }).click();
    await page.getByRole('button', { name: 'Speelgeschiedenis' }).click();
    await page.getByText(/rondes/).first().waitFor({ state: 'visible', timeout: 8000 });
    assertNoPageErrors(page);
    console.log('[room-security] action limit rollover keeps the game in history PASS');
  } catch (err) {
    await saveFailureScreenshot(page, 'room-security-rollover');
    throw err;
  } finally {
    await browser.close();
  }
}

async function createRawRoom(baseUrl, clientId) {
  const res = await fetch(`${baseUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hostClientId: clientId }),
  });
  const { code, token } = await res.json();
  const host = openSocket(baseUrl, code);
  await host.ready;
  await host.ask(
    {
      t: 'syncHostRoster',
      clientId,
      protocol: PROTOCOL,
      token,
      host: { id: 'prof-anna', profile: profile('Anna', '#d9a441') },
      guests: [{ id: 'prof-bram', profile: profile('Bram', '#c4473a') }],
    },
    (msg) => msg.t === 'welcome',
    'raw host welcome',
  );
  return { code, token, host };
}

function keepPinging(socket) {
  socket.ws.send('ping');
  const timer = setInterval(() => socket.ws.send('ping'), 10_000);
  return () => clearInterval(timer);
}

async function testSilentHost(baseUrl) {
  const { code, host } = await createRawRoom(baseUrl, 'security-silent-01');
  const friend = openSocket(baseUrl, code);
  await friend.ready;
  const hello = { t: 'hello', clientId: 'security-friend-01', protocol: PROTOCOL, profile: profile('Cas', '#5bb37a') };
  await friend.ask(hello, (msg) => msg.t === 'welcome', 'friend welcome');
  const stop = keepPinging(friend);
  const started = Date.now();
  while (!friend.received.some((m) => m.t === 'presence' && m.hostOfflineSince !== null)) {
    assert(Date.now() - started < 50_000, 'Expected the room to notice a silent host without any message');
    await new Promise((r) => setTimeout(r, 250));
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  assert(host.ws.readyState === WebSocket.OPEN, 'Expected the silent host connection to still be open');
  const taken = (msg) => msg.t === 'snapshot' && msg.snapshot.hostId === hello.clientId;
  const snap = await friend.ask({ t: 'claimHost' }, taken, 'takeover from a silent host');
  const bram = snap.snapshot.players.find((p) => p.id === 'prof-bram');
  assert(bram.ownerId === hello.clientId && bram.guest, 'Expected Bram to move to the new host phone');
  stop();
  host.ws.close();
  friend.ws.close();
  console.log(`[room-security] silent host noticed after ${seconds}s, friends moved PASS`);
}

async function testQuitAndRejoin(baseUrl) {
  const { code, host } = await createRawRoom(baseUrl, 'security-rejoin-01');
  const stop = keepPinging(host);
  const browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'nl-NL', viewport: { width: 361, height: 720 } });
  const page = await newMobilePage(context);
  const join = async () => {
    await page.goto(`${baseUrl}/?room=${code}`);
    const sheet = page.locator('dialog.sheet-dialog.invite-sheet[open]');
    const name = sheet.getByLabel('Naam');
    await sheet.getByRole('button', { name: 'Meedoen in lobby' }).waitFor({ state: 'visible', timeout: 8000 });
    if (await name.isVisible()) {
      await name.fill('Cas');
      await sheet.locator('.color-pill').click();
      await sheet.getByRole('button', { name: 'Blauw', exact: true }).click();
    }
    await sheet.getByRole('button', { name: 'Meedoen in lobby' }).click();
  };
  try {
    await page.goto(baseUrl);
    await setQualityOff(page);
    await join();
    await page.locator('strong', { hasText: 'Spelers (3)' }).waitFor({ state: 'visible', timeout: 10000 });
    host.ws.send(JSON.stringify({ t: 'start', starterId: 'prof-anna' }));
    await page.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByRole('button', { name: 'Menu' }).click();
    const left = host.next((m) => m.t === 'snapshot' && m.snapshot.players.some((p) => p.name === 'Cas' && p.left), 'Cas leaving');
    await page.getByRole('button', { name: 'Spel verlaten' }).first().click();
    await page.locator('.confirm-sheet').getByRole('button', { name: 'Spel verlaten' }).click();
    await left;
    await page.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 8000 });
    const back = host.next((m) => m.t === 'snapshot' && m.snapshot.players.some((p) => p.name === 'Cas' && !p.left), 'Cas rejoining');
    await join();
    const snap = await back;
    assert(snap.snapshot.players.filter((p) => p.name === 'Cas').length === 1, 'Expected Cas to return as the same player');
    await page.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
    assertNoPageErrors(page);
    console.log('[room-security] quit mid-game and rejoin PASS');
  } catch (err) {
    await saveFailureScreenshot(page, 'room-security-rejoin');
    throw err;
  } finally {
    stop();
    host.ws.close();
    await browser.close();
  }
}

async function testLargePhotos(baseUrl) {
  const browser = await launchBrowser();
  const context = await browser.newContext({ locale: 'nl-NL', viewport: { width: 361, height: 720 } });
  const page = await newMobilePage(context);
  try {
    await page.goto(baseUrl);
    await setQualityOff(page);
    await page.getByRole('button', { name: 'Spelen' }).click();
    await createProfile(page, 'Anna');
    await createProfile(page, 'Bram');
    await page.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('.topbar').getByRole('button', { name: 'Terug' }).click();
    await page.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(600);
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('keyval-store');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const tx = open.result.transaction('keyval', 'readwrite');
            const store = tx.objectStore('keyval');
            const read = store.get('profiles');
            read.onsuccess = () => {
              const big = read.result.map((p, i) => ({ ...p, coasterPhoto: `data:image/webp;base64,${'AB'[i].repeat(37_400)}` }));
              store.put(big, 'profiles');
            };
            tx.oncomplete = () => {
              open.result.close();
              resolve();
            };
          };
        }),
    );
    await page.reload();
    await page.getByRole('button', { name: 'Spelen', exact: true }).click();
    const code = (await page.locator('.play-qr-bar .room-code').textContent({ timeout: 10000 })).trim();
    for (const name of ['Anna', 'Bram']) {
      const row = page.locator('.player-row', { hasText: name });
      if ((await row.getAttribute('aria-checked')) !== 'true') await row.click();
    }
    await page.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(1500);
    const friend = openSocket(baseUrl, code);
    await friend.ready;
    const photos = friend.next((m) => m.t === 'coasters', 'both coaster photos');
    friend.ws.send(
      JSON.stringify({ t: 'hello', clientId: 'security-photos-01', protocol: PROTOCOL, profile: profile('Cas', '#5bb37a') }),
    );
    const sizes = Object.values((await photos).photos).map((x) => x.length);
    assert(sizes.length === 2 && sizes.every((n) => n > 37_000), `Expected two full photos, got ${sizes.join()}`);
    friend.ws.close();
    console.log('[room-security] two maximum size coaster photos PASS');
  } catch (err) {
    await saveFailureScreenshot(page, 'room-security-photos');
    throw err;
  } finally {
    await browser.close();
  }
}

async function run(baseUrl) {
  const code = await attackDraftRoom(baseUrl);
  await testRateLimits(baseUrl, code);
  await testQuitAndRejoin(baseUrl);
  await testLargePhotos(baseUrl);
  await testSilentHost(baseUrl);
  await testActionLimitRollover(baseUrl);
  await testClaimUndoAndTakeover(baseUrl);
  console.log('[room-security] PASS');
}

withServer(run).catch((err) => {
  console.error(err);
  process.exit(1);
});
