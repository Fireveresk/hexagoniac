import type { InventoryResult, WorldSnapshot } from '@hexrealms/game-contracts';
import { type KeyboardEvent, useRef } from 'react';

import type { MessageKey } from '../i18n/messages';
import { t } from '../i18n/translator';

const EQUIPPABLE = new Set([
  'iron-sword',
  'steel-sword',
  'elven-bow',
  'silver-dagger',
  'leather-armor',
  'chainmail',
  'tower-shield',
]);
const USABLE = new Set(['healing-herb', 'greater-healing-herb']);

interface CharacterPanelProps {
  readonly character: WorldSnapshot['character'];
  readonly inventory: InventoryResult | null;
  readonly busy: boolean;
  readonly onEquip: (itemKey: string) => void;
  readonly onUse: (itemKey: string) => void;
  readonly onClose: () => void;
}

export function CharacterPanel({
  character,
  inventory,
  busy,
  onEquip,
  onUse,
  onClose,
}: CharacterPanelProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const equipment = character.equipment ?? [];
  const attributes = character.attributes ?? { attack: 0, defense: 0, speed: 0 };

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>('button');
    if (!focusable || focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return (
    <aside
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('character.title')}
      onKeyDown={onKeyDown}
      className="absolute inset-x-4 top-44 z-20 mx-auto max-h-[calc(100dvh-12rem)] max-w-md space-y-4 overflow-y-auto rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-4 sm:left-auto sm:right-4 sm:top-20 sm:mx-0"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t('character.title')}</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-[var(--hr-border)] px-2 py-1 text-xs"
        >
          {t('character.close')}
        </button>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <dt className="text-[var(--hr-muted)]">
          {t('character.level', { level: character.level })}
        </dt>
        <dd className="text-right">{t('character.xp', { xp: character.xp ?? 0 })}</dd>
        <dt className="text-[var(--hr-muted)]">{t('character.hp')}</dt>
        <dd className="text-right">
          {t('combat.hp', { hp: character.hp, maxHp: character.maxHp })}
        </dd>
        <dt className="text-[var(--hr-muted)]">{t('inventory.gold', { gold: character.gold })}</dt>
        <dd className="text-right">{character.name}</dd>
      </dl>

      <section>
        <h3 className="text-sm font-semibold">{t('character.attributes')}</h3>
        <p className="mt-1 grid grid-cols-3 gap-2 text-sm">
          <span>
            {t('character.attack')}: {attributes.attack}
          </span>
          <span>
            {t('character.defense')}: {attributes.defense}
          </span>
          <span>
            {t('character.speed')}: {attributes.speed}
          </span>
        </p>
      </section>

      <section>
        <h3 className="text-sm font-semibold">{t('character.equipment')}</h3>
        {equipment.length === 0 ? (
          <p className="text-sm text-[var(--hr-muted)]">{t('character.none')}</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm">
            {equipment.map((itemKey) => (
              <li key={itemKey}>{t(`item.${itemKey}` as MessageKey)}</li>
            ))}
          </ul>
        )}
      </section>

      {character.equipmentSets && character.equipmentSets.length > 0 ? (
        <section>
          <h3 className="text-sm font-semibold">{t('character.sets')}</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {character.equipmentSets.map((setId) => (
              <li key={setId}>{t(`set.${setId}` as MessageKey)}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h3 className="text-sm font-semibold">{t('character.inventory')}</h3>
        {inventory && inventory.items.length > 0 ? (
          <ul className="mt-1 space-y-1 text-sm">
            {inventory.items.map((item) => {
              const equipped = equipment.includes(item.itemKey);
              const canEquip = EQUIPPABLE.has(item.itemKey) && !equipped;
              const canUse = USABLE.has(item.itemKey);
              const bonus = inventory.equipmentBonuses?.[item.itemKey];
              const bonusParts: string[] = [];
              if (bonus?.attack) {
                bonusParts.push(t('character.bonusAttack', { value: bonus.attack }));
              }
              if (bonus?.defense) {
                bonusParts.push(t('character.bonusDefense', { value: bonus.defense }));
              }
              if (bonus?.speed) {
                bonusParts.push(t('character.bonusSpeed', { value: bonus.speed }));
              }
              return (
                <li key={item.itemKey} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block truncate">
                      {t(`item.${item.itemKey}` as MessageKey)}
                    </span>
                    {bonusParts.length > 0 ? (
                      <span className="block text-[11px] text-[var(--hr-muted)]">
                        {bonusParts.join(' · ')}
                      </span>
                    ) : null}
                  </div>
                  {equipped ? (
                    <span className="shrink-0 text-xs text-[var(--hr-muted)]">
                      {t('character.equipped')}
                    </span>
                  ) : canEquip ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onEquip(item.itemKey)}
                      className="shrink-0 rounded border border-[var(--hr-border)] px-2 py-1 text-xs disabled:opacity-50"
                    >
                      {t('character.equip')}
                    </button>
                  ) : canUse ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onUse(item.itemKey)}
                      className="shrink-0 rounded border border-[var(--hr-border)] px-2 py-1 text-xs disabled:opacity-50"
                    >
                      {t('character.use')}
                    </button>
                  ) : (
                    <span className="shrink-0 text-xs text-[var(--hr-muted)]">
                      ×{item.quantity}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-[var(--hr-muted)]">{t('inventory.empty')}</p>
        )}
      </section>
    </aside>
  );
}
