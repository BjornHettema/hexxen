import {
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

async function rerollBothAndThrow(page) {
  await page.getByRole('button', { name: 'Gooi beide opnieuw' }).click();
  await throwOff(page);
}

async function runRiggedPopups(baseUrl) {
  const queue = [
    0,
    0, 0,
    1, 0,
    2, 0,
    2, 1,
    3, 3,
    4, 1,
    3, 0,
    5, 2,
    5, 3,
    5, 1,
    5, 0,
    3, 0,
    3, 1,
    4, 4,
  ];

  const browser = await launchBrowser();
  try {
    const context = await createMobileContext(browser);
    const page = await newMobilePage(context);
    await installRiggedRandom(page, queue);

    await page.goto(baseUrl);
    await setQualityOff(page);
    await page.getByRole('button', { name: 'Spelen' }).click();
    await page.getByRole('button', { name: /Eén telefoon/ }).click();

    await createProfile(page, 'Anna');
    await createProfile(page, 'Bram');
    await createProfile(page, 'Chris');
    await page.getByRole('button', { name: 'Verder' }).click();
    await page.getByRole('button', { name: 'Start het spel' }).click();

    const p1Btn = page.locator('.pass-screen button.primary');
    await p1Btn.waitFor({ state: 'visible', timeout: 5000 });
    assert((await p1Btn.textContent())?.includes('Anna'), 'Expected Anna to start Round 1');
    await p1Btn.click();

    await throwOff(page);
    await dismissBig(page, /Proost!/, /Jij bent de Heks!/);

    await rerollBothAndThrow(page);
    const mexResult = page.locator('.hud-bottom .mex-result');
    await mexResult.waitFor({ state: 'visible', timeout: 5000 });
    assert((await mexResult.textContent()) === '21', 'Expected 21 in .mex-result');
    await page.locator('button.pass-btn').click();
    await page.waitForTimeout(300);
    assert(!(await page.locator('.big-moment.coward').isVisible().catch(() => false)), 'Expected no coward popup for 21');

    const p2Btn = page.locator('.pass-screen button.primary');
    await p2Btn.waitFor({ state: 'visible', timeout: 8000 });
    assert((await p2Btn.textContent())?.includes('Bram'), 'Expected Bram second');
    await p2Btn.click();

    await throwOff(page);
    await dismissBig(page, /Proost!/, /Alle anderen drinken!/);

    await rerollBothAndThrow(page);
    const toast32 = page.locator('.toasts .toast', { hasText: '32: gratis worp' });
    await toast32.waitFor({ state: 'visible', timeout: 5000 });
    await page.locator('.free-badge').waitFor({ state: 'visible', timeout: 5000 });
    assert((await page.locator('.throw-ring').textContent())?.includes('1/3'), 'Expected ThrowRing to stay at 1/3');

    await rerollBothAndThrow(page);
    await page.locator('.big-moment.witchDouble').waitFor({ state: 'visible', timeout: 5000 });
    await dismissBig(page, /Proost!/, /Dubbel: Anna drinkt!/);

    await rerollBothAndThrow(page);

    const p3Btn = page.locator('.pass-screen button.primary');
    await p3Btn.waitFor({ state: 'visible', timeout: 8000 });
    assert((await p3Btn.textContent())?.includes('Chris'), 'Expected Chris third');
    await p3Btn.click();

    await throwOff(page);
    await page.locator('button.pass-btn').click();
    await page.locator('.confirm-sheet button', { hasText: 'Beurt toch beëindigen' }).click();

    await dismissBig(page, /Verder/, /Laf!/);
    await dismissBig(page, /Verder/, /Chris drinkt!/);
    assert((await page.locator('#round-title').textContent()) === 'Einde ronde 1', 'Expected Einde ronde 1');

    await page.getByRole('button', { name: 'Start ronde 2' }).click();

    await throwOff(page);
    await rerollBothAndThrow(page);
    await page.locator('button.pass-btn').click();

    const r2P2Btn = page.locator('.pass-screen button.primary');
    await r2P2Btn.waitFor({ state: 'visible', timeout: 8000 });
    assert((await r2P2Btn.textContent())?.includes('Anna'), 'Expected Anna second in Round 2');
    await r2P2Btn.click();

    await throwOff(page);
    await rerollBothAndThrow(page);
    await page.locator('button.pass-btn').click();

    const r2P3Btn = page.locator('.pass-screen button.primary');
    await r2P3Btn.waitFor({ state: 'visible', timeout: 8000 });
    assert((await r2P3Btn.textContent())?.includes('Bram'), 'Expected Bram last in Round 2');
    await r2P3Btn.click();

    await throwOff(page);
    await rerollBothAndThrow(page);
    await rerollBothAndThrow(page);

    await page.locator('.big-moment.witchDouble').waitFor({ state: 'visible', timeout: 5000 });
    await dismissBig(page, /Proost!/, /Dubbel: Anna drinkt!/);
    await page.locator('.big-moment.lowest').waitFor({ state: 'visible', timeout: 5000 });
    await dismissBig(page, /Verder/, /Bram drinkt!/);
    assert((await page.locator('#round-title').textContent()) === 'Einde ronde 2', 'Expected Einde ronde 2');

    assertNoPageErrors(page);
    console.log('[rigged-popups] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runRiggedPopups).catch((err) => {
  console.error(err);
  process.exit(1);
});
