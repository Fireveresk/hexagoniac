import type { QuestView } from '@hexrealms/game-contracts';

import type { MessageKey } from '../i18n/messages';
import { t } from '../i18n/translator';

interface NpcPanelProps {
  readonly quests: readonly QuestView[];
  readonly busy: boolean;
  readonly onAccept: (questId: string) => void;
  readonly onClose: () => void;
}

export function NpcPanel({ quests, busy, onAccept, onClose }: NpcPanelProps) {
  const elder = quests.find((quest) => quest.id === 'elder_hunt');

  return (
    <div
      className="absolute inset-0 z-30 flex items-end justify-center bg-black/60 p-4 sm:items-center"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('npc.title')}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md space-y-3 rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t('npc.title')}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--hr-border)] px-2 py-1 text-xs"
          >
            {t('npc.close')}
          </button>
        </div>
        <p className="text-sm text-[var(--hr-muted)]">{t('npc.greeting')}</p>
        {elder ? (
          <div className="space-y-2 rounded-xl border border-[var(--hr-border)] p-3">
            <h3 className="font-semibold">{t('quest.elder_hunt.title' as MessageKey)}</h3>
            <p className="text-sm text-[var(--hr-muted)]">
              {t('quest.elder_hunt.description' as MessageKey)}
            </p>
            <p className="text-xs text-[var(--hr-muted)]">
              {t('quest.progress', { progress: elder.progress, target: elder.target })} ·{' '}
              {t('quest.reward', {
                gold: elder.reward.gold,
                items: elder.reward.items
                  .map((item) => t(`item.${item.itemKey}` as MessageKey))
                  .join(', '),
              })}
            </p>
            {elder.status === 'available' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onAccept(elder.id)}
                className="rounded-lg bg-[var(--hr-accent)] px-3 py-2 text-xs font-semibold text-[#07101f] disabled:opacity-50"
              >
                {t('npc.accept')}
              </button>
            ) : (
              <p className="text-xs">
                {elder.status === 'claimed'
                  ? t('quest.claimed')
                  : elder.status === 'completed'
                    ? t('quest.completed')
                    : t('quest.active')}
              </p>
            )}
          </div>
        ) : (
          <p className="text-sm">{t('npc.noQuest')}</p>
        )}
      </div>
    </div>
  );
}
