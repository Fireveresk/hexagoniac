import { type FormEvent, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { ApiClientError } from '../api/client';
import { t } from '../i18n/translator';
import { useSession } from '../session/SessionProvider';

function recoveryToken(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return params.get('access_token');
}

export function ResetPasswordPage() {
  const { client } = useSession();
  const token = useMemo(recoveryToken, []);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    if (password !== confirmation) {
      setError(t('reset.mismatch'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await client.updatePassword(password, token);
      setDone(true);
      window.history.replaceState(null, '', window.location.pathname);
    } catch (cause) {
      const code = cause instanceof ApiClientError ? cause.code : 'UNKNOWN';
      setError(t('reset.error', { code }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-sm space-y-5 rounded-2xl border border-[var(--hr-border)] bg-[var(--hr-surface)] p-6 shadow-xl"
      >
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t('reset.title')}</h1>
          <p className="text-sm text-[var(--hr-muted)]">
            {token ? t('reset.hint') : t('reset.invalid')}
          </p>
        </header>

        {token && !done ? (
          <>
            <label className="block space-y-2">
              <span className="text-sm font-medium">{t('reset.password')}</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                className="w-full rounded-lg border border-[var(--hr-border)] bg-[var(--hr-bg)] px-3 py-2 text-base outline-none focus:border-[var(--hr-accent)]"
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium">{t('reset.confirm')}</span>
              <input
                type="password"
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={128}
                className="w-full rounded-lg border border-[var(--hr-border)] bg-[var(--hr-bg)] px-3 py-2 text-base outline-none focus:border-[var(--hr-accent)]"
              />
            </label>
          </>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-[var(--hr-danger)]">
            {error}
          </p>
        ) : null}
        {done ? (
          <p role="status" className="text-sm text-[var(--hr-accent)]">
            {t('reset.success')}
          </p>
        ) : null}

        {token && !done ? (
          <button
            type="submit"
            disabled={busy || password.length < 8}
            className="w-full rounded-lg bg-[var(--hr-accent)] px-4 py-2.5 text-sm font-semibold text-[#07101f] transition-opacity disabled:opacity-60"
          >
            {busy ? t('reset.submitting') : t('reset.submit')}
          </button>
        ) : (
          <Link
            to="/login"
            className="block w-full rounded-lg bg-[var(--hr-accent)] px-4 py-2.5 text-center text-sm font-semibold text-[#07101f]"
          >
            {t('reset.toLogin')}
          </Link>
        )}
      </form>
    </main>
  );
}
