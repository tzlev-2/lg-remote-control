import { expect, test } from '@playwright/test';

const root = '/tv/uuid%3Akodi/music';
const first = 'folder/100%';
const second = 'תיקייה !#$';
const path = `${root}/server/${encodeURIComponent(first)}/${encodeURIComponent(second)}`;
const folder = (id: string, title: string) => ({ id, title, kind: 'folder', playable: false });
const song = { id: 's0', title: 'לכה דודי', kind: 'video', duration: 200, playable: true };

test.beforeEach(async ({ page }) => {
  await page.request.post('/mock', { data: { reset: true, on: true, stage: 'idle', player: null, log: [] } });
  await page.route('**/api/media**', async (route) => {
    const request = new URL(route.request().url());
    if (request.pathname === '/api/media') return route.fulfill({ json: [{ id: 'uuid:server', name: 'מקור בדיקה' }] });
    expect(decodeURIComponent(request.pathname)).toBe('/api/media/uuid:server/items');
    const id = request.searchParams.get('folder');
    return route.fulfill({ json: id === '0' ? [folder(first, 'ראשונה')] : id === first ? [folder(second, 'שנייה')] : id === second ? [song, folder('..', 'נקודות')] : id === '..' ? [song] : [] });
  });
});

test('direct entry, reload, history and playback keep opaque IDs', async ({ page }) => {
  await page.goto(root);
  await page.getByRole('button', { name: 'מקור בדיקה' }).click();
  await expect(page).toHaveURL(`${root}/server`);
  await page.getByRole('button', { name: 'ראשונה' }).click();
  await page.getByRole('button', { name: 'שנייה' }).click();
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('link', { name: 'ראשונה' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: /^לכה דודי/ })).toBeVisible();
  expect((await (await page.request.get('/mock')).json()).log).toEqual([]);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'שנייה' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('button', { name: /^לכה דודי/ })).toBeVisible();
  const command = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/api/players/'));
  await page.getByRole('button', { name: /^לכה דודי/ }).click();
  expect((await command).postDataJSON()).toMatchObject({ action: 'play', server: 'uuid:server', folder: second, item: 's0' });
  await expect.poll(async () => (await (await page.request.get('/mock')).json()).log).toContain('uuid:kodi play s0');
  const add = page.waitForRequest((request) => request.method() === 'POST' && request.url().includes('/api/players/'));
  await page.getByRole('button', { name: 'הוספה לתור: לכה דודי' }).click();
  expect((await add).postDataJSON()).toMatchObject({ action: 'enqueue', server: 'uuid:server', folder: second, item: 's0' });
  await page.getByRole('button', { name: 'נקודות' }).click();
  await expect(page).toHaveURL(`${path}/~..`);
  await page.reload();
  await expect(page.getByRole('button', { name: /^לכה דודי/ })).toBeVisible();
});

test('missing source and folder offer recovery', async ({ page }) => {
  await page.goto(`${root}/missing`);
  await expect(page.getByRole('alert')).toContainText('שרת המדיה');
  await page.getByRole('link', { name: 'מקורות' }).click();
  await expect(page).toHaveURL(root);
  await page.goto(`${root}/server/missing`);
  await expect(page.getByRole('alert')).toContainText('התיקייה');
  await expect(page.getByRole('link', { name: 'מקור בדיקה' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'מקורות' })).toHaveCount(1);
});

test('a delayed source cannot overwrite the sources after Back', async ({ page }) => {
  await page.goto(root);
  const source = page.getByRole('button', { name: 'מקור בדיקה' });
  await expect(source).toBeVisible();

  let release!: () => void;
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  let seen!: () => void;
  const started = new Promise<void>((resolve) => { seen = resolve; });
  await page.route('**/api/media', async (route) => {
    seen();
    await delayed;
    await route.fulfill({ json: [{ id: 'uuid:old', name: 'ישן' }] });
  }, { times: 1 });

  try {
    await source.click();
    await started;
    await page.goBack();
    await expect(source).toBeVisible();
    const stale = page.waitForResponse(async (response) =>
      response.url().endsWith('/api/media') && (await response.json())[0]?.id === 'uuid:old'
    );
    release();
    await stale;
    await expect(page.getByRole('button', { name: 'ישן' })).toHaveCount(0);
    await expect(page).toHaveURL(root);
  } finally {
    release();
  }
});

test('empty folders and discovery failures can be retried', async ({ page }) => {
  await page.route('**/api/media', (route) => route.fulfill({ status: 503, json: { error: 'unavailable' } }), { times: 1 });
  await page.goto(root);
  await expect(page.getByRole('alert')).toContainText('לא נטענה');
  await page.getByRole('button', { name: 'ניסיון חוזר' }).click();
  await expect(page.getByRole('button', { name: 'מקור בדיקה' })).toBeVisible();
  await page.route('**/api/media/**/items?*', (route) => route.fulfill({ json: [] }), { times: 1 });
  await page.getByRole('button', { name: 'מקור בדיקה' }).click();
  await expect(page.getByText('התיקייה ריקה.')).toBeVisible();
});
