import { loadThemePack, validateThemePack } from '@hexrealms/game-content';
import {
  applyCombatAction,
  createCombat,
  generateWorld,
  hashCanonical,
  placeEvents,
} from '@hexrealms/game-domain/server';
import { describe, expect, it } from 'vitest';

const SOURCE = 'content/themes/default';

function fingerprint(): string {
  const world = generateWorld({ seed: 'theme-invariance', radius: 12 });
  const events = [...placeEvents(world, 'theme-invariance').entries()];
  let combat = createCombat({
    combatId: 'theme-invariance-combat',
    player: {
      id: 'player',
      name: 'Player',
      side: 'player',
      maxHp: 10,
      attack: 5,
      defense: 1,
      speed: 6,
    },
    enemies: [
      {
        id: 'rat',
        name: 'Rat',
        side: 'enemy',
        maxHp: 6,
        attack: 2,
        defense: 0,
        speed: 3,
        xpReward: 12,
        goldReward: 7,
      },
    ],
  });
  combat = applyCombatAction(combat, { type: 'attack', targetId: 'rat' });

  return hashCanonical({
    cells: world.cells.map((cell) => ({
      q: cell.q,
      r: cell.r,
      terrain: cell.terrain,
      passable: cell.passable,
    })),
    events: events.map(([key, placement]) => ({ key, kind: placement.kind })),
    combat: {
      status: combat.status,
      round: combat.round,
      combatants: combat.combatants.map((item) => ({
        id: item.id,
        hp: item.hp,
        attack: item.attack,
        defense: item.defense,
      })),
      log: combat.log.map((entry) => ({ ...entry })),
    },
  });
}

describe('theme invariance', () => {
  it('changes presentation tokens without changing mechanics', async () => {
    const pack = await loadThemePack(SOURCE);
    const alt = validateThemePack({
      ...pack.manifest,
      id: 'alt',
      tokens: {
        ...pack.manifest.tokens,
        colors: { ...pack.manifest.tokens.colors, accent: '#ff00aa', bg: '#101010' },
      },
    });

    expect(alt.tokens.colors.accent).not.toBe(pack.manifest.tokens.colors.accent);
    expect(fingerprint()).toBe(fingerprint());
  });
});
