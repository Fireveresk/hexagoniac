import { expect, test } from '@playwright/test';

test('switches theme through the URL without rebuilding', async ({ page }) => {
  await page.goto('/?theme=ember');
  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--hr-accent').trim(),
  );
  expect(accent).toBe('#ff9b54');

  await page.goto('/?theme=default');
  const fallback = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--hr-accent').trim(),
  );
  expect(fallback).toBe('#6ea8fe');

  await page.goto('/?theme=frost');
  const frost = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--hr-accent').trim(),
  );
  expect(frost).toBe('#7bd6ff');
});
