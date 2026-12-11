import { expect, type Page, test } from '@playwright/test';

interface JourneyCell {
  coord: { q: number; r: number };
  eventId?: string;
  eventKind?: string;
}

interface JourneyWorld {
  worldId: string;
  character: { gold: number };
  cells: JourneyCell[];
}

interface Bridge {
  getWorld?: () => JourneyWorld | null;
  openEvent?: (eventId: string) => void;
}

async function login(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel(/Player identifier|Идентификатор игрока/).fill('e2e-journey');
  await page.getByRole('button', { name: /Sign in|Войти/ }).click();
  await expect(page).toHaveURL(/\/worlds$/);
}

async function createWorldWith(
  page: Page,
  mode: 'chest' | 'dungeon',
): Promise<{ worldId: string; eventId: string }> {
  return page.evaluate(async (wanted) => {
    const accept = (kind: string | undefined) =>
      wanted === 'chest' ? kind === 'chest' || kind === 'treasure' : kind === 'dungeon_entrance';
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
      const payload = (await response.json()) as { data: JourneyWorld };
      const cell = payload.data.cells.find((item) => item.eventId && accept(item.eventKind));
      if (cell?.eventId) return { worldId: payload.data.worldId, eventId: cell.eventId };
    }
    throw new Error('не удалось найти мир с нужным событием');
  }, mode);
}

async function gold(page: Page): Promise<number> {
  return page.evaluate(() => {
    const bridge = (window as unknown as { __HEXREALMS__?: Bridge }).__HEXREALMS__;
    return bridge?.getWorld?.()?.character.gold ?? 0;
  });
}

async function openEvent(page: Page, eventId: string): Promise<void> {
  await page.evaluate((id) => {
    (window as unknown as { __HEXREALMS__?: Bridge }).__HEXREALMS__?.openEvent?.(id);
  }, eventId);
}

test('resolves a chest reward and keeps it after reload', async ({ page }) => {
  await login(page);
  const chestWorld = await createWorldWith(page, 'chest');

  await page.goto(`/world/${chestWorld.worldId}`);
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();

  const before = await gold(page);
  await openEvent(page, chestWorld.eventId);
  await page.getByRole('button', { name: /^Open$|^Открыть$/ }).click();
  await expect(page.getByRole('status')).toContainText(/Reward|Награда/);
  const after = await gold(page);
  expect(after).toBeGreaterThan(before);

  await page.reload();
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();
  expect(await gold(page)).toBe(after);

  await page.getByRole('button', { name: /Inventory|Инвентарь/ }).click();
  await expect(page.getByRole('dialog', { name: /Inventory|Инвентарь/ })).toContainText(
    new RegExp(String(after)),
  );
  await page.getByRole('button', { name: /Character|Персонаж/ }).click();
  const character = page.getByRole('dialog', { name: /Character|Персонаж/ });
  await expect(character).toBeVisible();
  await expect(character).toContainText(/Level 1|Уровень 1/);
  await character.getByRole('button', { name: /Close|Закрыть/ }).click();
});

test('enters a dungeon, returns and keeps the world after reload', async ({ page }) => {
  await login(page);
  const dungeonWorld = await createWorldWith(page, 'dungeon');

  await page.goto(`/world/${dungeonWorld.worldId}`);
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();

  await openEvent(page, dungeonWorld.eventId);
  await page.getByRole('button', { name: /^Enter$|^Войти$/ }).click();
  await expect(page.getByText(/Room \d+ of \d+|Комната \d+ из \d+/)).toBeVisible();
  await page.getByRole('button', { name: /Leave dungeon|Выйти из подземелья/ }).click();
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Leave dungeon|Выйти из подземелья/ })).toHaveCount(
    0,
  );
});
