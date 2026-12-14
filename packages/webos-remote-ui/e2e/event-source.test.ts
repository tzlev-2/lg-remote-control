import { expect, test } from '@playwright/test';

const remotePath = '/tv/example-living-room/remote';
const off = { state: 'off', paired: true };
const on = { state: 'on', paired: true };
const player = { entries: [0, 1], current: 0, phase: 'playing' };

test('opens a direct remote when EventSource property setters throw', async ({ page }) => {
  const mock = (data: object) => page.request.post('/mock', { data });
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await mock({ reset: true, on: true, presence: off, stage: 'idle', player });
  try {
    await page.clock.install();
    await page.addInitScript(() => {
      for (const name of ['onerror', 'onmessage']) {
        Object.defineProperty(EventSource.prototype, name, {
          set() { throw new TypeError('Illegal invocation'); }
        });
      }
    });
    // Keep power updates on the polling path while the player uses its live stream.
    await page.route('**/api/tvs/events', (route) => route.fulfill({ status: 503 }));
    await page.goto(remotePath);
    await expect(page.getByText('המסך כבוי', { exact: true })).toBeVisible();
    await expect(page.getByText('לכה דודי', { exact: true })).toBeVisible();

    await mock({ presence: on, player: { ...player, current: 1 } });
    await expect(page.getByText('שלום עליכם', { exact: true })).toBeVisible();
    await expect(page.getByText('המסך כבוי', { exact: true })).toBeVisible();
    await page.clock.fastForward(10_000);
    await expect(page.getByText('מחובר', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await mock({ presence: null, player: null });
  }
});

for (const failingOperation of ['constructor', 'registration'] as const) {
  test(`polls for updates and reconnects when EventSource ${failingOperation} throws`, async ({ page }) => {
    const mock = (data: object) => page.request.post('/mock', { data });
    const errors: Error[] = [];
    page.on('pageerror', (error) => errors.push(error));
    await mock({ reset: true, on: true, presence: off, stage: 'idle', player: null });
    try {
      await page.clock.install();
      await page.addInitScript((operation) => {
        const NativeEventSource = window.EventSource;
        const unavailable = () => sessionStorage.getItem('event-source-restored') !== 'yes';
        window.EventSource = class extends NativeEventSource {
          constructor(url: string | URL, options?: EventSourceInit) {
            if (operation === 'constructor' && unavailable()) throw new TypeError('EventSource unavailable');
            super(url, options);
          }
          addEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
            if (operation === 'registration' && unavailable()) throw new TypeError('EventSource unavailable');
            super.addEventListener(type, callback, options);
          }
        };
      }, failingOperation);
      await page.goto(remotePath);
      await expect(page.getByText('המסך כבוי', { exact: true })).toBeVisible();

      await mock({ presence: on, player });
      await page.clock.fastForward(10_000);
      await expect(page.getByText('מחובר', { exact: true })).toBeVisible();
      await expect(page.getByText('לכה דודי', { exact: true })).toBeVisible();

      await mock({ presence: off, player: { ...player, current: 1 } });
      await page.evaluate(() => sessionStorage.setItem('event-source-restored', 'yes'));
      await page.clock.fastForward(5_000);
      await expect(page.getByText('המסך כבוי', { exact: true })).toBeVisible();
      await expect(page.getByText('שלום עליכם', { exact: true })).toBeVisible();
      expect(errors).toEqual([]);
    } finally {
      await mock({ presence: null, player: null });
    }
  });
}
