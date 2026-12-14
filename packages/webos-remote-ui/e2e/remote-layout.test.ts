import { expect, test, type Page } from '@playwright/test';

const path = '/tv/example-living-room/remote';

async function measureTools(page: Page) {
  const toolbar = page.locator('.tools');
  const footer = page.locator('.footer');
  await expect(toolbar).toBeVisible();
  await expect(footer).toBeVisible();
  const boundary = async () => {
    const tools = await toolbar.boundingBox();
    const dock = await footer.boundingBox();
    if (!tools || !dock) throw new Error('Remote tools or bottom navigation are missing.');
    return { top: tools.y, bottom: tools.y + tools.height, footerTop: dock.y };
  };
  await expect.poll(async () => {
    const { bottom, footerTop } = await boundary();
    return bottom - footerTop;
  }).toBeLessThanOrEqual(0);
  const position = await boundary();
  const viewport = page.viewportSize()!;
  expect(position.top).toBeGreaterThanOrEqual(0);
  expect(position.bottom).toBeLessThanOrEqual(viewport.height);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  console.log(`Tools at ${viewport.width}×${viewport.height}: ${position.top}–${position.bottom}; footer starts at ${position.footerTop}`);
}

async function shot(page: Page, name: string) {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, animations: 'disabled' });
}
test.beforeEach(async ({ page }) => {
  await page.request.post('/mock', { data: { on: true, stage: 'idle', player: null, log: [], reset: true } });
});

for (const viewport of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  test(`remote tools fit above footer at ${viewport.width}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto(path);
    await expect(page.getByRole('button', { name: 'צפייה במסך' })).toBeVisible();
    await measureTools(page);
    await shot(page, `${viewport.width}x${viewport.height}-remote`);
    await page.getByRole('button', { name: 'צפייה במסך' }).click();
    await expect(page.getByRole('img', { name: 'מה שמוצג עכשיו על המסך' })).toBeVisible();
    await shot(page, `${viewport.width}x${viewport.height}-screen`);
  });
}

test('screen opens read-only, supports navigation and a compact mobile pad', async ({ page }) => {
  await page.goto(`${path}/screen`);
  await expect(page.getByRole('img', { name: 'מה שמוצג עכשיו על המסך' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'אישור' })).toHaveCount(1);
  const lines = (await (await page.request.get('/mock')).json()).log as string[];
  const connectionAndCapture = new Set([
    'com.webos.service.networkinput/getPointerInputSocket',
    'tv/executeOneShot'
  ]);
  expect(lines.filter((line) => !line.startsWith('register ') && !connectionAndCapture.has(line))).toEqual([]);
  await expect(page.getByRole('button', { name: 'צפייה', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'שליטה בסמן' }).click();
  await expect(page.getByRole('button', { name: 'שליטה בסמן' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByRole('img', { name: 'מה שמוצג עכשיו על המסך' })).toBeVisible();
  await page.getByRole('button', { name: 'חזרה לשלט' }).click();
  await expect(page).toHaveURL(path);
  await page.getByRole('button', { name: 'צפייה במסך' }).click();
  await expect(page).toHaveURL(`${path}/screen`);
  await page.goBack();
  await expect(page).toHaveURL(path);
  await page.goForward();
  await expect(page.getByRole('img', { name: 'מה שמוצג עכשיו על המסך' })).toBeVisible();
  await expect(page).toHaveURL(`${path}/screen`);
});

test('power button asks for confirmation', async ({ page }) => {
  await page.goto(path);
  const power = page.getByRole('button', { name: 'כיבוי המסך' });
  await power.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'ביטול' }).click();
  await expect(power).toBeFocused();
  const lines = (await (await page.request.get('/mock')).json()).log as string[];
  expect(lines).not.toContain('system/turnOff');
});

test('power confirmation closes when the connection is replaced', async ({ page }) => {
  await page.goto(path);
  const power = page.getByRole('button', { name: 'כיבוי המסך' });
  await power.click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toBeVisible();
  await page.request.post('/mock', { data: { drop: true } });
  await expect(confirm).toHaveCount(0);
  await expect(power).toBeVisible();
  const lines = (await (await page.request.get('/mock')).json()).log as string[];
  expect(lines).not.toContain('system/turnOff');
});

test('collapsed player leaves tools above the footer at both mobile sizes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(path);
  await page.getByRole('button', { name: 'שירים', exact: true }).click();
  await page.getByRole('button', { name: 'סרטונים', exact: true }).click();
  await page.getByRole('button', { name: 'שירי שבת' }).click();
  await page.getByRole('button', { name: 'ניגון הכול' }).click();
  await page.getByRole('button', { name: 'שלט', exact: true }).click();
  await expect(page.getByRole('button', { name: 'הרחבת הנגן' })).toBeVisible();
  await measureTools(page);
  await shot(page, '360x640-remote-playing');
  await page.setViewportSize({ width: 390, height: 844 });
  await measureTools(page);
  await shot(page, '390x844-remote-playing');
});

test('desktop shows the preview and pad side by side', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${path}/screen`);
  await expect(page.getByRole('img', { name: 'מה שמוצג עכשיו על המסך' })).toBeVisible();
  const screen = await page.locator('.screen').boundingBox();
  const controls = await page.locator('.controls').boundingBox();
  expect(controls!.x + controls!.width).toBeLessThanOrEqual(screen!.x + 1);
  await shot(page, '1280x800-screen');
  await page.getByRole('button', { name: 'מקלדת', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'מקלדת' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'מה שמוצג עכשיו על המסך' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(`${path}/screen`);
});
