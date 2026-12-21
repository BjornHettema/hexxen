import {
  assert,
  assertNoPageErrors,
  createMobileContext,
  launchBrowser,
  newMobilePage,
  setQualityOff,
  withServer,
} from './helpers.mjs';

const SYNTH_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP8z8DAwMDAxAAmwAIACrIB/U4V1rEAAAAASUVORK5CYII=';

async function runM67Coasters(baseUrl) {
  const browser = await launchBrowser();
  try {
    const hostCtx = await createMobileContext(browser);
    const joinCtx = await createMobileContext(browser);
    const hostPage = await newMobilePage(hostCtx);
    const joinPage = await newMobilePage(joinCtx);

    await hostPage.goto(baseUrl);
    await setQualityOff(hostPage);
    await hostPage.getByRole('button', { name: 'Spelen' }).click();
    await hostPage.getByRole('button', { name: 'Meerdere telefoons' }).click();
    await hostPage.getByRole('button', { name: /Speler aanmaken/ }).click();
    await hostPage.getByLabel('Naam').fill('Anna');

    const fileInput = hostPage.locator('input[type="file"][accept="image/*"]');
    await fileInput.setInputFiles({
      name: 'coaster.png',
      mimeType: 'image/png',
      buffer: Buffer.from(SYNTH_PNG_BASE64, 'base64'),
    });

    const cropSheet = hostPage.getByRole('dialog', { name: 'Foto-onderzetter bijsnijden' });
    await cropSheet.waitFor({ state: 'visible', timeout: 5000 });
    await cropSheet.getByRole('button', { name: 'Vierkant' }).click();
    await cropSheet.getByRole('button', { name: 'Opslaan' }).click();
    await cropSheet.waitFor({ state: 'detached', timeout: 5000 });

    const profileSheet = hostPage.getByRole('dialog', { name: 'Nieuwe speler' });
    await profileSheet.getByRole('button', { name: 'Eigen foto' }).waitFor({ state: 'visible', timeout: 5000 });
    await profileSheet.getByRole('button', { name: 'Opslaan' }).click();
    await profileSheet.waitFor({ state: 'detached', timeout: 5000 });

    await hostPage.getByRole('button', { name: 'Nieuw spel hosten' }).click();
    const code = (await hostPage.locator('.room-code').textContent())?.trim() ?? '';
    assert(/^[A-Z]{4}$/.test(code), `Expected 4-letter room code, got ${code}`);

    await hostPage.getByRole('group', { name: 'Tafelprint' }).getByRole('button', { name: 'Pilsner' }).click();
    await hostPage.waitForTimeout(250);

    await joinPage.goto(baseUrl);
    await setQualityOff(joinPage);
    await joinPage.locator('#home-code').fill(code);
    await joinPage.getByRole('button', { name: 'Meedoen' }).click();
    await joinPage.getByRole('button', { name: /Speler aanmaken/ }).click();
    await joinPage.getByLabel('Naam').fill('Bram');
    await joinPage.getByRole('button', { name: 'Blauw', exact: true }).click();
    await joinPage.getByRole('group', { name: 'Onderzetter' }).getByRole('button', { name: 'Gouden 21' }).click();
    await joinPage.getByRole('button', { name: 'Opslaan' }).click();
    await joinPage.locator('.sheet-drawer').waitFor({ state: 'detached', timeout: 5000 });
    await joinPage.getByRole('button', { name: 'Meedoen' }).click();

    await hostPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });
    await joinPage.locator('strong', { hasText: 'Spelers (2)' }).waitFor({ state: 'visible', timeout: 10000 });

    assertNoPageErrors(hostPage);
    assertNoPageErrors(joinPage);

    await hostCtx.close();
    await joinCtx.close();
    console.log('[m67-coasters] PASS');
  } finally {
    await browser.close();
  }
}

withServer(runM67Coasters).catch((err) => {
  console.error(err);
  process.exit(1);
});
