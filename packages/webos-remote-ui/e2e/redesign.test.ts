import { expect, test, type Page } from '@playwright/test';

const tv = '/tv/example-living-room';
const songs = tv + '/music/nas/f';
const mock = (page: Page, data: object) => page.request.post('/mock', { data });
const log = async (page: Page) => (await (await page.request.get('/mock')).json()).log as string[];
const player = { entries: [0, 1, 2, 3], current: 0, phase: 'playing' };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const snap = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '.png', animations: 'disabled' });
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mock(page, { reset: true, on: true, log: [], stage: 'idle', player: null, found: false, paired: false, prompt: false });
});

test('first connection shows network results, retry, and manual IP on the home screen', async ({ page }) => {
  let found = true;
  await page.route('**/api/tvs', (route) => route.fulfill({ json: {
    tvs: [], music: true, found: found ? [{ name: 'LG Living Room', id: 'uuid:lg', ip: '192.0.2.44' }] : []
  } }));
  await page.goto('/');
  const device = page.getByRole('button', { name: /LG Living Room/ });
  await expect(device).toBeVisible();
  await snap(page, 'connect');
  found = false;
  await button(page, 'חיפוש חוזר').click();
  await expect(device).toHaveCount(0);
  await page.getByText('הזנת כתובת ידנית').click();
  await page.getByLabel('כתובת IP').fill('10.0.0.999');
  await button(page, 'הוספה וחיבור').click();
  await expect(page.getByRole('alert')).toContainText('לא תקינה');
  found = true;
  await button(page, 'חיפוש חוזר').click();
  await device.click();
  await expect(page.getByText('מחובר', { exact: true })).toBeVisible();
});

test('filter scopes playback and append, protects replacement, supports undo and clear', async ({ page }) => {
  await page.goto(songs);
  const search = page.getByRole('searchbox');
  await search.fill('שיר חסר');
  await expect(page.getByText(/לא נמצאו תוצאות/)).toBeVisible();
  await expect(page.locator('.actions')).toHaveCount(0);
  await search.fill('ש');
  const results = button(page, 'ניגון 3 תוצאות');
  await results.click();
  await expect(button(page, 'תור (3)')).toBeVisible();
  await expect(page.getByRole('complementary')).toContainText('שלום עליכם');
  await search.fill('דודי');
  await button(page, 'ניגון התוצאה').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('להחליף את תור הניגון');
  await expect(dialog).toContainText('מסך משפחתי');
  await button(page, 'הוספה לסוף התור').click();
  await expect(button(page, 'תור (4)')).toBeVisible();
  await expect(page.getByText(/מקום 4/)).toBeVisible();
  await snap(page, 'added');
  await button(page, 'ביטול').click();
  await button(page, 'תור (3)').click();
  const titles = page.locator('ol bdi');
  await expect(titles).toHaveText(['שלום עליכם', 'מנוחה ושמחה', 'יום זה לישראל']);
  await button(page, 'הסרה: מנוחה ושמחה').click();
  await expect(titles).toHaveCount(2);
  await button(page, 'ביטול').click();
  await expect(titles).toHaveText(['שלום עליכם', 'מנוחה ושמחה', 'יום זה לישראל']);
  await button(page, 'ניקוי התור').click();
  await expect(dialog).toContainText('3 שירים');
  await snap(page, 'clear');
  await page.keyboard.press('Escape');
  await expect(titles).toHaveCount(3);
  await button(page, 'ניקוי התור').click();
  await button(page, 'עצירה וניקוי').click();
  await expect(page.getByText('התור ריק', { exact: true })).toBeVisible();
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await button(page, 'בחירת שירים').click();
  await expect(page).toHaveURL(tv + '/music');
});

test('append number 13 while off never wakes the TV, resume asks first', async ({ page }) => {
  await mock(page, { on: false, player: { entries: Array.from({ length: 12 }, (_, key) => key), current: 1, phase: 'idle' } });
  await page.goto(songs);
  await expect(button(page, 'תור (12)')).toBeVisible();
  await button(page, 'הוספה לתור: שלום עליכם').click();
  await expect(page.getByText(/מקום 13/)).toBeVisible();
  await expect(button(page, 'תור (13)')).toBeVisible();
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await snap(page, 'queue-13');
  await button(page, 'תור (13)').click();
  await button(page, 'ניגון התור').click();
  await expect(page.getByRole('dialog')).toContainText('להדליק את המסך');
  expect(await log(page)).toEqual(['example-living-room enqueue s1']);
});

test('the library opens the active track, resumes paused music and jumps within the queue', async ({ page }) => {
  await mock(page, { player });
  await page.goto(songs);
  const first = page.getByRole('button', { name: /^לכה דודי/ });
  await expect(first).toHaveAttribute('aria-current', 'true');
  await first.click();
  await button(page, 'כיווץ הנגן').click();
  await button(page, 'השהיה').click();
  await expect(first).toContainText('מושהה');
  await first.click();
  await expect(first).toContainText('מתנגן');
  const second = page.getByRole('button', { name: /^שלום עליכם/ });
  await second.click();
  await expect(second).toHaveAttribute('aria-current', 'true');
  await expect(button(page, 'תור (4)')).toBeVisible();
  await snap(page, 'library-playing');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await log(page)).filter((line) => line.startsWith('example-living-room '))).toEqual([
    'example-living-room pause', 'example-living-room resume', 'example-living-room jump 1'
  ]);
});

test('a change from another controller cancels a pending clear', async ({ page }) => {
  await mock(page, { player });
  await page.goto(tv + '/queue');
  await button(page, 'ניקוי התור').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await mock(page, { player: { ...player, entries: [0, 2, 1, 3] } });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText(/התור השתנה/)).toBeVisible();
  expect(await log(page)).not.toContain('example-living-room clear');
});

test('missing MAC gives manual instructions and no wake action', async ({ page }) => {
  await page.route('**/api/tvs', (route) => route.fulfill({ json: {
    music: true, tvs: [{ id: 'example-living-room', name: 'LG', ip: '192.0.2.42', power: { state: 'off', paired: true, since: '2026-01-01' } }]
  } }));
  await page.goto(tv + '/remote');
  await expect(page.getByText(/בשלט הפיזי/)).toBeVisible();
  await expect(button(page, 'הדלקת המסך')).toHaveCount(0);
  await page.goto(songs);
  await page.getByRole('button', { name: /^לכה דודי/ }).click();
  await expect(page.getByRole('dialog')).toContainText('בשלט הפיזי');
  await expect(button(page, 'הדלקה וניגון')).toHaveCount(0);
  await button(page, 'הוספה לסוף התור').click();
  await expect(button(page, 'תור (1)')).toBeVisible();
  expect(await log(page)).toEqual(['example-living-room enqueue s0']);
});

test('music transport is distinct from TV video, and the pad stays put', async ({ page }) => {
  await page.goto(tv + '/remote');
  const pad = page.locator('.dpad');
  await expect(pad).toBeVisible();
  const y = (await pad.boundingBox())!.y;
  await mock(page, { player });
  const video = button(page, 'פקדי וידאו בטלוויזיה');
  await expect(video).toBeVisible();
  expect(Math.abs((await pad.boundingBox())!.y - y)).toBeLessThan(2);
  await expect(button(page, 'השהיה')).toHaveCount(1);
  await video.click();
  await page.getByRole('dialog').getByRole('button', { name: 'השהיה' }).click();
  await expect.poll(() => log(page)).toContain('media.controls/pause');
  await page.keyboard.press('Escape');
  await button(page, 'השהיה').click();
  await expect.poll(() => log(page)).toContain('example-living-room pause');
  await button(page, 'הגדרות').click();
  await button(page, 'כהה').click();
  await page.reload();
  await expect(button(page, 'כהה')).toHaveAttribute('aria-pressed', 'true');
});

for (const [width, height] of [[360, 640], [390, 844], [640, 360], [844, 390]]) {
  test('screen controls receive hits above the player at ' + width + '×' + height, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(tv + '/remote/screen');
    await expect(page.locator('figure img')).toBeVisible();
    for (const withPlayer of [false, true]) {
      if (withPlayer) {
        await mock(page, { player });
        await expect(page.getByRole('complementary')).toBeVisible();
      }
      for (const name of ['צפייה', 'שליטה בסמן']) {
        await button(page, name).click();
        await expect.poll(() => page.locator('.mobile-pad .arrow svg, .mobile-pad .volume button, .mobile-pad .ok').evaluateAll((targets) =>
          targets.filter((target) => {
            const rect = target.getBoundingClientRect();
            const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            return top?.closest('button') === target.closest('button');
          }).length
        )).toBe(8);
        expect(await page.evaluate(() => [scrollY, document.documentElement.scrollWidth])).toEqual([0, width]);
      }
    }
    await snap(page, 'pointer-' + width);
  });
}

test('relative pointer in dark mode fits above the player, ignores jitter and right clicks', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await mock(page, { player });
  await page.goto(tv + '/remote/screen');
  await expect(page.locator('figure img')).toBeVisible();
  await expect(page.getByRole('complementary')).toBeVisible();
  await button(page, 'שליטה בסמן').click();
  await expect(page.getByText(/הסמן נראה רק בטלוויזיה/)).toBeVisible();
  const pad = await page.locator('.mobile-pad').boundingBox();
  const dock = await page.locator('.footer').boundingBox();
  expect(pad!.y + pad!.height).toBeLessThanOrEqual(dock!.y);
  await snap(page, 'touchpad-dark');
  const box = (await page.locator('figure').boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + 40, { button: 'right' });
  await page.mouse.move(box.x + 40, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 43, box.y + 41);
  await page.mouse.up();
  await expect.poll(async () => (await log(page)).filter((line) => line.startsWith('type:'))).toEqual(['type:click\n\n']);
  await button(page, 'צפייה').click();
  await expect(page.locator('figure.pointing')).toHaveCount(0);
});
