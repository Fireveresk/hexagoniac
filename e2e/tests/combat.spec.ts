import { expect, type Page, test } from '@playwright/test';

interface BattleCell {
  eventId?: string;
  eventKind?: string;
}

interface WorldData {
  worldId: string;
  character: { gold: number };
  cells: BattleCell[];
}

interface Bridge {
  getWorld?: () => WorldData | null;
  openEvent?: (eventId: string) => void;
}

async function login(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel(/Player identifier|Идентификатор игрока/).fill('e2e-combat');
  await page.getByRole('button', { name: /Sign in|Войти/ }).click();
  await expect(page).toHaveURL(/\/worlds$/);
}

async function createBattleWorld(page: Page): Promise<{ worldId: string; eventId: string }> {
  return page.evaluate(async () => {
    const raw = localStorage.getItem('hexrealms.auth.session');
    const token = raw ? (JSON.parse(raw) as { accessToken: string }).accessToken : null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const response = await fetch('/api/worlds', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token ?? ''}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ commandId: crypto.randomUUID() }),
      });
      const payload = (await response.json()) as { data: WorldData };
      const cell = payload.data.cells.find((item) => item.eventKind === 'battle' && item.eventId);
      if (cell?.eventId) return { worldId: payload.data.worldId, eventId: cell.eventId };
    }
    throw new Error('не удалось найти бой в стартовом обзоре');
  });
}

async function gold(page: Page): Promise<number> {
  return page.evaluate(() => {
    const bridge = (window as unknown as { __HEXREALMS__?: Bridge }).__HEXREALMS__;
    return bridge?.getWorld?.()?.character.gold ?? 0;
  });
}

test('wins a battle, survives reconnect and keeps the reward', async ({ page }) => {
  await login(page);
  const { worldId, eventId } = await createBattleWorld(page);

  await page.goto(`/world/${worldId}`);
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();
  const goldBefore = await gold(page);

  await page.evaluate((id) => {
    (window as unknown as { __HEXREALMS__?: Bridge }).__HEXREALMS__?.openEvent?.(id);
  }, eventId);
  await page.getByRole('button', { name: /^Fight$|^В бой$/ }).click();
  await expect(page.getByRole('heading', { name: /^Combat$|^Бой$/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /^Combat$|^Бой$/ })).toBeVisible();

  const power = page.getByRole('button', { name: /^Power strike$|^Мощный удар$/ });
  if (await power.isVisible().catch(() => false)) {
    const powered = page.waitForResponse(
      (item) => item.url().includes('/action') && item.request().method() === 'POST',
    );
    await power.click();
    await powered;
  }

  const attack = page.getByRole('button', { name: /^Attack$|^Атаковать$/ });
  for (let turn = 0; turn < 10; turn += 1) {
    if (
      await page
        .getByText(/^Victory$|^Победа$/)
        .isVisible()
        .catch(() => false)
    )
      break;
    const response = page.waitForResponse(
      (item) => item.url().includes('/action') && item.request().method() === 'POST',
    );
    await attack.click();
    await response;
  }

  await expect(page.getByText(/^Victory$|^Победа$/)).toBeVisible();
  const goldAfter = await gold(page);
  expect(goldAfter).toBeGreaterThan(goldBefore);

  await page.getByRole('button', { name: /Continue|Продолжить/ }).click();
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();
  expect(await gold(page)).toBe(goldAfter);
});
