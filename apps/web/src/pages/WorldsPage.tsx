import type { WorldSummary } from '@hexrealms/game-contracts';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ApiClientError } from '../api/client';
import { t } from '../i18n/translator';
import { useSession } from '../session/SessionProvider';
import { activeThemeId } from '../theme';

export function WorldsPage() {
  const { client, signOut } = useSession();
  const navigate = useNavigate();
  const [worlds, setWorlds] = useState<WorldSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    client
      .listWorlds()
      .then((result) => {
        if (!cancelled) setWorlds(result.worlds);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        const code = cause instanceof ApiClientError ? cause.code : 'UNKNOWN';
        setError(t('worlds.loadError', { code }));
      });
    return () => {
      cancelled = true;
    };
  }, [client]);

  async function onCreate() {
    setCreating(true);
    setError(null);
    try {
      const snapshot = await client.createWorld(crypto.randomUUID());
      navigate(`/world/${snapshot.worldId}`);
    } catch (cause) {
      const code = cause instanceof ApiClientError ? cause.code : 'UNKNOWN';
      setError(t('worlds.loadError', { code }));
    } finally {
      setCreating(false);
    }
  }

  function onSignOut() {
    signOut();
    navigate('/login', { replace: true });
  }

  function setLocale(locale: 'ru' | 'en') {
    window.localStorage.setItem('hexrealms.locale', locale);
    const url = new URL(window.location.href);
    url.searchParams.set('lang', locale);
    window.location.assign(url);
  }

  function toggleTheme() {
    const order = ['default', 'ember', 'frost'];
    const index = order.indexOf(activeThemeId);
    const next = order[(index + 1) % order.length] ?? 'default';
    window.localStorage.setItem('hexrealms.theme', next);
    const url = new URL(window.location.href);
    url.searchParams.set('theme', next);
    window.location.assign(url);
  }

  return (
    <main className="mx-auto min-h-dvh w-full max-w-3xl space-y-6 px-4 py-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('worlds.title')}</h1>
          <p className="text-sm text-[var(--hr-muted)]">{t('app.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setLocale('ru')}
            className="rounded-lg border border-[var(--hr-border)] px-2 py-1 text-xs"
            aria-label="Русский"
          >
            RU
          </button>
          <button
            type="button"
            onClick={() => setLocale('en')}
            className="rounded-lg border border-[var(--hr-border)] px-2 py-1 text-xs"
            aria-label="English"
          >
            EN
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg border border-[var(--hr-border)] px-2 py-1 text-xs"
          >
            {activeThemeId === 'default'
              ? 'Ember'
              : activeThemeId === 'ember'
                ? 'Frost'
                : 'Default'}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="rounded-lg border border-[var(--hr-border)] px-3 py-2 text-sm"
          >
            {t('worlds.logout')}
          </button>
        </div>
      </header>

      <button
        type="button"
        onClick={onCreate}
        disabled={creating}
        className="w-full rounded-xl bg-[var(--hr-accent)] px-4 py-3 text-sm font-semibold text-[#07101f] disabled:opacity-60"
      >
        {creating ? t('worlds.creating') : t('worlds.create')}
      </button>

      {error ? (
        <p role="alert" className="text-sm text-[var(--hr-danger)]">
          {error}
        </p>
      ) : null}

      {worlds === null ? (
        <p className="text-sm text-[var(--hr-muted)]">{t('common.loading')}</p>
      ) : worlds.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-[var(--hr-border)] p-8 text-center text-sm text-[var(--hr-muted)]">
          {t('worlds.empty')}
        </section>
      ) : (
        <ul className="space-y-3">
          {worlds.map((world) => (
            <li
              key={world.worldId}
              className="flex items-center justify-between gap-4 rounded-xl border border-[var(--hr-border)] bg-[var(--hr-surface)] px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate font-mono text-sm">{world.worldId.slice(0, 8)}</p>
                <p className="text-xs text-[var(--hr-muted)]">
                  r={world.radius} · {t('world.revision', { revision: world.revision })}
                </p>
                <p className="text-xs text-[var(--hr-muted)]">
                  {t('worlds.lastPlayed', { date: new Date(world.lastPlayedAt).toLocaleString() })}
                </p>
              </div>
              <Link
                to={`/world/${world.worldId}`}
                className="shrink-0 rounded-lg border border-[var(--hr-border)] px-3 py-2 text-sm"
              >
                {t('worlds.continue')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
