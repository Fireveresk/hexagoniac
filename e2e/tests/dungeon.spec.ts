import { expect, type Page, test } from '@playwright/test';

interface WorldBridge {
  enterDungeon?: (eventId: string) => void;
}

interface Cell {
  eventId?: string;
  eventKind?: string;
}

interface WorldData {
  worldId: string;
  cells: Cell[];
}

async function login(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel(/Player identifier|Идентификатор игрока/).fill('e2e-dungeon');
  await page.getByRole('button', { name: /Sign in|Войти/ }).click();
  await expect(page).toHaveURL(/\/worlds$/);
}

async function createWorldWithDungeon(page: Page): Promise<{ worldId: string; eventId: string }> {
  return page.evaluate(async () => {
    const raw = localStorage.getItem('hexrealms.auth.session');
    const token = raw ? (JSON.parse(raw) as { accessToken: string }).accessToken : null;
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const response = await fetch('/api/worlds', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token ?? ''}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ commandId: crypto.randomUUID() }),
      });
      if (!response.ok) throw new Error(`POST /worlds → ${response.status}`);
      const payload = (await response.json()) as { data: WorldData };
      const cell = payload.data.cells.find(
        (item) => item.eventKind === 'dungeon_entrance' && item.eventId,
      );
      if (cell?.eventId) return { worldId: payload.data.worldId, eventId: cell.eventId };
    }
    throw new Error('не удалось найти мир со входом в подземелье');
  });
}

test('enters a dungeon, shows the room graph and exits back to the world', async ({ page }) => {
  await login(page);
  const { worldId, eventId } = await createWorldWithDungeon(page);

  await page.goto(`/world/${worldId}`);
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();

  await page.evaluate(
    (id) =>
      (window as unknown as { __HEXREALMS__?: WorldBridge }).__HEXREALMS__?.enterDungeon?.(id),
    eventId,
  );

  await expect(page.getByText(/Room \d+ of \d+|Комната \d+ из \d+/)).toBeVisible();
  const roomLabel = page.getByText(/Room \d+ of \d+|Комната \d+ из \d+/);
  const before = await roomLabel.textContent();
  const moveButton = page.getByRole('button', { name: /To room|В комнату/ }).first();
  await expect(moveButton).toBeVisible();
  await moveButton.click();
  await expect(roomLabel).not.toHaveText(before ?? '');
  const backToEntrance = page.getByRole('button', { name: /To room 1$|В комнату 1$/ }).first();
  await expect(backToEntrance).toBeVisible();
  await backToEntrance.click();
  await expect(page.getByText(/Room 1 of|Комната 1 из/)).toBeVisible();
  const exitButton = page.getByRole('button', { name: /Leave dungeon|Выйти из подземелья/ });
  await expect(exitButton).toBeEnabled();
  await expect(page.locator('canvas')).toHaveCount(1);

  await exitButton.click();
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();
});
