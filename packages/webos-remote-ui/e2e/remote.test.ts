import { expect, test, type Page } from '@playwright/test';

const mock = (page: Page, data: object) => page.request.post('/mock', { data });
const log = async (page: Page) => (await (await page.request.get('/mock')).json()).log as string[];
const living = (page: Page) => page.getByRole('button', { name: 'מסך משפחתי' });
const openSettings = (page: Page) => page.getByRole('button', { name: 'הגדרות' }).click();
const picker = (page: Page) => page.getByRole('navigation', { name: 'בחירת מסך' }).getByRole('button');
const displayTrigger = (page: Page) => page.locator('header button[aria-haspopup="dialog"]');
const displaySheet = (page: Page) => page.getByRole('dialog', { name: 'המסכים' });
const openDisplays = (page: Page) => displayTrigger(page).click();
const currentDisplay = (page: Page, name: string) => expect(displayTrigger(page).getByText(name, { exact: true })).toBeVisible();
const openPower = async (page: Page) => {
  await openDisplays(page);
  await displaySheet(page).getByRole('button', { name: 'כיבוי המסך', exact: true }).click();
};
const disconnect = async (page: Page) => {
  await openDisplays(page);
  await displaySheet(page).getByRole('button', { name: 'התנתקות' }).click();
};
const connected = (page: Page) => expect(displayTrigger(page).getByText('מחובר', { exact: true })).toBeVisible();

test.beforeEach(async ({ page }) => {
  await mock(page, { on: true, stage: 'idle', player: null, checkDelay: 0, dropOnPowerOff: false, reject: false, prompt: false, volume: 12, muted: false, log: [], found: false, paired: false, reset: true });
  await page.goto('./');
});

test('בחירת מסך מתחברת, ורענון חוזר לאותו מסך', async ({ page }) => {
  await expect(page.getByText('איזה מסך להפעיל?')).toBeVisible();
  expect(await log(page)).toEqual([]);
  await living(page).click();
  await connected(page);
  await page.reload();
  await connected(page);
  expect((await log(page)).filter((line) => line.startsWith('register'))).toEqual(['register k42', 'register k42']);
});

test('כל לחיצה נשלחת פעם אחת, ולחיצה ארוכה חוזרת', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await mock(page, { log: [] });
  await page.getByRole('button', { name: 'אישור' }).click();
  await page.getByRole('button', { name: 'חזרה' }).click();
  for (const [name, x, y] of [['למעלה', 0.5, 0.1], ['שמאלה', 0.1, 0.5], ['ימינה', 0.9, 0.5], ['למטה', 0.5, 0.9]] as const) {
    const box = (await page.getByRole('button', { name }).boundingBox())!;
    await page.touchscreen.tap(box.x + box.width * x, box.y + box.height * y);
  }
  await expect.poll(() => log(page)).toEqual(['ENTER', 'BACK', 'UP', 'LEFT', 'RIGHT', 'DOWN']);

  await page.getByRole('button', { name: 'הגברה' }).hover();
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.mouse.up();
  const ups = (await log(page)).filter((line) => line === 'audio/volumeUp').length;
  expect(ups).toBeGreaterThan(2);
  await expect(page.locator('output strong')).toHaveText(String(12 + ups));
  await page.waitForTimeout(500);
  expect((await log(page)).filter((line) => line === 'audio/volumeUp').length).toBe(ups);
});

test('חצי המקלדת שולטים במסך', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await mock(page, { log: [] });
  await page.locator('body').click({ position: { x: 2, y: 2 } });
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect.poll(() => log(page)).toEqual(['LEFT', 'ENTER']);
});

test('כיבוי דורש אישור, והדלקה מתחברת לבד', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await openPower(page);
  await page.getByRole('button', { name: 'ביטול', exact: true }).click();
  expect(await log(page)).not.toContain('system/turnOff');
  await openPower(page);
  await page.getByRole('dialog').getByRole('button', { name: 'כיבוי' }).click();
  await expect(page.getByText('המסך כבוי')).toBeVisible();
  await page.getByRole('button', { name: 'הדלקת המסך' }).click();
  await connected(page);
});

test('ניתוק לפני תשובת הכיבוי משאיר את השלט במצב כבוי', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await mock(page, { dropOnPowerOff: true, log: [] });
  await openPower(page);
  await page.getByRole('dialog').getByRole('button', { name: 'כיבוי' }).click();
  await expect(page.getByText('המסך כבוי')).toBeVisible();
  expect(await log(page)).toEqual(['system/turnOff']);
});

for (const [name, target] of [['מסך משפחתי', '192.0.2.255'], ['מסך חדר שינה', 'default']] as const) {
  test(`הדלקת ${name} נשלחת אל ${target}`, async ({ page }) => {
    await mock(page, { on: false });
    await page.getByRole('button', { name }).click();
    await page.getByRole('button', { name: 'הדלקת המסך' }).click();
    await connected(page);
    expect(await log(page)).toContain(`wake ${target}`);
  });
}

test('אפשר להדליק כבר בזמן החיפוש', async ({ page }) => {
  await mock(page, { on: false, checkDelay: 3000 });
  await living(page).click();
  await expect(page.getByText('בודק אם המסך דולק')).toBeVisible();
  await page.getByRole('button', { name: 'הדלקת המסך' }).click();
  await connected(page);
  // תוצאת החיפוש שבוטל מגיעה אחרי החיבור, ולא משנה אותו.
  await page.waitForTimeout(3000);
  await connected(page);
  expect((await log(page)).filter((line) => line.startsWith('register'))).toHaveLength(1);
});

test('מסך כבוי לא מציג שלט', async ({ page }) => {
  await mock(page, { on: false });
  await living(page).click();
  await expect(page.getByText('המסך כבוי')).toBeVisible();
  await expect(page.getByRole('button', { name: 'אישור' })).toHaveCount(0);
});

test('השלט מופיע רק אחרי אישור על המסך', async ({ page }) => {
  await mock(page, { prompt: true });
  await living(page).click();
  await expect(page.getByText('מחכה לאישור על המסך')).toBeVisible();
  await expect(displayTrigger(page)).toContainText('מתחבר');
  await expect(page.getByRole('button', { name: 'אישור' })).toHaveCount(0);
  await openDisplays(page);
  await displaySheet(page).getByRole('button', { name: /^מסך משפחתי/, pressed: true }).click();
  await connected(page);
  expect(await registrations(page)).toEqual(['register k42']);
});

test('מסך שדוחה את המפתח מציג הסבר', async ({ page }) => {
  await mock(page, { reject: true });
  await living(page).click();
  await expect(page.getByText('המסך דחה את החיבור.')).toBeVisible();
});

test('חיבור שנפל מתחדש לבד', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await mock(page, { log: [], drop: true });
  await expect.poll(() => log(page)).toContain('register k42');
  await connected(page);
  await page.getByRole('button', { name: 'בית' }).click();
  await expect.poll(() => log(page)).toContain('HOME');
});

test('שליטה בסמן: גרירה על התמונה מזיזה, הקשה לוחצת, וגלגלת גוללת', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await page.getByRole('button', { name: 'צפייה במסך' }).click();
  const figure = page.locator('figure');
  await expect(figure.getByRole('img')).toBeVisible();
  await mock(page, { log: [] });
  const box = (await figure.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 - 20, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  expect((await log(page)).filter((line) => line !== 'tv/executeOneShot')).toEqual([]);

  await page.getByRole('button', { name: 'שליטה בסמן' }).click();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 - 20, { steps: 4 });
  await page.mouse.up();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await log(page)).some((line) => line.startsWith('type:scroll'))).toBe(true);
  const lines = await log(page);
  const moves = lines.filter((line) => line.startsWith('type:move')).map((line) => line.match(/dx:(-?\d+)\ndy:(-?\d+)/)!.slice(1).map(Number));
  const sum = moves.reduce(([x, y], [dx, dy]) => [x + dx, y + dy], [0, 0]);
  const scale = 1280 / box.width;
  expect(Math.abs(sum[0] - 40 * scale)).toBeLessThanOrEqual(2);
  expect(Math.abs(sum[1] + 20 * scale)).toBeLessThanOrEqual(2);
  expect(lines.filter((line) => line === 'type:click\n\n')).toHaveLength(1);
  expect(lines.indexOf('type:click\n\n')).toBeGreaterThan(lines.findLastIndex((line) => line.startsWith('type:move')));
  expect(lines.find((line) => line.startsWith('type:scroll'))).toBe('type:scroll\ndx:0\ndy:20\n\n');

  // גרירה ארוכה והקשה מיד אחריה: הלחיצה נשלחת רק אחרי כל ההזזות.
  await mock(page, { log: [] });
  await page.mouse.move(box.x + 5, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 5, box.y + box.height / 2);
  await page.mouse.up();
  await page.mouse.click(box.x + box.width - 5, box.y + box.height / 2);
  await expect.poll(async () => (await log(page)).includes('type:click\n\n')).toBe(true);
  const long = await log(page);
  const sent = long.filter((line) => line.startsWith('type:move')).reduce((sum, line) => sum + Number(line.match(/dx:(-?\d+)/)![1]), 0);
  expect(Math.abs(sent - (box.width - 10) * scale)).toBeLessThanOrEqual(2);
  // צילום המסך התקופתי יכול להישלח אחרי הלחיצה; בודקים רק את הודעות הסמן.
  expect(long.filter((line) => line.startsWith('type:')).at(-1)).toBe('type:click\n\n');
});

test('ערוץ כפתורים שנפל נפתח בלחיצה הבאה, בלי להתחבר מחדש', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await mock(page, { log: [], dropButtons: true });
  await page.getByRole('button', { name: 'בית' }).click();
  await expect.poll(() => log(page)).toContain('HOME');
  await connected(page);
  expect((await log(page)).filter((line) => line.startsWith('register'))).toEqual([]);
});

test('הקלדה נשלחת פעם אחת', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await mock(page, { log: [] });
  await page.getByRole('button', { name: 'מקלדת' }).click();
  await page.getByLabel('טקסט לכתיבה על המסך').pressSequentially('שלום');
  await page.getByRole('button', { name: 'כתיבה על המסך' }).click();
  await expect.poll(() => log(page)).toEqual(['שלום']);
});

test('התנתקות משאירה את המסך דולק, ורענון לא מתחבר שוב', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await mock(page, { log: [] });
  await disconnect(page);
  await expect(page.getByText('איזה מסך להפעיל?')).toBeVisible();
  await expect(living(page)).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(living(page)).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await log(page)).toEqual([]);
  await living(page).click();
  await connected(page);
});

test('חלונית המסכים זמנית, נגישה מהמקלדת ומחזירה מיקוד', async ({ page }) => {
  await living(page).click();
  await connected(page);
  const url = page.url();
  const trigger = displayTrigger(page);
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(displaySheet(page)).toBeVisible();
  await expect(displaySheet(page).getByRole('button', { name: /^מסך משפחתי/, pressed: true })).toBeVisible();
  await expect(displaySheet(page).getByRole('button', { name: 'סגירה' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(displaySheet(page).getByRole('button', { name: 'מסך לדוגמה' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(displaySheet(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(url);
});

test('מעבר בין מסכים מתנתק מהקודם', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await openDisplays(page);
  await displaySheet(page).getByRole('button', { name: 'מסך חדר שינה' }).click();
  await expect.poll(() => log(page)).toContain('register k43');
  await connected(page);
});

test('מסך אפליקציות מציג נקודות השקה, אייקונים וסימון, ושולח השקה אחת', async ({ page }) => {
  await mock(page, { music: false, apps: [{ id: 'example.hidden', title: 'Hidden app' }] });
  await page.reload();
  const tab = page.getByRole('button', { name: 'אפליקציות', exact: true });
  await expect(tab).toHaveCount(0);
  await living(page).click();
  await tab.click();

  const apps = page.getByRole('list', { name: 'אפליקציות' });
  const video = apps.getByRole('button', { name: 'Video', exact: true });
  const radio = apps.getByRole('button', { name: 'רדיו', exact: true });
  const photos = apps.getByRole('button', { name: 'Photos', exact: true });
  await expect(apps.getByRole('button')).toHaveCount(3);
  await expect(video).toHaveAttribute('aria-current', 'true');
  await expect(video.locator('img')).toHaveAttribute('src', '/proxy?url=http%3A%2F%2F192.0.2.42%2Ficons%2Fvideo-large.png');
  await expect.poll(() => video.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(radio.getByText('רדיו', { exact: true })).toHaveAttribute('dir', 'auto');
  await expect(radio.getByText('ר', { exact: true })).toBeVisible();
  await expect(photos.locator('img')).toHaveAttribute('src', '/proxy?url=http%3A%2F%2F192.0.2.42%2Ficons%2Fphotos.png');
  expect(await log(page)).toContain('com.webos.applicationManager/listLaunchPoints');
  expect(await log(page)).not.toContain('com.webos.applicationManager/listApps');

  await radio.click();
  const launches = async () => (await log(page)).filter((line) => line.startsWith('system.launcher/launch'));
  await expect.poll(launches).toEqual(['system.launcher/launch {"id":"example.radio"}']);
  await expect(video).toHaveAttribute('aria-current', 'true');
  await mock(page, { foregroundAppId: 'example.radio' });
  await expect(radio).toHaveAttribute('aria-current', 'true');
  await expect(video).not.toHaveAttribute('aria-current', 'true');
  expect(await launches()).toHaveLength(1);
});

for (const [condition, fixture] of [['נכשלת', { launchPointsFailed: true }], ['מחזירה רשימה ריקה', { launchPoints: [] }]] as const) {
  test(`מסך האפליקציות טוען listApps כשקריאת נקודות ההשקה ${condition}`, async ({ page }) => {
    await mock(page, fixture);
    await living(page).click();
    await page.getByRole('button', { name: 'אפליקציות', exact: true }).click();

    const apps = page.getByRole('list', { name: 'אפליקציות' });
    const video = apps.getByRole('button', { name: 'Video', exact: true });
    await expect(apps.getByRole('button')).toHaveCount(3);
    await expect(video.locator('img')).toHaveAttribute('src', '/proxy?url=http%3A%2F%2F192.0.2.42%2Ficons%2Fvideo.png');
    await expect(apps.getByRole('button', { name: 'Photos' }).getByText('P', { exact: true })).toBeVisible();
    expect((await log(page)).filter((line) => /\/list(LaunchPoints|Apps)$/.test(line))).toEqual([
      'com.webos.applicationManager/listLaunchPoints',
      'com.webos.applicationManager/listApps'
    ]);
  });
}

test('מסך אפליקציות מאפשר לנסות שוב ומתאפס במעבר מסך ובהתנתקות', async ({ page }) => {
  await mock(page, { launchPoints: [], appsFailed: true });
  await living(page).click();
  const tab = page.getByRole('button', { name: 'אפליקציות', exact: true });
  const apps = page.getByRole('list', { name: 'אפליקציות' });
  await tab.click();
  await expect(page.getByRole('alert')).toHaveText('רשימת האפליקציות לא נטענה.');

  await mock(page, { appsFailed: false, appsDelay: 2000, log: [] });
  await page.getByRole('button', { name: 'ניסיון חוזר' }).click();
  await expect(page.getByText('טוען אפליקציות מהמסך')).toBeVisible();
  await expect.poll(() => log(page)).toContain('com.webos.applicationManager/listApps');

  await mock(page, { appsDelay: 0, apps: [{ id: 'example.games', title: 'Games' }], foregroundAppId: 'example.games' });
  await openDisplays(page);
  await displaySheet(page).getByRole('button', { name: 'מסך חדר שינה' }).click();
  await expect(apps.getByRole('button', { name: 'Games' })).toHaveAttribute('aria-current', 'true');
  await expect(apps.getByRole('button')).toHaveCount(1);

  await disconnect(page);
  await expect(tab).toHaveCount(0);
  await expect(apps).toHaveCount(0);
});

const browser = { id: 'com.webos.app.browser', title: 'Web Browser' };
const pageSheet = (page: Page) => page.getByRole('dialog', { name: 'פתיחת דף במסך' });
const openPageSheet = (page: Page) => page.getByRole('button', { name: 'פתיחת דף במסך' }).click();
const launchCommands = async (page: Page) => (await log(page)).filter((line) => line.startsWith('system.launcher/launch'));

test('פותח כתובת חופשית או דף שמור במסך וסוגר את הדפדפן', async ({ page }) => {
  await mock(page, { apps: [browser] });
  await living(page).click();
  await openPageSheet(page);
  const sheet = pageSheet(page);
  await sheet.getByLabel('כתובת הדף').fill('https://example.com/free?view=full');
  await sheet.getByRole('button', { name: 'פתיחה במסך' }).click();
  await expect(sheet).toHaveCount(0);

  await openPageSheet(page);
  await sheet.getByRole('button', { name: 'Example' }).click();
  await expect(sheet).toHaveCount(0);
  const commands = (await log(page)).filter((line) => line.includes('listApps') || line.startsWith('system.launcher/launch'));
  expect(commands).toEqual([
    'com.webos.applicationManager/listApps',
    'system.launcher/launch {"params":{"target":"https://example.com/free?view=full"},"id":"com.webos.app.browser"}',
    'com.webos.applicationManager/listApps',
    'system.launcher/launch {"params":{"target":"https://example.com/saved"},"id":"com.webos.app.browser"}'
  ]);

  await expect(page.getByText('Example', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'סגירת דפדפן', exact: true }).click();
  await expect(page.getByRole('button', { name: 'סגירת דפדפן', exact: true })).toHaveCount(0);
  expect((await log(page)).filter((line) => line.startsWith('system.launcher/close')))
    .toEqual(['system.launcher/close {"id":"com.webos.app.browser"}']);
});

test('כתובת לא תקינה או דפדפן חסר אינם שולחים השקה', async ({ page }) => {
  await mock(page, { apps: [], pagesFailed: true });
  await living(page).click();
  await openPageSheet(page);
  const sheet = pageSheet(page);
  await expect(sheet.getByText('רשימת הדפים השמורים לא נטענה.')).toBeVisible();
  const address = sheet.getByLabel('כתובת הדף');
  const submit = sheet.getByRole('button', { name: 'פתיחה במסך' });
  await address.fill('ftp://example.com');
  await submit.click();
  await expect(sheet.getByRole('alert')).toContainText('יש להזין כתובת תקינה');
  expect(await log(page)).not.toContain('com.webos.applicationManager/listApps');

  await address.fill('https://example.com');
  await submit.click();
  await expect(sheet.getByRole('alert')).toContainText('הדפדפן לא זמין');
  expect(await launchCommands(page)).toEqual([]);
});

test('ניתוק בזמן בירור רשימת האפליקציות אינו משיק דפדפן בחיבור החדש', async ({ page }) => {
  await mock(page, { apps: [browser], appsDelay: 1500 });
  await living(page).click();
  await openPageSheet(page);
  const sheet = pageSheet(page);
  await sheet.getByRole('button', { name: 'Example' }).click();
  await expect.poll(() => log(page)).toContain('com.webos.applicationManager/listApps');
  await mock(page, { drop: true });
  await expect(sheet).toHaveCount(0);
  await connected(page);
  await expect.poll(() => log(page)).toContain('listApps settled');
  await expect(sheet).toHaveCount(0);
  expect(await launchCommands(page)).toEqual([]);
});

test('סגירת חלונית הדף בזמן בירור רשימת האפליקציות מבטלת את ההשקה', async ({ page }) => {
  await mock(page, { apps: [browser], appsDelay: 1000 });
  await living(page).click();
  await openPageSheet(page);
  const sheet = pageSheet(page);
  await sheet.getByRole('button', { name: 'Example' }).click();
  await expect.poll(() => log(page)).toContain('com.webos.applicationManager/listApps');

  await sheet.getByRole('button', { name: 'סגירה', exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => log(page)).toContain('listApps settled');
  expect(await launchCommands(page)).toEqual([]);
});

const messageSheet = (page: Page) => page.getByRole('dialog', { name: 'הודעה' });
const openMessageSheet = (page: Page) => page.getByRole('button', { name: 'הודעה', exact: true }).click();
const sendFullScreen = (page: Page) => messageSheet(page).getByRole('button', { name: 'מסך מלא' }).click();

test('חלונית ההודעות שולחת הודעה קצרה או דף במסך מלא ומאפשרת להסיר אותו', async ({ page }) => {
  await mock(page, { apps: [browser] });
  const label = (await living(page).locator('bdi').innerText()).trim();
  await living(page).click();
  await openMessageSheet(page);
  const sheet = messageSheet(page);
  const input = sheet.getByLabel('הודעה שתופיע על המסך');
  await input.fill('שלום');
  await sheet.getByRole('button', { name: 'הודעה קצרה' }).click();
  await expect(sheet).toHaveCount(0);
  expect(await log(page)).toContain('שלום');
  expect(await launchCommands(page)).toEqual([]);

  await openMessageSheet(page);
  const text = 'שלום & <b>\nHello + 1';
  await input.fill(text);
  const lookup = page.waitForRequest((request) => new URL(request.url()).pathname === '/api/screen');
  await sendFullScreen(page);
  const list = await (await page.request.get('/api/tvs')).json();
  const selected = list.tvs.find((tv: { label?: string }) => tv.label === label);
  expect(new URL((await lookup).url()).searchParams.get('tv')).toBe(selected.id);
  await expect(sheet).toHaveCount(0);
  const commands = await launchCommands(page);
  expect(commands).toHaveLength(1);
  const launch = JSON.parse(commands[0]!.slice('system.launcher/launch '.length));
  expect(launch.id).toBe(browser.id);
  const url = new URL(decodeURIComponent(launch.params.target));
  expect(url.origin).toBe('http://192.0.2.10:3006');
  expect(url.pathname).toBe('/remote/screen');
  const encodedMessage = url.searchParams.get('message');
  expect(encodedMessage).toMatch(/^[A-Za-z0-9_-]+$/);
  expect(JSON.parse(Buffer.from(encodedMessage!, 'base64url').toString('utf8'))).toEqual({ text });

  await expect(page.getByText('הודעה במסך מלא', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'סגירת דפדפן', exact: true }).click();
  await expect(page.getByRole('button', { name: 'סגירת דפדפן', exact: true })).toHaveCount(0);
  expect((await log(page)).filter((line) => line.startsWith('system.launcher/close')))
    .toEqual(['system.launcher/close {"id":"com.webos.app.browser"}']);
});

test('חלונית ההודעות מציגה שגיאה מהשרת כשהכתובת למסך אינה זמינה', async ({ page }) => {
  const error = 'אין כתובת באותה רשת.';
  await mock(page, { apps: [browser], screenError: error });
  await living(page).click();
  await openMessageSheet(page);
  const sheet = messageSheet(page);
  await sheet.getByLabel('הודעה שתופיע על המסך').fill('שלום');
  await sendFullScreen(page);
  await expect(sheet.getByRole('alert')).toHaveText(error);
  expect(await launchCommands(page)).toEqual([]);
});

for (const cancel of ['סגירה', 'ניתוק'] as const) {
  test(`${cancel} בזמן קבלת כתובת דף ההודעה מונע השקה`, async ({ page }) => {
    await mock(page, { apps: [browser], screenDelay: 1100 });
    await living(page).click();
    await openMessageSheet(page);
    const sheet = messageSheet(page);
    await sheet.getByLabel('הודעה שתופיע על המסך').fill('שלום');
    await sendFullScreen(page);
    await expect.poll(async () => (await log(page)).some((line) => line.startsWith('screen base '))).toBe(true);

    if (cancel === 'סגירה') await sheet.getByRole('button', { name: cancel }).click();
    else await mock(page, { drop: true });
    await expect(sheet).toHaveCount(0);
    await connected(page);
    await expect.poll(() => log(page)).toContain('screen base settled');
    expect(await log(page)).not.toContain('com.webos.applicationManager/listApps');
    expect(await launchCommands(page)).toEqual([]);
  });
}

for (const size of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  test(`מעטפת השלט ב־${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    const shot = async (name: string) => {
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}-${size.width}x${size.height}.png` });
    };

    await expect(living(page)).toBeVisible();
    await shot('chooser');
    await living(page).click();
    await connected(page);
    const tabs = page.getByRole('navigation', { name: 'מה להציג' });
    await expect(tabs).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await shot('remote');

    await openDisplays(page);
    await expect(displaySheet(page)).toBeVisible();
    await shot('displays');
    await displaySheet(page).getByRole('button', { name: 'כיבוי המסך' }).click();
    await expect(page.getByRole('dialog', { name: 'לכבות את מסך משפחתי?' })).toBeVisible();
    await shot('power-confirm');
    await page.keyboard.press('Escape');
    await expect(displayTrigger(page)).toBeFocused();

    await tabs.getByRole('button', { name: 'אפליקציות' }).click();
    await expect(page.getByRole('button', { name: 'Video' })).toBeVisible();
    await shot('apps');
    await openSongs(page);
    await shot('music');
    await page.getByRole('button', { name: 'ניגון הכול' }).click();
    await expect(bar(page)).toContainText('לכה דודי');
    await tabs.getByRole('button', { name: /^תור/ }).click();
    await expect(page.locator('ol bdi').first()).toHaveText('לכה דודי');
    await expect(bar(page)).toBeInViewport({ ratio: 1 });
    await expect(tabs).toBeInViewport({ ratio: 1 });
    const mini = await bar(page).boundingBox();
    const nav = await tabs.boundingBox();
    expect(mini!.y + mini!.height).toBeLessThanOrEqual(nav!.y);
    await shot('queue');
    await tabs.getByRole('button', { name: 'שלט' }).click();
    await expect(bar(page)).toContainText('לכה דודי');
    await shot('playing-collapsed');
    await bar(page).getByRole('button', { name: 'הרחבת הנגן' }).click();
    await expect(bar(page).getByRole('slider')).toBeVisible();
    await shot('playing-expanded');
  });
}

const openSongs = async (page: Page) => {
  await page.getByRole('button', { name: 'שירים', exact: true }).click();
  await page.getByRole('button', { name: 'סרטונים', exact: true }).click();
  await page.getByRole('button', { name: 'שירי שבת' }).click();
  await expect(page.getByRole('button', { name: /^לכה דודי/ })).toBeVisible();
};
const bar = (page: Page) => page.getByRole('complementary', { name: 'מתנגן עכשיו' });

test('שיר במסך כבוי: נדלק, מתנגן, והחצים עובדים באותו דף', async ({ page }) => {
  await mock(page, { on: false });
  await living(page).click();
  await expect(page.getByText('המסך כבוי')).toBeVisible();
  await openSongs(page);
  await page.getByRole('button', { name: /^שלום עליכם/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'הדלקה וניגון' }).click();
  await expect(bar(page)).toContainText('מדליק את המסך');
  await expect(bar(page)).toContainText('שלום עליכם');
  expect(await log(page)).toContain('example-living-room play s1');
  await page.getByRole('button', { name: 'שלט', exact: true }).click();
  await connected(page);
  await mock(page, { log: [] });
  await page.getByRole('button', { name: 'אישור' }).click();
  await expect.poll(() => log(page)).toContain('ENTER');
  await expect(bar(page)).toContainText('שלום עליכם');
});

test('פס הניגון והתור', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await openSongs(page);
  await page.getByRole('button', { name: 'ניגון הכול' }).click();
  await expect(bar(page)).toContainText('לכה דודי');
  const expand = bar(page).getByRole('button', { name: 'הרחבת הנגן' });
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(bar(page).getByRole('slider')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'מה להציג' }).getByRole('button', { name: 'תור (4)', exact: true })).toBeVisible();
  await bar(page).getByRole('button', { name: 'השהיה' }).click();
  await bar(page).getByRole('button', { name: 'ניגון' }).click();
  await bar(page).getByRole('button', { name: 'הבא' }).click();
  await expect(bar(page)).toContainText('שלום עליכם');
  await page.getByRole('button', { name: /^תור/ }).click();
  await page.getByRole('button', { name: 'הזזה למעלה: יום זה לישראל' }).click();
  await page.getByRole('button', { name: 'הסרה: לכה דודי' }).click();
  await expect(page.locator('ol bdi')).toHaveText(['שלום עליכם', 'יום זה לישראל', 'מנוחה ושמחה']);
  await page.locator('ol').getByRole('button', { name: /^מנוחה ושמחה/ }).click();
  await expect(bar(page)).toContainText('מנוחה ושמחה');
  await expand.click();
  const collapse = bar(page).getByRole('button', { name: 'כיווץ הנגן' });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(bar(page).getByRole('slider', { name: 'מיקום בשיר' })).toBeVisible();
  await collapse.click();
  await expect(bar(page).getByRole('button', { name: 'עצירה' })).toHaveCount(0);
  await expand.click();
  await bar(page).getByRole('button', { name: 'עצירה' }).click();
  await expect(bar(page)).toHaveCount(0);
});

test('הוספה לתור וחיפוש המסך שנכשל', async ({ page }) => {
  await living(page).click();
  await openSongs(page);
  await page.getByRole('button', { name: 'הוספה לתור: לכה דודי' }).click();
  await expect(page.getByText('נוסף לתור.')).toBeVisible();
  await mock(page, { stage: 'failed' });
  await expect(page.getByText('המסך לא נדלק.')).toBeVisible();
  await bar(page).getByRole('button', { name: 'סגירה' }).click();
  await expect(bar(page)).toHaveCount(0);
});

test('כשל בטעינת שיר מאפשר לעצור את הנגן במסך בלי למחוק את התור', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await mock(page, { log: [], stage: 'failed', player: { entries: [0, 1], current: 0, phase: 'idle', failure: 'refused' } });
  await expect(bar(page).getByRole('alert')).toContainText('המסך לא הצליח לנגן');
  expect(await log(page)).not.toContain('media.controls/stop');
  await bar(page).getByRole('button', { name: 'עצירת הנגן במסך' }).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await log(page)).toEqual(['media.controls/stop']);
  await page.getByRole('button', { name: 'תור (2)', exact: true }).click();
  await expect(page.locator('ol li')).toHaveCount(2);
  await page.locator('ol button.row').nth(1).click();
  await expect(page.locator('ol li').nth(1)).toHaveClass(/current/);
});

test('נגן שאינו מסך LG: שירים בלי שלט', async ({ page }) => {
  await page.getByRole('button', { name: 'Kodi' }).click();
  const tabs = page.getByRole('navigation', { name: 'מה להציג' });
  await expect(tabs.getByRole('button')).toHaveText(['שירים', 'תור']);
  await expect(displayTrigger(page)).toContainText('נגן בלבד');
  await openDisplays(page);
  await expect(displaySheet(page).getByRole('button', { name: 'כיבוי המסך' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'סרטונים', exact: true }).click();
  await page.getByRole('button', { name: 'שירי שבת' }).click();
  await page.getByRole('button', { name: /^לכה דודי/ }).click();
  await expect(bar(page)).toContainText('לכה דודי');
  expect(await log(page)).toEqual(['uuid:kodi play s0']);
});

test('ממשק השירים נכנס לרוחב 360', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await living(page).click();
  await openSongs(page);
  await page.getByRole('button', { name: 'ניגון הכול' }).click();
  await expect(bar(page)).toContainText('לכה דודי');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  for (const tab of ['שירים', 'תור', 'שלט']) {
    await page.getByRole('button', { name: new RegExp(`^${tab}`) }).first().click();
    await page.screenshot({ path: `${process.env.SHOTS ?? 'test-results'}/${{ שירים: 'songs', תור: 'queue', שלט: 'remote' }[tab]}.png` });
  }
});

test('אפשר להתקין כאפליקציה, והיא נפתחת גם כשהשרת לא זמין', async ({ page, context }) => {
  const href = await page.locator('link[rel=manifest]').getAttribute('href');
  const manifest = await (await page.request.get(new URL(href!, page.url()).href)).json();
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) expect((await page.request.get(new URL(icon.src, page.url()).href)).ok()).toBe(true);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'שלט למסך' })).toBeVisible();
  await context.setOffline(false);
});

test('מסך שזוהה ברשת: בוחרים, מאשרים על המסך, והוא נכנס לרשימה', async ({ page }) => {
  await openSettings(page);
  await expect(page.getByText('לא נמצאו מסכים חדשים')).toBeVisible();
  await page.getByRole('button', { name: 'חזרה לשלט' }).click();
  await mock(page, { found: true, prompt: true });
  await openSettings(page);
  await page.getByRole('button', { name: 'LG Bedroom' }).click();
  await expect(page.getByText('מחכה לאישור על המסך')).toBeVisible();
  await connected(page);
  await currentDisplay(page, 'LG Bedroom');
  await mock(page, { prompt: false });
  await page.reload();
  await connected(page);
});

test('הגדרות: שינוי שם, סדר והסרה', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await openSettings(page);
  await page.getByRole('button', { name: 'עריכה: מסך חדר שינה' }).click();
  await page.getByLabel('שם המסך').fill('חדר משחקים');
  await page.getByRole('button', { name: 'שמירה' }).click();
  await page.getByRole('button', { name: 'הזזה למעלה: חדר משחקים' }).click();
  await page.goBack();
  await connected(page);
  await openDisplays(page);
  await expect(picker(page).locator('bdi')).toHaveText(['מסך לדוגמה', 'חדר משחקים', 'מסך משפחתי', 'Kodi']);
  await page.keyboard.press('Escape');

  await openSettings(page);
  await page.getByRole('button', { name: 'עריכה: מסך משפחתי' }).click();
  await page.getByRole('button', { name: 'הסרת המסך' }).click();
  await expect(page.getByRole('heading', { name: 'להסיר את מסך משפחתי?' })).toBeVisible();
  await page.getByRole('button', { name: 'ביטול' }).click();
  await page.getByRole('button', { name: 'עריכה: מסך משפחתי' }).click();
  await page.getByRole('button', { name: 'הסרת המסך' }).click();
  await page.getByRole('button', { name: 'הסרת המסך' }).click();
  await expect(page.getByRole('button', { name: 'עריכה: מסך משפחתי' })).toHaveCount(0);
  await page.getByRole('button', { name: 'חזרה לשלט' }).click();
  await expect(picker(page).locator('bdi')).toHaveText(['מסך לדוגמה', 'חדר משחקים', 'Kodi']);
  await expect(page.getByText('איזה מסך להפעיל?')).toBeVisible();
});

test('הגדרות: הוספה ידנית', async ({ page }) => {
  await openSettings(page);
  await page.getByText('הזנת כתובת ידנית').click();
  const add = page.getByRole('button', { name: 'הוספה וחיבור' });
  await page.getByLabel('כתובת IP').fill('10.0.0');
  await add.click();
  await expect(page.getByRole('alert')).toContainText('כתובת IP לא תקינה');
  await page.getByLabel('כתובת IP').fill('192.0.2.42');
  await add.click();
  await expect(page.getByRole('alert')).toHaveText('המסך כבר ברשימה.');
  await page.getByLabel('כתובת IP').fill('192.0.2.60');
  await page.getByLabel('שם (לא חובה)').fill('מרפסת');
  await add.click();
  await connected(page);
  await currentDisplay(page, 'מרפסת');
});

test('רשימת מסכים ארוכה נגללת בתוך החלונית', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  for (let i = 1; i <= 4; i++) await page.request.post('/api/tvs', { data: { ip: `198.51.100.${i}`, name: `חדר ${i}` } });
  await page.reload();
  await living(page).click();
  await connected(page);
  await openDisplays(page);
  const room = displaySheet(page).getByRole('button', { name: 'חדר 4', exact: true });
  await room.scrollIntoViewIfNeeded();
  await expect(room).toBeInViewport();
  await room.click();
  await currentDisplay(page, 'חדר 4');
  await expect(page.getByRole('button', { name: 'הגדרות' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('אפשר להגיע להוראות התקנה גם בלי הצעה מהדפדפן', async ({ page }) => {
  const button = page.getByRole('button', { name: 'התקנת האפליקציה' });
  await expect(button).toBeInViewport();
  await button.click();
  await expect(page.getByText(/בתפריט הדפדפן בחרו/)).toBeVisible();
  await button.click();
  await expect(page.getByText(/בתפריט הדפדפן בחרו/)).toHaveCount(0);
  await openSettings(page);
  await expect(button).toBeInViewport();
  await button.click();
  await expect(page.getByText(/בתפריט הדפדפן בחרו/)).toBeVisible();
});

test('הצעת התקנה שמגיעה לפני טעינת הממשק נשמרת ומוצגת פעם אחת', async ({ page }) => {
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return;
      const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
        prompt: async () => { document.title = 'install-prompt'; }
      });
      dispatchEvent(event);
    });
  });
  await page.reload();
  const button = page.getByRole('button', { name: 'התקנת האפליקציה' });
  await button.click();
  await expect(page).toHaveTitle('install-prompt');
  await button.click();
  await expect(page.getByText(/בתפריט הדפדפן בחרו/)).toBeVisible();
});

test('הגדרות: התקנת האפליקציה', async ({ page }) => {
  await openSettings(page);
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => void dispatchEvent(new Event('appinstalled')) });
    dispatchEvent(event);
  });
  await page.getByRole('button', { name: 'התקנת האפליקציה' }).click();
  await expect(page.getByText('השלט מותקן כאפליקציה.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'התקנת האפליקציה' })).toHaveCount(0);
});

const remoteUrl = '/tv/example-living-room/remote';
const registrations = async (page: Page) => (await log(page)).filter((line) => line.startsWith('register '));
// These messages establish the WebSocket and its pointer channel without interacting with the TV.
const tvCommands = async (page: Page) => (await log(page)).filter((line) =>
  !line.startsWith('register ') && line !== 'com.webos.service.networkinput/getPointerInputSocket'
);

test('כתובת השורש משחזרת את המסך האחרון וכתובת ישירה בוחרת את היעד שלה', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('webos-remote-ui:last-tv', JSON.stringify({ id: 'example-living-room' })));
  await page.goto('/tv/example-bedroom/remote');
  await connected(page);
  await currentDisplay(page, 'מסך חדר שינה');
  expect(await registrations(page)).toEqual(['register k43']);
  expect(await tvCommands(page)).toEqual([]);

  await page.goto('/');
  await expect(page).toHaveURL('/tv/example-bedroom/remote');
  await connected(page);
  await disconnect(page);
  await expect(page).toHaveURL('/');
  await page.reload();
  await expect(page.getByText('איזה מסך להפעיל?')).toBeVisible();

  await living(page).click();
  await expect(page).toHaveURL(remoteUrl);
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(page.getByText('איזה מסך להפעיל?')).toBeVisible();
});

for (const { path, button, visible } of [
  { path: 'apps', button: 'אפליקציות', visible: (page: Page) => page.getByRole('button', { name: 'Video' }) },
  { path: 'music', button: 'שירים', visible: (page: Page) => page.getByRole('button', { name: 'סרטונים', exact: true }) },
  { path: 'queue', button: 'תור', visible: (page: Page) => page.getByRole('button', { name: 'תור', pressed: true }) }
]) {
  test(`לשונית ${path} תומכת בכניסה ישירה, רענון וחזרה`, async ({ page }) => {
    const url = `/tv/example-living-room/${path}`;
    expect((await page.goto(url))?.status()).toBe(200);
    await expect(visible(page)).toBeVisible();
    await expect.poll(() => registrations(page)).toEqual(['register k42']);
    await page.reload();
    await expect(visible(page)).toBeVisible();
    await expect.poll(() => registrations(page)).toEqual(['register k42', 'register k42']);

    await page.getByRole('button', { name: 'שלט', exact: true }).click();
    await expect(page).toHaveURL(remoteUrl);
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page).toHaveURL(url);
    await page.goBack();
    await expect(page).toHaveURL(remoteUrl);
    await connected(page);
    expect(await registrations(page)).toEqual(['register k42', 'register k42']);
  });
}

for (const { path, button, visible } of [
  { path: 'screen', button: 'צפייה במסך', visible: (page: Page) => page.getByRole('img', { name: 'מה שמוצג עכשיו על המסך' }) },
  { path: 'keyboard', button: 'מקלדת', visible: (page: Page) => page.getByRole('dialog', { name: 'מקלדת' }) },
  { path: 'message', button: 'הודעה', visible: messageSheet },
  { path: 'page', button: 'פתיחת דף במסך', visible: pageSheet }
]) {
  test(`פעילות ${path} משתחזרת מהכתובת וחזרה סוגרת אותה`, async ({ page }) => {
    const url = `${remoteUrl}/${path}`;
    expect((await page.goto(url))?.status()).toBe(200);
    await expect(visible(page)).toBeVisible();
    await page.reload();
    await expect(visible(page)).toBeVisible();
    if (path === 'message' || path === 'page') {
      expect(await registrations(page)).toEqual(['register k42', 'register k42']);
      expect(await tvCommands(page)).toEqual([]);
    }

    if (path === 'screen') {
      await page.getByRole('button', { name: 'חזרה לשלט' }).click();
    } else await page.keyboard.press('Escape');
    await expect(page).toHaveURL(remoteUrl);
    await expect(visible(page)).toHaveCount(0);
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(visible(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(remoteUrl);
    await expect(visible(page)).toHaveCount(0);
    if (path === 'message' || path === 'page') {
      expect(await registrations(page)).toEqual(['register k42', 'register k42']);
      expect(await tvCommands(page)).toEqual([]);
    }
  });
}

test('הגדרות ועריכה ישירה לפי מזהה המסך', async ({ page }) => {
  expect((await page.goto('/settings'))?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'הגדרות' })).toBeVisible();
  await page.reload();
  const edit = page.getByRole('button', { name: 'עריכה: מסך משפחתי' });
  const sheet = page.getByRole('dialog', { name: 'עריכה', exact: true });
  const url = '/settings/example-living-room';
  await edit.click();
  await expect(page).toHaveURL(url);
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL('/settings');
  await expect(sheet).toHaveCount(0);

  expect((await page.goto(url))?.status()).toBe(200);
  await expect(sheet.getByLabel('שם המסך')).toHaveValue('מסך משפחתי');
  await page.reload();
  await expect(sheet.getByLabel('שם המסך')).toHaveValue('מסך משפחתי');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/settings');
  expect(await log(page)).toEqual([]);
});

test('מזהים מקודדים משמשים בשלט ובהגדרות', async ({ page }) => {
  const name = 'חדר / 50%';
  expect((await page.request.post('/api/tvs', { data: { name, ip: '192.0.2.52' } })).ok()).toBe(true);
  await page.goto(`/tv/${encodeURIComponent(name)}/remote`);
  await connected(page);
  await currentDisplay(page, name);
  await page.goto(`/settings/${encodeURIComponent(name)}`);
  await expect(page.getByLabel('שם המסך')).toHaveValue(name);
});

test('מזהה שמור שהוא נקודה נשאר חלק מהכתובת', async ({ page }) => {
  expect((await page.request.post('/api/tvs', { data: { name: '.', ip: '192.0.2.52' } })).ok()).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: '.', exact: true }).click();
  await expect(page).toHaveURL('/tv/%20./remote');
  await connected(page);
  await page.reload();
  await connected(page);
  await currentDisplay(page, '.');
  await openSettings(page);
  await page.getByRole('button', { name: 'עריכה: .', exact: true }).click();
  await expect(page).toHaveURL('/settings/%20.');
  await expect(page.getByLabel('שם המסך')).toHaveValue('.');
});

test('קישור מדיה עמוק נטען עבור יעד DLNA, ושומר את הכתובת ברענון', async ({ page }) => {
  const musicUrl = '/tv/uuid%3Akodi/music';
  const deep = `${musicUrl}/nas/f`;
  expect((await page.goto(deep))?.status()).toBe(200);
  await currentDisplay(page, 'Kodi');
  await expect(page.getByRole('button', { name: /^לכה דודי/ })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(deep);
  await expect(page.getByRole('button', { name: /^לכה דודי/ })).toBeVisible();
  await page.getByRole('button', { name: 'תור', exact: true }).click();
  await expect(page).toHaveURL('/tv/uuid%3Akodi/queue');
  await page.goBack();
  await expect(page).toHaveURL(deep);
  expect(await log(page)).toEqual([]);
});

test('מזהה מסך חסר מציג דרך חזרה לבורר', async ({ page }) => {
  await living(page).click();
  await connected(page);
  await page.goto('/tv/unknown/remote');
  await expect(page.getByRole('heading', { name: 'המסך שבכתובת לא נמצא.' })).toBeVisible();
  await page.getByRole('link', { name: 'לרשימת המסכים' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByText('איזה מסך להפעיל?')).toBeVisible();
  expect(await registrations(page)).toEqual(['register k42']);
  expect(await tvCommands(page)).toEqual([]);
});

test('מכתובת עמוקה, המניפסט מפנה לשורש וה-worker שומר מסמך לניווט לא מקוון', async ({ page, context }) => {
  const url = `${remoteUrl}/message`;
  await page.goto(url);
  await expect(messageSheet(page)).toBeVisible();
  const manifestUrl = new URL((await page.locator('link[rel=manifest]').getAttribute('href'))!, page.url());
  const manifest = await (await page.request.get(manifestUrl.href)).json();
  expect(manifestUrl.pathname).toBe('/manifest.webmanifest');
  expect(new URL(manifest.start_url, manifestUrl).pathname).toBe('/');
  expect(new URL(manifest.scope, manifestUrl).pathname).toBe('/');
  for (const icon of manifest.icons) expect((await page.request.get(new URL(icon.src, manifestUrl).href)).ok()).toBe(true);

  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const online = await page.reload();
  expect(online?.fromServiceWorker()).toBe(true);
  expect(online?.status()).toBe(200);
  expect(await online?.headerValue('x-mock-navigation')).toBe(url);
  await expect(messageSheet(page)).toBeVisible();

  // Playwright's offline emulation targets the page. Fail the next navigation fetch in the worker too.
  await context.serviceWorkers()[0].evaluate(() => {
    const networkFetch = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if (input instanceof Request && input.mode === 'navigate') {
        globalThis.fetch = networkFetch;
        return Promise.reject(new TypeError('Network unavailable'));
      }
      return networkFetch.call(globalThis, input, init);
    };
  });

  await context.setOffline(true);
  try {
    const offline = await page.reload();
    expect(offline?.status()).toBe(200);
    expect(await offline?.headerValue('x-mock-navigation')).toBeNull();
    await expect(page.getByRole('heading', { name: 'רשימת המסכים לא נטענה.' })).toBeVisible();
    await expect(page).toHaveURL(url);
    expect(await page.evaluate(() => fetch('/api/tvs').then(() => false, () => true))).toBe(true);
  } finally {
    await context.setOffline(false);
  }
  await page.getByRole('button', { name: 'ניסיון חוזר' }).click();
  await expect(messageSheet(page)).toBeVisible();
});
