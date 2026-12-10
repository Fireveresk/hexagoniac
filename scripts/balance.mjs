// Headless-прогон баланса (HR-309). Запуск: pnpm run balance (после pnpm run build).
import { readFileSync } from 'node:fs';

import {
  applyCombatAction,
  createCombat,
  statsForLevel,
} from '../packages/game-domain/dist/server/index.js';

const BATTLES = 100;
const scenario = JSON.parse(
  readFileSync(new URL('../content/scenarios/default/scenario.json', import.meta.url), 'utf8'),
);
const tiers = scenario.parameters.combat.tiers;

function enemyFor(tier) {
  const config = tiers[tier - 1];
  return {
    id: 'enemy-1',
    name: `Tier ${tier} enemy`,
    side: 'enemy',
    maxHp: config.enemyHp,
    attack: config.enemyAttack,
    defense: config.enemyDefense,
    speed: config.enemySpeed,
    xpReward: 10 + tier * 5,
    goldReward: 5 + tier * 2,
  };
}

function playerFor(tier) {
  const stats = statsForLevel(tier);
  return {
    id: 'player',
    name: 'Player',
    side: 'player',
    maxHp: stats.maxHp,
    attack: stats.attack,
    defense: stats.defense,
    speed: stats.speed,
  };
}

function simulate(tier, index) {
  let state = createCombat({
    combatId: `balance-${tier}-${index}`,
    player: playerFor(tier),
    enemies: [enemyFor(tier)],
  });

  let guard = 0;
  while (state.status === 'actor_turn' && guard < 50) {
    guard += 1;
    const target = state.combatants.find((item) => item.side === 'enemy' && item.hp > 0);
    if (!target) break;
    state = applyCombatAction(state, { type: 'attack', targetId: target.id });
  }

  const player = state.combatants.find((item) => item.side === 'player');
  return {
    victory: state.status === 'victory',
    rounds: state.round,
    hpLeft: player ? player.hp : 0,
  };
}

const rows = [];
for (let tier = 1; tier <= tiers.length; tier += 1) {
  let wins = 0;
  let rounds = 0;
  let hpLeft = 0;
  for (let index = 0; index < BATTLES; index += 1) {
    const result = simulate(tier, index);
    if (result.victory) wins += 1;
    rounds += result.rounds;
    hpLeft += result.hpLeft;
  }
  rows.push({
    tier,
    winRate: Math.round((wins / BATTLES) * 100),
    avgRounds: Math.round((rounds / BATTLES) * 10) / 10,
    avgHpLeft: Math.round((hpLeft / BATTLES) * 10) / 10,
  });
}

console.table(rows);

const even = rows.find((row) => row.tier === 3);
console.log(
  `Even tier: win ${even?.winRate}% (target 55–75), rounds ${even?.avgRounds} (target 3–8).`,
);

const withinTarget =
  even && even.winRate >= 55 && even.winRate <= 75 && even.avgRounds >= 3 && even.avgRounds <= 8;
if (!withinTarget) {
  console.warn('Баланс вне целевого диапазона: обновите числа HR-309.');
} else {
  console.log('Баланс в целевом диапазоне.');
}
