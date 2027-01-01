import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  createProfile,
  launchBrowser,
  newMobilePage,
  readShareLink,
  setQualityOff,
  withServer,
} from './helpers.mjs';

function guardNativeDialogs(page, label) {
  page.on('dialog', async (dialog) => {
    const msg = `${label}: unexpected native ${dialog.type()} dialog: ${dialog.message()}`;
    await dialog.dismiss().catch(() => {});
    throw new Error(msg);
  });
}

async function assertLayoutInvariants(page, label) {
  const result = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - window.innerWidth;
    const buttons = Array.from(document.querySelectorAll('main.screen button'));
    const badButtons = [];
    for (const btn of buttons) {
      const style = window.getComputedStyle(btn);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      if (rect.width < 47.5 || rect.height < 47.5) {
        badButtons.push({
          text: (btn.textContent || btn.getAttribute('aria-label') || '').trim(),
          width: Math.round(rect.width * 10) / 10,
          height: Math.round(rect.height * 10) / 10,
        });
      }
    }
    return { overflow, badButtons };
  });
  assert(
    result.overflow <= 0,
    `${label}: horizontal overflow detected (${result.overflow}px at ${390}x${844})`,
  );
  assert(
    result.badButtons.length === 0,
    `${label}: buttons below 48px touch target: ${JSON.stringify(result.badButtons)}`,
  );
}

async function waitForSheetSettled(page, selector = 'dialog.sheet-dialog[open] .sheet-drawer') {
  const drawer = typeof selector === 'string' ? page.locator(selector).last() : selector;
  await drawer.waitFor({ state: 'visible', timeout: 5000 });
  await page.waitForTimeout(280);
  return drawer;
}

async function dragDown(page, startX, startY, deltaY, steps = 8) {
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(startX, startY + (deltaY * i) / steps);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
}

async function testSheetMechanicsAndProfiles(page, baseUrl) {
  await page.goto(baseUrl);
  await setQualityOff(page);
  await assertLayoutInvariants(page, 'Home');

  await page.getByRole('button', { name: 'Instellingen' }).click();
  await page.locator('h1', { hasText: 'Instellingen' }).waitFor({ state: 'visible', timeout: 5000 });
  await assertLayoutInvariants(page, 'Settings');
  const buildText = (await page.locator('.build-version').textContent())?.trim() ?? '';
  assert(/^Hexxen v0\.9 · [0-9a-z]{5,}/.test(buildText), `Expected build version stamp, got ${buildText}`);
  await page.getByRole('button', { name: 'App herladen' }).click();
  const reloadSheet = await waitForSheetSettled(page, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
  assert((await reloadSheet.textContent())?.includes('App herladen?'), 'Expected reload confirm sheet in Settings');
  await reloadSheet.getByRole('button', { name: 'Annuleren' }).click();
  await reloadSheet.waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: 'Terug' }).click();

  await page.getByRole('button', { name: 'Opgeslagen spelers' }).click();
  await page.locator('h1', { hasText: 'Opgeslagen spelers' }).waitFor({ state: 'visible', timeout: 5000 });
  await assertLayoutInvariants(page, 'Profiles');

  await page.getByRole('button', { name: /Nieuwe speler/ }).click();
  const drawerEsc = await waitForSheetSettled(page);
  const dialogOpen = await page.locator('dialog.sheet-dialog[open]').count();
  assert(dialogOpen === 1, `Expected 1 open top-layer dialog, got ${dialogOpen}`);
  await page.keyboard.press('Escape');
  await drawerEsc.waitFor({ state: 'detached', timeout: 5000 });

  await page.getByRole('button', { name: /Nieuwe speler/ }).click();
  const drawerBackdrop = await waitForSheetSettled(page);
  const boxBackdrop = await drawerBackdrop.boundingBox();
  assert(boxBackdrop && boxBackdrop.y > 20, `Expected space above sheet drawer, got ${JSON.stringify(boxBackdrop)}`);
  await page.mouse.click(boxBackdrop.x + boxBackdrop.width / 2, Math.max(10, boxBackdrop.y - 30));
  await drawerBackdrop.waitFor({ state: 'detached', timeout: 5000 });

  await page.getByRole('button', { name: /Nieuwe speler/ }).click();
  const drawerSwipe = await waitForSheetSettled(page);
  const dragZone = drawerSwipe.locator('.sheet-drag-zone');
  const zoneBox = await dragZone.boundingBox();
  assert(zoneBox, 'Expected .sheet-drag-zone boundingBox');
  await dragDown(page, zoneBox.x + zoneBox.width / 2, zoneBox.y + 10, 140);
  await drawerSwipe.waitFor({ state: 'detached', timeout: 5000 });

  await page.getByRole('button', { name: /Nieuwe speler/ }).click();
  const drawerBack = await waitForSheetSettled(page);
  await page.goBack();
  await drawerBack.waitFor({ state: 'detached', timeout: 5000 });
  await page.locator('h1', { hasText: 'Opgeslagen spelers' }).waitFor({ state: 'visible', timeout: 5000 });

  await createProfile(page, 'Anna');
  await page.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
  await createProfile(page, 'Bram');
  await page.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });

  const bramRow = page.locator('.player-row', { hasText: 'Bram' });
  await bramRow.getByRole('button', { name: 'Verwijderen' }).click();
  const confirmCancelDrawer = await waitForSheetSettled(page, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
  assert(await page.locator('.confirm-sheet').isVisible(), 'Expected .confirm-sheet on Profiles delete');
  await confirmCancelDrawer.getByRole('button', { name: 'Annuleren' }).click();
  await confirmCancelDrawer.waitFor({ state: 'detached', timeout: 5000 });
  assert((await bramRow.count()) === 1, 'Expected Bram to remain after canceling delete');

  await bramRow.getByRole('button', { name: 'Verwijderen' }).click();
  const confirmDeleteDrawer = await waitForSheetSettled(page, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
  await confirmDeleteDrawer.getByRole('button', { name: 'Verwijderen' }).click();
  await confirmDeleteDrawer.waitFor({ state: 'detached', timeout: 5000 });
  assert((await page.locator('.player-row', { hasText: 'Bram' }).count()) === 0, 'Expected Bram deleted');

  await createProfile(page, 'Bram');
  await page.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });

  await page.getByRole('button', { name: 'Terug' }).click();
  await page.getByRole('button', { name: 'Spelen' }).waitFor({ state: 'visible', timeout: 5000 });
}

async function testAndroidBackAndLocalGameMenu(page, baseUrl) {
  await page.getByRole('button', { name: 'Spelen' }).click();
  await page.locator('h1', { hasText: 'Spelen' }).waitFor({ state: 'visible', timeout: 5000 });
  await assertLayoutInvariants(page, 'UnifiedLobby');

  await page.goBack();
  await page.getByRole('button', { name: 'Spelen' }).waitFor({ state: 'visible', timeout: 5000 });

  await page.getByRole('button', { name: 'Spelen' }).click();
  await page.locator('[role="checkbox"]', { hasText: 'Anna' }).click();
  await page.locator('[role="checkbox"]', { hasText: 'Bram' }).click();
  await assertLayoutInvariants(page, 'UnifiedLobby selected');
  await page.getByRole('button', { name: 'Start het spel' }).click();
  await page.locator('.pass-screen button.primary').click();
  await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 5000 });

  await page.getByRole('button', { name: 'Menu' }).click();
  const menuDrawer = await waitForSheetSettled(page);
  const undoBtn = menuDrawer.getByRole('button', { name: /Laatste actie ongedaan maken/ });
  assert(await undoBtn.isDisabled(), 'Expected Undo quick-action disabled before first throw');

  await menuDrawer.getByRole('button', { name: 'Instellingen' }).click();
  await menuDrawer.locator('#menu-title', { hasText: 'Instellingen' }).waitFor({ state: 'visible', timeout: 5000 });
  assert((await menuDrawer.getByText('Taal', { exact: true }).count()) === 0, 'Expected Language section hidden in in-game Settings');
  assert((await menuDrawer.getByText('Spelerscode & meldingen', { exact: true }).count()) === 0, 'Expected Player code section hidden in in-game Settings');
  await menuDrawer.locator('.sheet-header').getByRole('button', { name: 'Terug' }).click();
  await menuDrawer.locator('#menu-title', { hasText: 'Menu' }).waitFor({ state: 'visible', timeout: 5000 });

  await menuDrawer.getByRole('button', { name: 'Spelregels' }).click();
  await menuDrawer.locator('#menu-title', { hasText: 'Spelregels' }).waitFor({ state: 'visible', timeout: 5000 });
  const scrollInfo = await page.evaluate(() => {
    const scroller = document.querySelector('dialog.sheet-dialog[open] .sheet-scroll');
    if (!scroller) return null;
    scroller.scrollTop = 200;
    return {
      scrollTop: scroller.scrollTop,
      scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight,
    };
  });
  assert(scrollInfo && scrollInfo.scrollTop > 0, `Expected scrollable Rules view, got ${JSON.stringify(scrollInfo)}`);
  const scrollBox = await menuDrawer.locator('.sheet-scroll').boundingBox();
  assert(scrollBox, 'Expected .sheet-scroll boundingBox');
  await dragDown(page, scrollBox.x + scrollBox.width / 2, scrollBox.y + 80, 140);
  await page.waitForTimeout(200);
  assert(
    await page.locator('dialog.sheet-dialog[open] #menu-title', { hasText: 'Spelregels' }).isVisible(),
    'Expected vertical drag inside scrolled Rules sub-view NOT to dismiss GameMenu',
  );
  await menuDrawer.locator('.sheet-header').getByRole('button', { name: 'Terug' }).click();
  await menuDrawer.locator('#menu-title', { hasText: 'Menu' }).waitFor({ state: 'visible', timeout: 5000 });

  await menuDrawer.getByRole('button', { name: 'Feedback geven' }).click();
  const feedbackDrawer = await waitForSheetSettled(
    page,
    page.locator('dialog.sheet-dialog[open]').filter({ has: page.locator('h1', { hasText: /^Feedback$/ }) }).locator('.sheet-drawer'),
  );
  assert(
    await feedbackDrawer.locator('h1', { hasText: 'Feedback' }).isVisible(),
    'Expected FeedbackDialog sheet to open',
  );
  assert((await page.locator('dialog.sheet-dialog[open]').count()) === 2, 'Expected 2 stacked open sheets');

  await page.goBack();
  await feedbackDrawer.waitFor({ state: 'detached', timeout: 5000 });
  assert(
    await page.locator('dialog.sheet-dialog[open] #menu-title', { hasText: 'Menu' }).isVisible(),
    'Expected first goBack to close FeedbackDialog and keep GameMenu open',
  );

  await page.goBack();
  await menuDrawer.waitFor({ state: 'detached', timeout: 5000 });
  await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 5000 });

  await page.goBack();
  await page.waitForTimeout(200);
  await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 5000 });

  await page.getByRole('button', { name: 'Menu' }).click();
  const menuForQuit = await waitForSheetSettled(page);
  await menuForQuit.getByRole('button', { name: 'App herladen' }).click();
  const menuReloadSheet = await waitForSheetSettled(page, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
  assert((await menuReloadSheet.textContent())?.includes('App herladen?'), 'Expected reload confirm sheet in GameMenu');
  await menuReloadSheet.getByRole('button', { name: 'Annuleren' }).click();
  await menuReloadSheet.waitFor({ state: 'detached', timeout: 5000 });
  await menuForQuit.getByRole('button', { name: 'Stoppen met spel' }).click();
  const exitSheet = await waitForSheetSettled(
    page,
    page.getByRole('dialog', { name: 'Spel verlaten?' }).locator('.sheet-drawer'),
  );
  assert(await exitSheet.getByRole('button', { name: 'Later verder' }).isVisible(), 'Expected Continue later option in LocalExitSheet');
  assert(await exitSheet.getByRole('button', { name: 'Spel beëindigen' }).isVisible(), 'Expected End game option in LocalExitSheet');
  assert((await exitSheet.getByRole('button', { name: 'Annuleren' }).count()) === 0, 'Expected no Cancel button in LocalExitSheet');
  await exitSheet.getByRole('button', { name: 'Later verder' }).click();
  const saveConfirm = await waitForSheetSettled(page, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
  await saveConfirm.getByRole('button', { name: 'Later verder' }).click();
  await exitSheet.waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 5000 });

  await page.goto(`${baseUrl}/?room=ZZZZ`);
  const badInvite = await waitForSheetSettled(page, 'dialog.sheet-dialog.invite-sheet[open] .sheet-drawer');
  assert((await badInvite.textContent())?.includes('ZZZZ'), 'Expected ZZZZ in InviteJoinSheet');
  await badInvite.locator('.error-text', { hasText: 'Dit spel bestaat niet' }).waitFor({ state: 'visible', timeout: 5000 });
  await page.goBack();
  await badInvite.waitFor({ state: 'detached', timeout: 5000 });
  await page.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
  assert(page.url().startsWith(baseUrl), `Expected deep-link goBack to remain at origin, got ${page.url()}`);
}

async function testOnlineLobbyAndGameConfirmSheets(browser, baseUrl) {
  const hostCtx = await createMobileContext(browser);
  const joinCtx = await createMobileContext(browser);
  const leaveHostCtx = await createMobileContext(browser);
  const hostPage = await newMobilePage(hostCtx);
  const joinPage = await newMobilePage(joinCtx);
  const leaveHostPage = await newMobilePage(leaveHostCtx);
  guardNativeDialogs(hostPage, 'hostPage');
  guardNativeDialogs(joinPage, 'joinPage');
  guardNativeDialogs(leaveHostPage, 'leaveHostPage');

  try {
    await leaveHostPage.goto(baseUrl);
    await setQualityOff(leaveHostPage);
    await leaveHostPage.getByRole('button', { name: 'Spelen' }).click();
    await leaveHostPage.getByRole('button', { name: /Nieuwe speler/ }).click();
    await leaveHostPage.getByLabel('Naam').fill('HostLeave');
    await leaveHostPage.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await leaveHostPage.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
    await leaveHostPage.locator('.play-qr-bar .room-code').waitFor({ state: 'visible', timeout: 10000 });
    await leaveHostPage.locator('.topbar').getByRole('button', { name: 'Terug' }).click();
    await leaveHostPage.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 5000 });
    assert((await leaveHostPage.locator('dialog.sheet-dialog.confirm-sheet[open]').count()) === 0, 'Expected silent Back exit when solo in draft lobby');
    assertNoPageErrors(leaveHostPage);

    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await hostPage.getByRole('button', { name: /Nieuwe speler/ }).click();
    await hostPage.getByLabel('Naam').fill('Anna');
    await hostPage.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await hostPage.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });

    await hostPage.locator('.play-qr-bar .room-code').waitFor({ state: 'visible', timeout: 10000 });
    const code = (await hostPage.locator('.play-qr-bar .room-code').textContent())?.trim() ?? '';
    assert(/^[A-Z]{4}$/.test(code), `Expected 4-letter room code, got ${code}`);
    await assertLayoutInvariants(hostPage, 'Lobby host');

    const inviteLink = await readShareLink(hostPage, hostPage.locator('.play-qr-share'));
    const inviteKey = new URL(inviteLink).searchParams.get('k');
    const [verRes, infoRes, publicRes] = await Promise.all([
      fetch(`${baseUrl}/version.json`),
      fetch(`${baseUrl}/api/rooms/${code}`, { headers: { 'X-Room-Invite': inviteKey } }),
      fetch(`${baseUrl}/api/rooms/${code}`),
    ]);
    assert(verRes.ok && infoRes.ok, 'Expected /version.json and /api/rooms/:code to respond 200');
    const verJson = await verRes.json();
    const infoJson = await infoRes.json();
    assert(infoJson.protocol === 4, `Expected room protocol 4, got ${infoJson.protocol}`);
    assert(infoJson.buildId === verJson.buildId, `Expected matching buildId ${verJson.buildId}, got ${infoJson.buildId}`);
    assert(infoJson.hostName === 'Anna', `Expected hostName Anna, got ${infoJson.hostName}`);
    const publicJson = await publicRes.json();
    assert(!('hostName' in publicJson) && !('claimableSeats' in publicJson), `Expected public lookup without names, got ${JSON.stringify(publicJson)}`);

    await joinPage.goto(baseUrl);
    await setQualityOff(joinPage);
    await joinPage.goto(inviteLink);
    const inviteDrawer = await waitForSheetSettled(joinPage, 'dialog.sheet-dialog.invite-sheet[open] .sheet-drawer');
    const inviteText = (await inviteDrawer.textContent()) ?? '';
    assert(inviteText.includes(code) && inviteText.includes('Anna'), `Expected invite sheet with ${code} and Anna`);
    await inviteDrawer.getByLabel('Naam').fill('Bram');
    await inviteDrawer.locator('.color-pill').click();
    await inviteDrawer.getByRole('button', { name: 'Blauw', exact: true }).click();
    await inviteDrawer.getByRole('button', { name: 'Meedoen in lobby' }).click();
    await inviteDrawer.waitFor({ state: 'detached', timeout: 5000 });

    await hostPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    await assertLayoutInvariants(joinPage, 'Lobby joiner');

    await hostPage.getByRole('button', { name: 'Bram uit het spel halen' }).click();
    const kickLobbyDrawer = await waitForSheetSettled(hostPage, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
    assert(await hostPage.locator('.confirm-sheet').isVisible(), 'Expected .confirm-sheet for Lobby kick');
    await kickLobbyDrawer.getByRole('button', { name: 'Annuleren' }).click();
    await kickLobbyDrawer.waitFor({ state: 'detached', timeout: 5000 });
    await hostPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 5000 });

    await joinPage.locator('.topbar').getByRole('button', { name: 'Terug' }).click();
    const lobbyLeaveDrawer = await waitForSheetSettled(joinPage, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
    assert(await joinPage.locator('.confirm-sheet').isVisible(), 'Expected .confirm-sheet on Lobby back button');
    await lobbyLeaveDrawer.getByRole('button', { name: 'Annuleren' }).click();
    await lobbyLeaveDrawer.waitFor({ state: 'detached', timeout: 5000 });

    await joinPage.goBack();
    const lobbyBackGuardDrawer = await waitForSheetSettled(joinPage, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
    assert(await joinPage.locator('.confirm-sheet').isVisible(), 'Expected .confirm-sheet on joined Lobby goBack');
    await lobbyBackGuardDrawer.getByRole('button', { name: 'Spel verlaten' }).click();
    await lobbyBackGuardDrawer.waitFor({ state: 'detached', timeout: 5000 });
    await joinPage.waitForTimeout(350);
    await joinPage.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 5000 });

    await joinPage.goto(`${baseUrl}/?room=${code}`);
    const rejoinInvite = await waitForSheetSettled(joinPage, 'dialog.sheet-dialog.invite-sheet[open] .sheet-drawer');
    await rejoinInvite.getByRole('button', { name: 'Meedoen in lobby' }).click();
    await rejoinInvite.waitFor({ state: 'detached', timeout: 5000 });
    await hostPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });

    await hostPage.getByRole('button', { name: 'Start het spel' }).click();
    await hostPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });

    await hostPage.getByRole('button', { name: 'Menu' }).click();
    const hostMenuDrawer = await waitForSheetSettled(hostPage);

    await hostMenuDrawer.getByRole('button', { name: 'Tafel en stoelen' }).click();
    const tableDrawer = await waitForSheetSettled(hostPage, 'dialog.sheet-dialog[open]:has(#table-title) .sheet-drawer');
    assert(await tableDrawer.locator('#table-title', { hasText: 'Tafel en stoelen' }).isVisible(), 'Expected TableDialog');
    await tableDrawer.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await tableDrawer.waitFor({ state: 'detached', timeout: 5000 });

    await hostMenuDrawer.getByRole('button', { name: /Spelers beheren/ }).click();
    await hostMenuDrawer.locator('#menu-title', { hasText: 'Spelers beheren' }).waitFor({ state: 'visible', timeout: 5000 });
    await hostMenuDrawer.getByRole('button', { name: 'Bram uit het spel halen' }).click();
    const onlineKickDrawer = await waitForSheetSettled(hostPage, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
    assert(await hostPage.locator('.confirm-sheet').isVisible(), 'Expected .confirm-sheet on online kick');
    await onlineKickDrawer.getByRole('button', { name: 'Annuleren' }).click();
    await onlineKickDrawer.waitFor({ state: 'detached', timeout: 5000 });
    await hostMenuDrawer.locator('.sheet-header').getByRole('button', { name: 'Terug' }).click();
    await hostMenuDrawer.getByRole('button', { name: 'Sluiten' }).click();
    await hostMenuDrawer.waitFor({ state: 'detached', timeout: 5000 });

    await joinPage.getByRole('button', { name: 'Menu' }).click();
    const joinMenuDrawer = await waitForSheetSettled(joinPage);
    await joinMenuDrawer.getByRole('button', { name: 'Spel verlaten' }).click();
    const leaveConfirmDrawer = await waitForSheetSettled(joinPage, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
    assert(await joinPage.locator('.confirm-sheet').isVisible(), 'Expected .confirm-sheet on online leave');
    await leaveConfirmDrawer.getByRole('button', { name: 'Spel verlaten' }).click();
    await leaveConfirmDrawer.waitFor({ state: 'detached', timeout: 5000 });
    await joinPage.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 8000 });

    await hostPage.getByRole('button', { name: 'Menu' }).click();
    const hostEndMenu = await waitForSheetSettled(hostPage);
    await hostEndMenu.getByRole('button', { name: 'Spel beëindigen voor iedereen' }).click();
    const endConfirmDrawer = await waitForSheetSettled(hostPage, 'dialog.sheet-dialog.confirm-sheet[open] .sheet-drawer');
    assert(await hostPage.locator('.confirm-sheet').isVisible(), 'Expected .confirm-sheet on online end game');
    await endConfirmDrawer.getByRole('button', { name: 'Spel beëindigen' }).click();
    await endConfirmDrawer.waitFor({ state: 'detached', timeout: 5000 });
    await hostPage.locator('#online-over', { hasText: 'Het spel is afgelopen' }).waitFor({ state: 'visible', timeout: 8000 });

    assertNoPageErrors(hostPage);
    assertNoPageErrors(joinPage);
  } finally {
    await hostCtx.close();
    await joinCtx.close();
    await leaveHostCtx.close();
  }
}

async function testOfflinePoke(browser, baseUrl) {
  const hostCtx = await createMobileContext(browser);
  const joinCtx = await createMobileContext(browser);
  const hostPage = await newMobilePage(hostCtx);
  const joinPage = await newMobilePage(joinCtx);
  try {
    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await hostPage.getByRole('button', { name: /Nieuwe speler/ }).click();
    await hostPage.getByLabel('Naam').fill('Anna');
    await hostPage.getByRole('button', { name: 'Opslaan', exact: true }).click();
    await hostPage.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
    await hostPage.locator('.play-qr-bar .room-code').waitFor({ state: 'visible', timeout: 10000 });
    const code = (await hostPage.locator('.play-qr-bar .room-code').textContent())?.trim() ?? '';

    await joinPage.goto(baseUrl);
    await setQualityOff(joinPage);
    await joinPage.goto(`${baseUrl}/?room=${code}`);
    const inviteDrawer = await waitForSheetSettled(joinPage, 'dialog.sheet-dialog.invite-sheet[open] .sheet-drawer');
    await inviteDrawer.getByLabel('Naam').fill('Bram');
    await inviteDrawer.locator('.color-pill').click();
    await inviteDrawer.getByRole('button', { name: 'Blauw', exact: true }).click();
    await inviteDrawer.getByRole('button', { name: 'Meedoen in lobby' }).click();
    await inviteDrawer.waitFor({ state: 'detached', timeout: 5000 });
    await hostPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    await hostPage.getByRole('button', { name: 'Start het spel' }).click();
    await hostPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('.scoreboard').waitFor({ state: 'visible', timeout: 10000 });

    const hostStarts = await hostPage.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).isVisible().catch(() => false);
    const activePage = hostStarts ? hostPage : joinPage;
    const watcherPage = hostStarts ? joinPage : hostPage;
    const activeName = hostStarts ? 'Anna' : 'Bram';

    await activePage.close();
    await watcherPage.locator('.watch-card .presence-tag.offline').waitFor({ state: 'visible', timeout: 10000 });
    const pokeBtn = watcherPage.locator('.watch-actions').getByRole('button', { name: `Por ${activeName}` });
    await pokeBtn.waitFor({ state: 'visible', timeout: 5000 });
    await pokeBtn.click();
    await watcherPage.locator('.toasts', { hasText: 'heeft geen meldingen aan staan' }).waitFor({ state: 'visible', timeout: 5000 });
    assertNoPageErrors(watcherPage);
  } finally {
    await hostCtx.close();
    await joinCtx.close();
  }
}

async function seedSettings(page, patch) {
  await page.evaluate(async (p) => {
    await new Promise((resolve, reject) => {
      const req = indexedDB.open('keyval-store');
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('keyval', 'readwrite');
        const store = tx.objectStore('keyval');
        const getReq = store.get('settings');
        getReq.onsuccess = () => {
          const cur = getReq.result && typeof getReq.result === 'object' ? getReq.result : {};
          store.put({ ...cur, ...p }, 'settings');
        };
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  }, patch);
}

async function testWhatsNewSheet(browser, baseUrl) {
  const ctx = await createMobileContext(browser);
  const page = await newMobilePage(ctx);
  guardNativeDialogs(page, 'whatsNewPage');
  try {
    await page.goto(baseUrl);
    await page.getByRole('button', { name: 'Instellingen' }).waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(200);
    assert((await page.getByRole('dialog', { name: 'Wat is er nieuw' }).count()) === 0, 'Fresh install must not auto-open WhatsNewSheet');

    await page.setViewportSize({ width: 361, height: 720 });
    await page.getByRole('button', { name: 'Instellingen' }).click();
    await page.getByRole('button', { name: 'Wat is er nieuw' }).click();
    const manualDrawer = await waitForSheetSettled(page, 'dialog.sheet-dialog[open] .sheet-drawer');
    const manualText = (await manualDrawer.textContent()) ?? '';
    assert(manualText.includes('Versie 0.9'), `Expected Versie 0.9 in WhatsNewSheet, got ${manualText}`);
    assert(manualText.includes('QR-lobby'), `Expected QR-lobby bullet in NL WhatsNewSheet, got ${manualText}`);
    const nlCheckBox = await manualDrawer.locator('.whats-new-optout input[type="checkbox"]').boundingBox();
    const nlSpanBox = await manualDrawer.locator('.whats-new-optout span').boundingBox();
    assert(nlCheckBox && nlSpanBox, 'Expected NL WhatsNew opt-out checkbox and label boxes');
    assert(nlSpanBox.x > nlCheckBox.x, `Expected NL checkbox label to the right of checkbox, got x=${nlSpanBox.x} vs ${nlCheckBox.x}`);
    assert(nlSpanBox.height <= 26, `Expected single-line NL checkbox label at 361px, got height=${nlSpanBox.height}`);
    await manualDrawer.getByRole('button', { name: 'Begrepen' }).click();
    await manualDrawer.waitFor({ state: 'detached', timeout: 5000 });

    await page.getByRole('button', { name: 'English' }).click();
    await page.getByRole('button', { name: "What's new" }).click();
    const enManualDrawer = await waitForSheetSettled(page, 'dialog.sheet-dialog[open] .sheet-drawer');
    const enManualText = (await enManualDrawer.textContent()) ?? '';
    assert(enManualText.includes('Version 0.9'), `Expected Version 0.9 in EN WhatsNewSheet, got ${enManualText}`);
    const enCheckBox = await enManualDrawer.locator('.whats-new-optout input[type="checkbox"]').boundingBox();
    const enSpanBox = await enManualDrawer.locator('.whats-new-optout span').boundingBox();
    assert(enCheckBox && enSpanBox, 'Expected EN WhatsNew opt-out checkbox and label boxes');
    assert(enSpanBox.x > enCheckBox.x, `Expected EN checkbox label to the right of checkbox, got x=${enSpanBox.x} vs ${enCheckBox.x}`);
    assert(enSpanBox.height <= 26, `Expected single-line EN checkbox label at 361px, got height=${enSpanBox.height}`);
    await enManualDrawer.getByRole('button', { name: 'Got it' }).click();
    await enManualDrawer.waitFor({ state: 'detached', timeout: 5000 });
    await page.getByRole('button', { name: 'Nederlands' }).click();

    const wakeToggle = page.getByRole('switch', { name: 'Scherm aan houden' });
    await wakeToggle.waitFor({ state: 'visible', timeout: 5000 });
    const wakeBefore = await wakeToggle.isChecked();
    await wakeToggle.click();
    assert((await wakeToggle.isChecked()) !== wakeBefore, 'Expected Wake Lock toggle to flip state');
    await wakeToggle.click();

    await page.getByRole('button', { name: 'Geluiden & trillen testen' }).click();
    const previewBtns = page.locator('.sound-preview-grid button');
    assert((await previewBtns.count()) === 8, `Expected 8 sound preview buttons, got ${await previewBtns.count()}`);
    await assertLayoutInvariants(page, 'Settings with sound preview board');
    await previewBtns.first().click();
    await page.getByRole('button', { name: 'Test trillen', exact: true }).click();
    await page.getByRole('button', { name: 'Geluiden & trillen testen' }).click();
    await page.setViewportSize({ width: 390, height: 844 });

    await seedSettings(page, { seenWhatsNewVersion: '0.8', hideWhatsNew: false });
    await page.goto(`${baseUrl}/?room=ZZZZ`);
    await waitForSheetSettled(page, 'dialog.sheet-dialog.invite-sheet[open] .sheet-drawer');
    assert((await page.getByRole('dialog', { name: 'Wat is er nieuw' }).count()) === 0, 'Invite link must suppress WhatsNewSheet');
    await page.locator('dialog.sheet-dialog.invite-sheet[open]').getByRole('button', { name: 'Sluiten' }).click();
    const afterInvite = await waitForSheetSettled(page, 'dialog.sheet-dialog[open] .sheet-drawer');
    assert(((await afterInvite.textContent()) ?? '').includes('Versie 0.9'), 'Expected WhatsNewSheet on Home after dismissing invite');
    await afterInvite.getByRole('button', { name: 'Begrepen' }).click();
    await afterInvite.waitFor({ state: 'detached', timeout: 5000 });

    await page.reload();
    await page.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(200);
    assert((await page.getByRole('dialog', { name: 'Wat is er nieuw' }).count()) === 0, 'Closing WhatsNewSheet must mark current version as seen');

    await seedSettings(page, { seenWhatsNewVersion: '0.8', hideWhatsNew: false });
    await page.reload();
    const muteDrawer = await waitForSheetSettled(page, 'dialog.sheet-dialog[open] .sheet-drawer');
    await muteDrawer.locator('input[type="checkbox"]').check();
    await muteDrawer.getByRole('button', { name: 'Begrepen' }).click();
    await muteDrawer.waitFor({ state: 'detached', timeout: 5000 });

    await seedSettings(page, { seenWhatsNewVersion: '0.8' });
    await page.reload();
    await page.getByRole('button', { name: 'Spelen', exact: true }).waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(200);
    assert((await page.getByRole('dialog', { name: 'Wat is er nieuw' }).count()) === 0, 'hideWhatsNew must suppress future versions');

    assertNoPageErrors(page, (err) => err.includes('status of 404 (Not Found)'));
  } finally {
    await ctx.close();
  }
}

async function assertDutchButtonsFit(page, label) {
  const result = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const buttons = Array.from(document.querySelectorAll('main.screen button, .game button'));
    const clipped = [];
    for (const btn of buttons) {
      const style = window.getComputedStyle(btn);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const clipX = btn.scrollWidth - btn.clientWidth;
      if (clipX > 1) {
        clipped.push({
          text: (btn.textContent || btn.getAttribute('aria-label') || '').trim().slice(0, 40),
          clipX: Math.round(clipX * 10) / 10,
          width: Math.round(rect.width * 10) / 10,
        });
      }
    }
    return { overflow, clipped };
  });
  assert(result.overflow <= 0, `${label}: horizontal overflow at 361x720 (${result.overflow}px)`);
  assert(result.clipped.length === 0, `${label}: clipped Dutch buttons at 361x720: ${JSON.stringify(result.clipped)}`);
}

async function testDutchButtonFit361(browser, baseUrl) {
  const ctx = await createMobileContext(browser);
  const page = await newMobilePage(ctx);
  try {
    await page.setViewportSize({ width: 361, height: 720 });
    await page.goto(baseUrl);
    await setQualityOff(page);
    await assertDutchButtonsFit(page, 'NL 361x720 Home');

    await page.getByRole('button', { name: 'Instellingen' }).click();
    await page.locator('h1', { hasText: 'Instellingen' }).waitFor({ state: 'visible', timeout: 5000 });
    await assertDutchButtonsFit(page, 'NL 361x720 Settings');
    await page.getByRole('button', { name: 'Terug' }).click();

    await page.getByRole('button', { name: 'Spelregels' }).click();
    await page.locator('h1', { hasText: 'Spelregels' }).waitFor({ state: 'visible', timeout: 5000 });
    await assertDutchButtonsFit(page, 'NL 361x720 Rules');
    await page.getByRole('button', { name: 'Terug' }).click();

    await page.getByRole('button', { name: 'Speelgeschiedenis' }).click();
    await page.locator('h1', { hasText: 'Speelgeschiedenis' }).waitFor({ state: 'visible', timeout: 5000 });
    await assertDutchButtonsFit(page, 'NL 361x720 History');
    await page.getByRole('button', { name: 'Terug' }).click();

    await page.getByRole('button', { name: 'Opgeslagen spelers' }).click();
    await page.locator('h1', { hasText: 'Opgeslagen spelers' }).waitFor({ state: 'visible', timeout: 5000 });
    await createProfile(page, 'Anna');
    await page.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
    await createProfile(page, 'Maximiliaan');
    await page.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
    await assertDutchButtonsFit(page, 'NL 361x720 Profiles');
    await page.getByRole('button', { name: 'Terug' }).click();

    await page.getByRole('button', { name: 'Spelen' }).click();
    await page.locator('.play-qr-bar .room-code').waitFor({ state: 'visible', timeout: 10000 });
    await assertDutchButtonsFit(page, 'NL 361x720 PlayChoice');

    await page.locator('[role="checkbox"]', { hasText: 'Anna' }).click();
    await page.locator('[role="checkbox"]', { hasText: 'Maximiliaan' }).click();
    await page.getByRole('button', { name: 'Start het spel' }).click();
    await page.locator('.pass-screen button.primary').waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('.pass-screen button.primary').click();
    await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).waitFor({ state: 'visible', timeout: 5000 });
    await assertDutchButtonsFit(page, 'NL 361x720 GameScreen hand');
    await page.locator('.hud-bottom button', { hasText: /^\s*Gooi\s*$/ }).click();
    await page.locator('button.pass-btn').waitFor({ state: 'visible', timeout: 5000 });
    await assertDutchButtonsFit(page, 'NL 361x720 GameScreen settled');

    assertNoPageErrors(page);
  } finally {
    await ctx.close();
  }
}

async function runUiPolish(baseUrl) {
  const browser = await launchBrowser();
  try {
    const context = await createMobileContext(browser);
    const page = await newMobilePage(context);
    guardNativeDialogs(page, 'mainPage');

    await testSheetMechanicsAndProfiles(page, baseUrl);
    await testAndroidBackAndLocalGameMenu(page, baseUrl);
    assertNoPageErrors(page, (err) => err.includes('status of 404 (Not Found)'));
    await context.close();

    await testOnlineLobbyAndGameConfirmSheets(browser, baseUrl);
    await testOfflinePoke(browser, baseUrl);
    await testWhatsNewSheet(browser, baseUrl);
    await testDutchButtonFit361(browser, baseUrl);
    console.log('[ui-polish] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runUiPolish).catch((err) => {
  console.error(err);
  process.exit(1);
});
