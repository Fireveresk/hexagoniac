import { expect, type Page, test } from '@playwright/test';

interface WorldBridge {
  getWorld?: () => unknown;
  moveTo?: (q: number, r: number) => void;
}

async function readWorld(page: Page): Promise<{ legalMoves: Array<{ q: number; r: number }> }> {
  const world = await page.evaluate(
    () =>
      (window as unknown as { __HEXREALMS__?: WorldBridge }).__HEXREALMS__?.getWorld?.() ?? null,
  );
  if (!world || typeof world !== 'object') throw new Error('снапшот мира недоступен');
  return world as { legalMoves: Array<{ q: number; r: number }> };
}

async function login(page: Page, subject: string): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Sign in|Вход/ })).toBeVisible();
  await page.getByLabel(/Player identifier|Идентификатор игрока/).fill(subject);
  await page.getByRole('button', { name: /Sign in|Войти/ }).click();
  await expect(page).toHaveURL(/\/worlds$/);
}

test('redirects to login and signs in through the local adapter', async ({ page }) => {
  await login(page, 'e2e-user');
  await expect(page.getByText(/Sign out|Выйти/)).toBeVisible();
});

test('creates a world, moves and survives reload', async ({ page }) => {
  await login(page, 'e2e-player');

  await page.getByRole('button', { name: /Create world|Создать мир/ }).click();
  await expect(page).toHaveURL(/\/world\/[0-9a-f-]+$/i);
  await expect(page.locator('canvas')).toHaveCount(1);
  await expect(page.locator('canvas')).toBeVisible();

  const position = page.getByText(/Position:|Позиция:/);
  await expect(position).toBeVisible();

  const world = await readWorld(page);
  const target = world.legalMoves[0];
  if (!target) throw new Error('нет доступных ходов');

  await page.evaluate(
    ({ q, r }) =>
      (window as unknown as { __HEXREALMS__?: WorldBridge }).__HEXREALMS__?.moveTo?.(q, r),
    target,
  );

  const movedPattern = new RegExp(`(Position|Позиция):\\s*${target.q},${target.r}`);
  await expect(page.getByText(movedPattern)).toBeVisible();

  const beforeReload = await page.getByText(/Position:|Позиция:/).textContent();
  await page.reload();
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();
  expect(await page.getByText(/Position:|Позиция:/).textContent()).toBe(beforeReload);
});

test('exposes the dev test bridge in development', async ({ page }) => {
  await page.goto('/login');
  const location = await page.evaluate(() => window.__HEXREALMS__?.getLocation() ?? null);
  expect(location).toBe('/login');
});
