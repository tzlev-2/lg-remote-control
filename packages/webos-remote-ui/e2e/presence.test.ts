import { expect, test } from '@playwright/test';

test('presence drives connection and displays pairing status', async ({ page }) => {
  const mock = (data: object) => page.request.post('/mock', { data });
  await mock({ reset: true, on: true, presence: { state: 'off', paired: false }, log: [] });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await expect(page.getByText('לא צומד')).toBeVisible();
  await page.screenshot({ path: 'test-results/presence-list.png' });
  await page.getByRole('button', { name: /מסך משפחתי/ }).click();
  await expect(page.getByText('המסך כבוי', { exact: true })).toBeVisible();
  await expect(page.getByText('בודק אם המסך דולק')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/presence-current.png' });
  await mock({ presence: { state: 'on', paired: true } });
  await expect(page.getByText('מחובר', { exact: true })).toBeVisible();
  await mock({ presence: { state: 'screenOff', paired: true } });
  await expect(page.getByText('המסך כבוי, הקול פועל', { exact: true })).toBeVisible();
  await expect(page.getByText('מחובר', { exact: true })).toBeVisible();
  await mock({ presence: { state: 'standby', paired: true } });
  await expect(page.getByText('המסך כבוי', { exact: true })).toBeVisible();
  await mock({ presence: null });
});
