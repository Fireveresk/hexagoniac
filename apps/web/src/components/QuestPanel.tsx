import type { QuestView } from '@hexrealms/game-contracts';
import { type KeyboardEvent, useRef } from 'react';

import type { MessageKey } from '../i18n/messages';
import { t } from '../i18n/translator';

interface QuestPanelProps {
  readonly quests: readonly QuestView[];
  readonly busy: boolean;
  readonly onClaim: (questId: string) => void;
  readonly onClose: () => void;
}

export function QuestPanel({ quests, busy, onClaim, onClose }: QuestPanelProps) {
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
        aria-label={t('quest.title')}
        onKeyDown={onKeyDown}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t('quest.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--hr-border)] px-2 py-1 text-xs"
          >
            {t('quest.close')}
          </button>
        </div>
        {quests.length === 0 ? (
          <p className="text-sm text-[var(--hr-muted)]">{t('quest.empty')}</p>
        ) : (
          <ul className="space-y-3">
            {quests.map((quest) => (
              <li
                key={quest.id}
                className="space-y-2 rounded-xl border border-[var(--hr-border)] p-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{t(`quest.${quest.id}.title` as MessageKey)}</h3>
                    <p className="text-sm text-[var(--hr-muted)]">
                      {t(`quest.${quest.id}.description` as MessageKey)}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-[var(--hr-muted)]">
                    {t('quest.progress', { progress: quest.progress, target: quest.target })}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded bg-[var(--hr-border)]">
                  <div
                    className="h-full bg-[var(--hr-accent)]"
                    style={{
                      width: `${Math.min(100, Math.round((quest.progress / quest.target) * 100))}%`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-[var(--hr-muted)]">
                    {t('quest.reward', {
                      gold: quest.reward.gold,
                      items: quest.reward.items
                        .map((item) => t(`item.${item.itemKey}` as MessageKey))
                        .join(', '),
                    })}
                  </p>
                  {quest.status === 'completed' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onClaim(quest.id)}
                      className="shrink-0 rounded-lg bg-[var(--hr-accent)] px-3 py-2 text-xs font-semibold text-[#07101f] disabled:opacity-50"
                    >
                      {t('quest.claim')}
                    </button>
                  ) : (
                    <span className="shrink-0 text-xs text-[var(--hr-muted)]">
                      {quest.status === 'claimed'
                        ? t('quest.claimed')
                        : quest.status === 'available'
                          ? t('quest.available')
                          : t('quest.active')}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
