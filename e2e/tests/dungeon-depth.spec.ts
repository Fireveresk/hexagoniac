import { expect, type Page, test } from '@playwright/test';

interface WorldData {
  worldId: string;
  revision: number;
  cells: Array<{ eventId?: string; eventKind?: string }>;
}

interface DungeonData {
  dungeonId: string;
  currentRoomId: number;
  completed?: boolean;
  rooms: Array<{ id: number; kind: string; connections: number[]; monsters: number }>;
}

interface ApiResult<T> {
  status: number;
  body: { data: T };
}

async function login(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel(/Player identifier|Идентификатор игрока/).fill('e2e-dungeon-depth');
  await page.getByRole('button', { name: /Sign in|Войти/ }).click();
  await expect(page).toHaveURL(/\/worlds$/);
}

async function api<T>(
  page: Page,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<ApiResult<T>> {
  return page.evaluate(
    async ({ path, method, body }) => {
      const raw = localStorage.getItem('hexrealms.auth.session');
      const token = raw ? (JSON.parse(raw) as { accessToken: string }).accessToken : null;
      const response = await fetch(`/api${path}`, {
        method,
        headers: {
          authorization: `Bearer ${token ?? ''}`,
          'content-type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json() };
    },
    { path, method, body },
  );
}

function pathTo(rooms: DungeonData['rooms'], from: number, to: number): number[] {
  const queue: Array<{ id: number; path: number[] }> = [{ id: from, path: [] }];
  const seen = new Set([from]);
  while (queue.length > 0) {
    const node = queue.shift();
    if (!node) break;
    if (node.id === to) return node.path;
    for (const next of rooms[node.id]?.connections ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push({ id: next, path: [...node.path, next] });
      }
    }
  }
  throw new Error('no path');
}

async function moveTo(
  page: Page,
  worldId: string,
  rooms: DungeonData['rooms'],
  from: number,
  to: number,
): Promise<number> {
  let revision = 0;
  for (const roomId of pathTo(rooms, from, to)) {
    const current = await api<{ revision: number }>(page, `/worlds/${worldId}`);
    revision = current.body.data.revision;
    const moved = await api<{ snapshot: { revision: number } }>(
      page,
      `/worlds/${worldId}/dungeons/move`,
      'POST',
      { commandId: crypto.randomUUID(), expectedRevision: revision, roomId },
    );
    expect(moved.status).toBe(200);
  }
  return revision;
}

test('loots a chest, defeats the boss and leaves the completed dungeon', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);

  let dungeonWorld: WorldData | null = null;
  let eventId = '';
  for (let attempt = 0; attempt < 60 && !dungeonWorld; attempt += 1) {
    const created = await api<WorldData>(page, '/worlds', 'POST', {
      commandId: crypto.randomUUID(),
    });
    const world = created.body.data;
    const cell = world.cells.find((item) => item.eventKind === 'dungeon_entrance' && item.eventId);
    if (cell?.eventId) {
      dungeonWorld = world;
      eventId = cell.eventId;
    }
  }
  if (!dungeonWorld) throw new Error('no dungeon world');

  const entered = await api<{ snapshot: { revision: number }; dungeon: DungeonData }>(
    page,
    `/worlds/${dungeonWorld.worldId}/dungeons/enter`,
    'POST',
    {
      commandId: crypto.randomUUID(),
      expectedRevision: dungeonWorld.revision,
      eventId,
    },
  );
  expect(entered.status).toBe(200);
  const dungeon = entered.body.data.dungeon;
  expect(dungeon.rooms.length).toBeGreaterThanOrEqual(6);

  const chest = dungeon.rooms.find((room) => room.kind === 'chest');
  const boss = dungeon.rooms.at(-1);
  if (!chest || !boss) throw new Error('no chest/boss');

  await moveTo(page, dungeonWorld.worldId, dungeon.rooms, 0, chest.id);
  await page.goto(`/world/${dungeonWorld.worldId}`);
  await page.getByRole('button', { name: /Open chest|Открыть сундук/ }).click();
  await expect(page.getByText(/Chest looted|Сундук открыт/)).toBeVisible();

  await page.goto(`/world/${dungeonWorld.worldId}`);
  await moveTo(page, dungeonWorld.worldId, dungeon.rooms, chest.id, boss.id);
  await page.goto(`/world/${dungeonWorld.worldId}`);
  await page.getByRole('button', { name: /^Fight$|^В бой$/ }).click();
  await expect(page.getByRole('heading', { name: /^Combat$|^Бой$/ })).toBeVisible();

  const power = page.getByRole('button', { name: /^Power strike$|^Мощный удар$/ });
  if (await power.isVisible().catch(() => false)) {
    const powered = page.waitForResponse(
      (item) => item.url().includes('/action') && item.request().method() === 'POST',
    );
    await power.click();
    await powered;
  }

  for (let turn = 0; turn < 30; turn += 1) {
    const attack = page.getByRole('button', { name: /^Attack$|^Атаковать$/ });
    if (!(await attack.isVisible().catch(() => false)) || (await attack.isDisabled())) break;
    await attack.click();
    await page.waitForTimeout(350);
  }
  await expect(page.getByText(/Victory|Победа/)).toBeVisible();
  await page.getByRole('button', { name: /Continue|Продолжить/ }).click();
  await expect(page.getByText(/Dungeon complete|Подземелье пройдено/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Leave dungeon|Выйти из подземелья/ }),
  ).toBeEnabled();
  await page.getByRole('button', { name: /Leave dungeon|Выйти из подземелья/ }).click();
  await expect(page.getByText(/Position:|Позиция:/)).toBeVisible();
});
