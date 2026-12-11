import { type FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { ApiClientError } from '../api/client';
import { t } from '../i18n/translator';
import { useSession } from '../session/SessionProvider';

export function LoginPage() {
  const { signInDev, signIn, signUp, status } = useSession();
  const navigate = useNavigate();
  const isDev = import.meta.env.DEV;
  const [subject, setSubject] = useState('dev-user');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'authenticated') {
    return <Navigate to="/worlds" replace />;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (isDev) {
        await signInDev(subject.trim());
      } else if (register) {
        await signUp(email.trim(), password);
      } else {
        await signIn(email.trim(), password);
      }
      navigate('/worlds', { replace: true });
    } catch (cause) {
      const code = cause instanceof ApiClientError ? cause.code : 'UNKNOWN';
      setError(t('login.error', { code }));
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
          <h1 className="text-2xl font-semibold tracking-tight">{t('login.title')}</h1>
          <p className="text-sm text-[var(--hr-muted)]">
            {isDev ? t('login.hint') : t('login.emailHint')}
          </p>
        </header>

        {isDev ? (
          <label className="block space-y-2">
            <span className="text-sm font-medium">{t('login.subject')}</span>
            <input
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              autoComplete="username"
              required
              minLength={1}
              maxLength={128}
              className="w-full rounded-lg border border-[var(--hr-border)] bg-[var(--hr-bg)] px-3 py-2 text-base outline-none focus:border-[var(--hr-accent)]"
            />
          </label>
        ) : (
          <>
            <label className="block space-y-2">
              <span className="text-sm font-medium">{t('login.email')}</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                required
                className="w-full rounded-lg border border-[var(--hr-border)] bg-[var(--hr-bg)] px-3 py-2 text-base outline-none focus:border-[var(--hr-accent)]"
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium">{t('login.password')}</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={register ? 'new-password' : 'current-password'}
                required
                minLength={8}
                className="w-full rounded-lg border border-[var(--hr-border)] bg-[var(--hr-bg)] px-3 py-2 text-base outline-none focus:border-[var(--hr-accent)]"
              />
            </label>
          </>
        )}

        {error ? (
          <p role="alert" className="text-sm text-[var(--hr-danger)]">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={busy || (isDev ? subject.trim().length === 0 : email.length === 0)}
          className="w-full rounded-lg bg-[var(--hr-accent)] px-4 py-2.5 text-sm font-semibold text-[#07101f] transition-opacity disabled:opacity-60"
        >
          {busy
            ? t('login.submitting')
            : register && !isDev
              ? t('login.register')
              : t('login.submit')}
        </button>

        {!isDev ? (
          <button
            type="button"
            onClick={() => setRegister((value) => !value)}
            className="w-full text-center text-sm text-[var(--hr-muted)] underline"
          >
            {register ? t('login.haveAccount') : t('login.noAccount')}
          </button>
        ) : null}
      </form>
    </main>
  );
}
