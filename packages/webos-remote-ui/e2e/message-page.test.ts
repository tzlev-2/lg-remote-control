import { expect, test, type Page } from '@playwright/test';

const tvPath = '/tv/example-living-room';
const remotePath = `${tvPath}/remote`;
const browser = { id: 'com.webos.app.browser', title: 'Web Browser' };
const foregroundRequest = 'com.webos.applicationManager/getForegroundAppInfo';
const screenTextLimit = 500;

const mock = (page: Page, data: object) => page.request.post('/mock', { data });
const log = async (page: Page): Promise<string[]> => (await (await page.request.get('/mock')).json()).log;
const commands = async (page: Page, name: string) => (await log(page)).filter((line) => line.startsWith(`system.launcher/${name} `));
const message = (page: Page) => page.getByRole('dialog', { name: 'הודעה' });
const field = (page: Page) => message(page).getByLabel('הודעה שתופיע על המסך');
const short = (page: Page) => message(page).getByRole('button', { name: 'הודעה קצרה' });
const full = (page: Page) => message(page).getByRole('button', { name: 'מסך מלא' });
const recent = (page: Page) => message(page).getByRole('region', { name: 'נשלחו לאחרונה' });
const pageSheet = (page: Page) => page.getByRole('dialog', { name: 'פתיחת דף במסך' });
const banner = (page: Page) => page.getByRole('status').filter({ hasText: /^נשלח:/ }).locator('..');
const remove = (page: Page) => banner(page).getByRole('button', { name: 'סגירת דפדפן' });
const openMessage = (page: Page) => page.getByRole('button', { name: 'הודעה', exact: true }).click();
const openPage = (page: Page) => page.getByRole('button', { name: 'פתיחת דף במסך', exact: true }).click();
const connected = (page: Page) => expect(page.locator('header').getByText('מחובר', { exact: true })).toBeVisible();

async function selectBedroom(page: Page) {
  await page.locator('header button[aria-haspopup="dialog"]').click();
  await page.getByRole('dialog', { name: 'המסכים' }).getByRole('button', { name: 'מסך חדר שינה' }).click();
  await expect(page).toHaveURL('/tv/example-bedroom/remote');
  await connected(page);
}

async function launchSavedPage(page: Page) {
  await openPage(page);
  await pageSheet(page).getByRole('button', { name: 'Example', exact: true }).click();
  await expect(pageSheet(page)).toHaveCount(0);
  await expect(banner(page)).toContainText('נשלח: דף Example');
}

test.beforeEach(async ({ page }) => {
  await mock(page, { reset: true, on: true, prompt: false, reject: false, log: [], apps: [browser] });
});

test('הודעה: מונה לפי מגבלת השרת והיסטוריה לעריכה אחרי רענון', async ({ page }) => {
  await page.goto(remotePath);
  await openMessage(page);
  await expect(field(page)).toHaveJSProperty('tagName', 'TEXTAREA');
  await expect(short(page)).toBeDisabled();
  await expect(full(page)).toBeDisabled();
  await field(page).fill(' \n ');
  await expect(short(page)).toBeDisabled();
  await field(page).fill('🖥\nא');
  await expect(message(page).getByText(`4/${screenTextLimit}`)).toBeVisible();
  await field(page).fill('א'.repeat(screenTextLimit + 1));
  await expect(field(page)).toHaveValue('א'.repeat(screenTextLimit));
  await expect(message(page).getByText(`${screenTextLimit}/${screenTextLimit}`)).toBeVisible();
  await expect(short(page)).toBeEnabled();
  await expect(full(page)).toBeEnabled();

  await field(page).fill('הודעה שנכשלה');
  await mock(page, { toastFailed: true });
  await short(page).click();
  await expect(message(page).getByRole('alert')).toBeVisible();
  await expect(recent(page)).toHaveCount(0);
  await mock(page, { toastFailed: false });
  for (let index = 1; index <= 6; index++) {
    await field(page).fill(`בדיקה ${index}\nשורה נוספת`);
    await short(page).click();
    await expect(message(page)).toHaveCount(0);
    await openMessage(page);
  }
  await expect(recent(page).getByRole('button')).toHaveCount(5);
  await expect(recent(page).getByRole('button').first()).toHaveText('בדיקה 6 שורה נוספת');
  await expect(recent(page).getByText(/בדיקה 1/)).toHaveCount(0);
  await page.reload();
  await expect(recent(page).getByRole('button')).toHaveCount(5);
  const before = await log(page);
  await recent(page).getByRole('button', { name: /בדיקה 4/ }).click();
  await expect(field(page)).toHaveValue('בדיקה 4\nשורה נוספת');
  expect(await log(page)).toEqual(before);
  await field(page).fill('גרסה ערוכה');
  await full(page).click();
  await expect(banner(page)).toContainText('הודעה במסך מלא');
  await openMessage(page);
  await expect(recent(page).getByRole('button').first()).toHaveText('גרסה ערוכה');
});

test('פס על המסך: השקה איטית, מעבר לשוניות וחיווי חזית לא חד-משמעי', async ({ page }) => {
  await mock(page, { browserForegroundDelay: 3400 });
  await page.goto(remotePath);
  await launchSavedPage(page);
  await expect.poll(() => log(page)).toContain(foregroundRequest);
  await expect(banner(page)).toBeVisible();
  await expect.poll(() => log(page)).toContain('browser foreground settled');
  await expect(banner(page)).toContainText('נשלח: דף Example');
  await expect(remove(page)).toBeVisible();
  await mock(page, { log: [] });
  await expect.poll(() => log(page)).toContain(foregroundRequest);

  await page.getByRole('button', { name: 'אפליקציות', exact: true }).click();
  await expect(page).toHaveURL(`${tvPath}/apps`);
  await expect(banner(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Video', exact: true })).toHaveCount(1);

  await mock(page, { log: [], foregroundAppId: '' });
  await expect.poll(() => log(page)).toContain(foregroundRequest);
  await expect(banner(page)).toBeVisible();
  await page.getByRole('button', { name: 'תור', exact: true }).click();
  await expect(banner(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'שלט', exact: true }).click();
  await expect(banner(page)).toBeVisible();
  await mock(page, { foregroundAppId: 'example.radio' });
  await expect(banner(page)).toHaveCount(0);
  expect(await commands(page, 'close')).toEqual([]);
});

test('דפדפן בחזית ניתן לסגירה באפליקציות אחרי רענון וחיבור מחדש', async ({ page }) => {
  await page.goto(remotePath);
  await launchSavedPage(page);
  await page.getByRole('button', { name: 'אפליקציות', exact: true }).click();
  await expect(page).toHaveURL(`${tvPath}/apps`);
  await expect(page.getByRole('button', { name: 'סגירת דפדפן' })).toHaveCount(1);

  await page.reload();
  const close = page.getByRole('button', { name: 'סגירת דפדפן' });
  await expect(banner(page)).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'הדפדפן פתוח' })).toBeVisible();
  await expect(close).toBeEnabled();

  const newSocket = page.waitForEvent('websocket', (socket) => socket.url().includes('/ws?'));
  await mock(page, { drop: true });
  await newSocket;
  await connected(page);
  await close.click();
  await expect(close).toHaveCount(0);
  expect(await commands(page, 'launch')).toHaveLength(1);
  expect(await commands(page, 'close')).toEqual(['system.launcher/close {"id":"com.webos.app.browser"}']);
});

test('פס על המסך נעלם אם אפליקציה אחרת נשארת בחזית אחרי חלון ההשקה', async ({ page }) => {
  await mock(page, { browserForegroundDelay: 20000, foregroundAppId: 'example.radio' });
  await page.goto(remotePath);
  await launchSavedPage(page);
  await expect.poll(() => log(page)).toContain(foregroundRequest);
  await expect(banner(page)).toHaveCount(0, { timeout: 10000 });
  expect(await commands(page, 'close')).toEqual([]);
});

test('פס על המסך: כשל בהשקה או בהסרה וניסיון חוזר', async ({ page }) => {
  await mock(page, { launchDelay: 350, launchFailed: true });
  await page.goto(remotePath);
  await openPage(page);
  const address = pageSheet(page).getByLabel('כתובת הדף');
  await address.fill('https://user:pass@example.com/private?token=testing#fragment');
  const submit = pageSheet(page).getByRole('button', { name: 'פתיחה במסך' });
  await submit.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(submit).toBeDisabled();
  await expect(pageSheet(page).getByRole('alert')).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  expect(await commands(page, 'launch')).toHaveLength(1);
  await mock(page, { launchFailed: false, closeFailed: true, closeDelay: 350 });
  await submit.click();
  await expect(banner(page)).toContainText('נשלח: דף example.com');
  await expect(banner(page)).not.toContainText(/user|pass|private|token|fragment/);
  await remove(page).click();
  await expect(remove(page)).toBeDisabled();
  await expect(page.getByText('הפעולה לא הגיעה למסך. נסו שוב.', { exact: true })).toBeVisible();
  await expect(remove(page)).toBeEnabled();
  await mock(page, { closeFailed: false });
  await remove(page).click();
  await expect(banner(page)).toHaveCount(0);
  expect(await commands(page, 'close')).toHaveLength(2);
});

test('פס על המסך: תשובת השקה מחיבור ישן לא משחזרת הודעה או היסטוריה', async ({ page }) => {
  await mock(page, { launchDelay: 1700 });
  await page.goto(remotePath);
  await openMessage(page);
  await field(page).fill('הודעה מהחיבור הקודם');
  await full(page).click();
  await expect.poll(() => commands(page, 'launch')).toHaveLength(1);
  await expect(short(page)).toBeDisabled();
  await expect(full(page)).toBeDisabled();
  await page.goBack();
  await expect(message(page)).toHaveCount(0);
  await selectBedroom(page);
  await expect.poll(() => log(page)).toContain('launch settled');
  await expect(banner(page)).toHaveCount(0);
  await openMessage(page);
  await expect(recent(page)).toHaveCount(0);
});

test('הודעה שאושרה אחרי חזרה בדפדפן נשמרת ומוצגת בלי לסגור חלונית חדשה', async ({ page }) => {
  await mock(page, { launchDelay: 1400 });
  await page.goto(remotePath);
  await openMessage(page);
  await field(page).fill('כבר נשלחה');
  await full(page).click();
  await expect.poll(() => commands(page, 'launch')).toHaveLength(1);
  await page.goBack();
  await expect(page).toHaveURL(remotePath);
  await openPage(page);
  await expect.poll(() => log(page)).toContain('launch settled');
  await expect(pageSheet(page).getByRole('button', { name: 'Example', exact: true })).toBeEnabled();
  await expect(banner(page)).toContainText('הודעה במסך מלא');
  await page.goBack();
  await expect(page).toHaveURL(remotePath);
  await openMessage(page);
  await expect(recent(page).getByRole('button', { name: 'כבר נשלחה' })).toBeVisible();
});

test('פס על המסך: תשובת הסרה מחיבור ישן לא מוחקת את הדף בחיבור החדש', async ({ page }) => {
  await mock(page, { closeDelay: 2300 });
  await page.goto(remotePath);
  await launchSavedPage(page);
  await remove(page).click();
  await expect.poll(() => commands(page, 'close')).toHaveLength(1);
  await selectBedroom(page);
  await expect(banner(page)).toHaveCount(0);
  await launchSavedPage(page);
  await expect.poll(() => log(page)).toContain('close settled');
  await expect(banner(page)).toContainText('Example');
});

test('פס על המסך: דגימת חזית שהתחילה לפני השקה חדשה לא מוחקת את הפס החדש', async ({ page }) => {
  await page.goto(remotePath);
  await launchSavedPage(page);
  await expect.poll(() => log(page)).toContain(foregroundRequest);
  await mock(page, { log: [], foregroundAppId: 'example.radio', foregroundDelay: 1050 });
  await expect.poll(() => log(page)).toContain(foregroundRequest);
  await mock(page, { foregroundDelay: 0 });
  await launchSavedPage(page);
  await expect.poll(() => log(page)).toContain('foreground settled');
  await expect(banner(page)).toContainText('Example');
});

test('שורת הכלים גלויה עם פס על המסך ונגן מקופל ב־360×640', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mock(page, { stage: 'done', player: { entries: [0], current: 0, phase: 'playing' } });
  await page.goto(`${remotePath}/message`);
  await field(page).fill('הודעה לדוגמה במסך מלא');
  await full(page).click();
  await expect(page).toHaveURL(remotePath);
  await expect(banner(page)).toContainText('הודעה במסך מלא');
  await expect(page.getByRole('button', { name: 'הרחבת הנגן' })).toBeVisible();
  expect(await banner(page).getByRole('status').evaluate((label) => label.scrollWidth)).toBeLessThanOrEqual(
    await banner(page).getByRole('status').evaluate((label) => label.clientWidth)
  );

  const position = () => page.evaluate(() => {
    const tools = document.querySelector('.tools')!.getBoundingClientRect();
    const footer = document.querySelector('.footer')!.getBoundingClientRect();
    return { top: tools.top, bottom: tools.bottom, footerTop: footer.top, scroll: window.scrollY };
  });
  const measured = await position();
  console.log(`Tools with banner and player at 360×640: ${measured.top}–${measured.bottom}; footer starts at ${measured.footerTop}`);
  await expect.poll(async () => {
    const { bottom, footerTop } = await position();
    return bottom - footerTop;
  }).toBeLessThanOrEqual(0);
  expect((await position()).scroll).toBe(0);
  expect((await remove(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/banner-and-player-360x640.png` });
});

for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  test(`הודעה, דף ופס על המסך ב־${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    const shot = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${size.width}x${size.height}.png` });
    };

    await page.goto(remotePath);
    await openMessage(page);
    for (const text of ['ארוחת ערב מוכנה', 'עוד עשר דקות כיבוי', 'הסרט מתחיל בעוד חמש דקות']) {
      await field(page).fill(text);
      await short(page).click();
      await expect(message(page)).toHaveCount(0);
      await openMessage(page);
    }
    await field(page).fill('שלום לכולם!\nהסרט יתחיל בעוד חמש דקות.');
    await expect(full(page)).toBeInViewport();
    await shot('message-sheet');
    await full(page).click();
    await expect(banner(page)).toBeInViewport();
    await shot('fullscreen-banner-remote');
    await openPage(page);
    await expect(pageSheet(page).getByRole('button', { name: 'Example', exact: true })).toBeVisible();
    await shot('page-sheet');
    await pageSheet(page).getByRole('button', { name: 'Example', exact: true }).click();
    await expect(banner(page)).toContainText('Example');
    await page.getByRole('button', { name: 'אפליקציות', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Video', exact: true })).toBeVisible();
    await expect(banner(page)).toBeInViewport();
    await shot('page-banner-apps');
    await page.reload();
    await expect(page.getByRole('status').filter({ hasText: 'הדפדפן פתוח' })).toBeVisible();
    await shot('browser-banner-apps');
  });
}
