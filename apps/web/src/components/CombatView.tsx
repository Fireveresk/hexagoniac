import type { CombatSnapshot } from '@hexrealms/game-contracts';
import { useEffect, useRef, useState } from 'react';

import type { MessageKey } from '../i18n/messages';
import { t } from '../i18n/translator';

const ENEMY_NAME_KEYS: Record<string, MessageKey> = {
  Крыса: 'enemy.rat',
  Гоблин: 'enemy.goblin',
  Огр: 'enemy.ogre',
  Волк: 'enemy.wolf',
  Тролль: 'enemy.troll',
  Разбойник: 'enemy.bandit',
  Скелет: 'enemy.skeleton',
  Паук: 'enemy.spider',
};

function displayName(name: string): string {
  const key = ENEMY_NAME_KEYS[name];
  return key ? t(key) : name;
}

interface CombatViewProps {
  readonly combat: CombatSnapshot;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onAttack: (targetId: string) => void;
  readonly onPowerStrike: (targetId: string) => void;
  readonly onCleave: () => void;
  readonly onSecondWind: () => void;
  readonly onDefend: () => void;
  readonly onRetreat: () => void;
  readonly onFinish: () => void;
}

const TERMINAL = new Set(['victory', 'defeat', 'retreat']);

function hpPercent(hp: number, maxHp: number): number {
  if (maxHp <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
}

export function CombatView({
  combat,
  busy,
  error,
  onAttack,
  onPowerStrike,
  onCleave,
  onSecondWind,
  onDefend,
  onRetreat,
  onFinish,
}: CombatViewProps) {
  const enemies = combat.combatants.filter((item) => item.side === 'enemy' && item.hp > 0);
  const [targetId, setTargetId] = useState<string | null>(null);
  const selectedTarget = enemies.some((item) => item.id === targetId)
    ? targetId
    : (enemies[0]?.id ?? null);
  const terminal = TERMINAL.has(combat.status);
  const yourTurn = combat.status === 'actor_turn' && !busy;
  const powerCooldown = combat.abilityCooldowns?.power_strike ?? 0;
  const cleaveCooldown = combat.abilityCooldowns?.cleave ?? 0;
  const secondWindCooldown = combat.abilityCooldowns?.second_wind ?? 0;
  const player = combat.combatants.find((item) => item.side === 'player');
  const previousHp = useRef<number | null>(null);
  const [hit, setHit] = useState(false);

  useEffect(() => {
    const hp = player?.hp ?? null;
    if (previousHp.current !== null && hp !== null && hp < previousHp.current) {
      setHit(true);
      const timeout = window.setTimeout(() => setHit(false), 240);
      previousHp.current = hp;
      return () => window.clearTimeout(timeout);
    }
    previousHp.current = hp;
    return undefined;
  }, [player?.hp]);

  const ordered = combat.initiative
    .map((id) => combat.combatants.find((item) => item.id === id))
    .filter((item): item is CombatSnapshot['combatants'][number] => Boolean(item));

  const nameOf = (id: string) => {
    const name = combat.combatants.find((item) => item.id === id)?.name ?? id;
    return displayName(name);
  };

  return (
    <main className="fixed inset-0 overflow-y-auto bg-[var(--hr-bg)] px-4 py-4">
      <header className="mx-auto flex max-w-3xl flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{t('combat.title')}</h1>
        <span className="text-sm text-[var(--hr-muted)]">
          {t('combat.round', { round: combat.round })}
        </span>
        <span className="rounded-full border border-[var(--hr-border)] px-2 py-1 text-xs">
          {yourTurn ? t('combat.yourTurn') : t('combat.waiting')}
        </span>
      </header>

      <section aria-label={t('combat.initiative')} className="mx-auto mt-4 max-w-3xl">
        <div className="flex flex-wrap gap-1 text-xs text-[var(--hr-muted)]">
          {ordered.map((item) => (
            <span
              key={item.id}
              className={`rounded px-2 py-1 ${
                item.id === combat.activeCombatantId
                  ? 'bg-[var(--hr-accent)] text-[#07101f]'
                  : 'bg-[var(--hr-surface)]'
              }`}
            >
              {displayName(item.name)}
            </span>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-4 grid max-w-3xl gap-3 sm:grid-cols-2">
        {combat.combatants.map((item) => (
          <article
            key={item.id}
            className={`rounded-xl border p-3 transition-[border-color,box-shadow,transform] duration-200 ${
              item.id === combat.activeCombatantId
                ? 'border-[var(--hr-accent)] shadow-[0_0_0_1px_var(--hr-accent),0_0_24px_-8px_var(--hr-accent)]'
                : 'border-[var(--hr-border)]'
            } ${item.hp <= 0 ? 'opacity-50' : ''} ${
              item.side === 'player' && hit ? 'combat-hit' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">{displayName(item.name)}</h2>
              <span className="text-xs text-[var(--hr-muted)]">
                {item.side === 'player' ? t('combat.you') : t('combat.enemy')}
                {item.boss ? ` · ${t('combat.boss')}` : ''}
                {item.enraged ? ` · ${t('combat.enraged')}` : ''}
                {item.statuses?.bleed
                  ? ` · ${t('combat.bleeding', { turns: item.statuses.bleed })}`
                  : ''}
                {item.statuses?.poison
                  ? ` · ${t('combat.poisoned', { turns: item.statuses.poison })}`
                  : ''}
                {item.guarding ? ` · ${t('combat.guarding')}` : ''}
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded bg-[var(--hr-border)]">
              <div
                className="h-full bg-[var(--hr-accent)] transition-[width] duration-300 ease-out"
                style={{ width: `${hpPercent(item.hp, item.maxHp)}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-[var(--hr-muted)]">
              {t('combat.hp', { hp: item.hp, maxHp: item.maxHp })}
            </p>
          </article>
        ))}
      </section>

      {!terminal ? (
        <section className="mx-auto mt-4 max-w-3xl space-y-3">
          <p className="text-sm">{t('combat.target')}</p>
          <div className="flex flex-wrap gap-2">
            {enemies.length === 0 ? (
              <span className="text-sm text-[var(--hr-muted)]">{t('combat.noTarget')}</span>
            ) : (
              enemies.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selectedTarget === item.id}
                  onClick={() => setTargetId(item.id)}
                  className={`rounded-lg border px-3 py-2 text-sm ${
                    selectedTarget === item.id
                      ? 'border-[var(--hr-accent)] bg-[var(--hr-surface)]'
                      : 'border-[var(--hr-border)]'
                  }`}
                >
                  {displayName(item.name)} ({item.hp}/{item.maxHp})
                </button>
              ))
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!yourTurn || !selectedTarget}
              onClick={() => selectedTarget && onAttack(selectedTarget)}
              className="rounded-lg bg-[var(--hr-accent)] px-4 py-2 text-sm font-semibold text-[#07101f] disabled:opacity-50"
            >
              {t('combat.attack')}
            </button>
            <button
              type="button"
              disabled={!yourTurn || !selectedTarget || powerCooldown > 0}
              onClick={() => selectedTarget && onPowerStrike(selectedTarget)}
              className="rounded-lg border border-[var(--hr-accent)] px-4 py-2 text-sm font-semibold disabled:opacity-50"
            >
              {powerCooldown > 0
                ? t('combat.powerCooldown', { turns: powerCooldown })
                : t('combat.powerStrike')}
            </button>
            <button
              type="button"
              disabled={!yourTurn || cleaveCooldown > 0 || enemies.length < 2}
              onClick={onCleave}
              className="rounded-lg border border-[var(--hr-border)] px-4 py-2 text-sm disabled:opacity-50"
            >
              {cleaveCooldown > 0
                ? t('combat.cleaveCooldown', { turns: cleaveCooldown })
                : t('combat.cleave')}
            </button>
            <button
              type="button"
              disabled={!yourTurn || secondWindCooldown > 0 || !player || player.hp >= player.maxHp}
              onClick={onSecondWind}
              className="rounded-lg border border-[var(--hr-border)] px-4 py-2 text-sm disabled:opacity-50"
            >
              {secondWindCooldown > 0
                ? t('combat.secondWindCooldown', { turns: secondWindCooldown })
                : t('combat.secondWind')}
            </button>
            <button
              type="button"
              disabled={!yourTurn}
              onClick={onDefend}
              className="rounded-lg border border-[var(--hr-border)] px-4 py-2 text-sm disabled:opacity-50"
            >
              {t('combat.defend')}
            </button>
            <button
              type="button"
              disabled={!yourTurn}
              onClick={onRetreat}
              className="rounded-lg border border-[var(--hr-border)] px-4 py-2 text-sm disabled:opacity-50"
            >
              {t('combat.retreat')}
            </button>
          </div>
        </section>
      ) : (
        <section className="mx-auto mt-6 max-w-3xl rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-4">
          <h2 className="text-lg font-semibold">
            {combat.status === 'victory'
              ? t('combat.victory')
              : combat.status === 'defeat'
                ? t('combat.defeat')
                : t('combat.retreatResult')}
          </h2>
          {combat.rewards ? (
            <p className="mt-1 text-sm">
              {t('combat.reward', { xp: combat.rewards.xp, gold: combat.rewards.gold })}
            </p>
          ) : null}
          <button
            type="button"
            onClick={onFinish}
            className="mt-3 rounded-lg bg-[var(--hr-accent)] px-4 py-2 text-sm font-semibold text-[#07101f]"
          >
            {t('combat.continue')}
          </button>
        </section>
      )}

      {error ? (
        <p role="alert" className="mx-auto mt-4 max-w-3xl text-sm text-[var(--hr-danger)]">
          {error}
        </p>
      ) : null}

      <section aria-label={t('combat.log')} className="mx-auto mt-6 max-w-3xl">
        <h2 className="text-sm font-semibold text-[var(--hr-muted)]">{t('combat.log')}</h2>
        <ol aria-live="polite" className="mt-2 max-h-48 space-y-1 overflow-y-auto text-sm">
          {combat.log.slice(-12).map((entry, index) => (
            <li
              key={`${entry.round}-${entry.actorId}-${index}`}
              className={
                index === Math.min(combat.log.length, 12) - 1 ? 'combat-log-latest' : undefined
              }
            >
              {t('combat.logLine', {
                round: entry.round,
                actor: nameOf(entry.actorId),
                action: t(`combat.action.${entry.action}` as MessageKey),
                target: entry.targetId ? nameOf(entry.targetId) : '—',
                damage: entry.damage,
              })}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
