import type { ShopCatalog } from '@hexrealms/game-contracts';
import { type KeyboardEvent, useRef } from 'react';

import type { MessageKey } from '../i18n/messages';
import { t } from '../i18n/translator';

interface ShopPanelProps {
  readonly catalog: ShopCatalog;
  readonly owned: ReadonlySet<string>;
  readonly busy: boolean;
  readonly onBuy: (itemKey: string) => void;
  readonly onClose: () => void;
}

export function ShopPanel({ catalog, owned, busy, onBuy, onClose }: ShopPanelProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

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
    <div
      className="absolute inset-0 z-30 flex items-end justify-center bg-black/60 p-4 sm:items-center"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('shop.title')}
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t('shop.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--hr-border)] px-2 py-1 text-xs"
          >
            {t('shop.close')}
          </button>
        </div>
        <p className="text-sm text-[var(--hr-muted)]">
          {t('inventory.gold', { gold: catalog.gold })}
        </p>
        <ul className="space-y-2">
          {catalog.items.map((item) => {
            const alreadyOwned = item.kind === 'equipment' && owned.has(item.itemKey);
            const unaffordable = catalog.gold < item.price;
            return (
              <li
                key={item.itemKey}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--hr-border)] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{t(`item.${item.itemKey}` as MessageKey)}</p>
                  <p className="text-xs text-[var(--hr-muted)]">
                    {t('shop.price', { price: item.price })}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || alreadyOwned || unaffordable}
                  onClick={() => onBuy(item.itemKey)}
                  className="shrink-0 rounded-lg border border-[var(--hr-border)] px-3 py-2 text-xs disabled:opacity-50"
                >
                  {alreadyOwned ? t('shop.owned') : t('shop.buy')}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
