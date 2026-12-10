import { expect, test } from '@playwright/test';

test('world view fits the viewport without horizontal scroll', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel(/Player identifier|Идентификатор игрока/).fill('e2e-responsive');
  await page.getByRole('button', { name: /Sign in|Войти/ }).click();
  await expect(page).toHaveURL(/\/worlds$/);

  await page.getByRole('button', { name: /Create world|Создать мир/ }).click();
  await expect(page).toHaveURL(/\/world\/[0-9a-f-]+$/i);
  await expect(page.locator('canvas')).toHaveCount(1);

  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
  }));

  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);

  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('canvas не найден');
  expect(box.width).toBeGreaterThan(metrics.innerWidth * 0.9);
  expect(box.height).toBeGreaterThan(metrics.innerHeight * 0.9);

  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();
});
