import { type FormEvent, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { ApiClientError } from '../api/client';
import { t } from '../i18n/translator';
import { useSession } from '../session/SessionProvider';

export function LoginPage() {
  const { signInDev, signIn, signUp, recover, status } = useSession();
  const navigate = useNavigate();
  const isDev = import.meta.env.DEV;
  const [subject, setSubject] = useState('dev-user');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (status === 'authenticated') {
    return <Navigate to="/worlds" replace />;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (isDev) {
        await signInDev(subject.trim());
      } else if (recovering) {
        await recover(email.trim());
        setNotice(t('login.recoverSent'));
        return;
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
            {isDev ? t('login.hint') : recovering ? t('login.recoverHint') : t('login.emailHint')}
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
            {recovering ? null : (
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
            )}
          </>
        )}

        {error ? (
          <p role="alert" className="text-sm text-[var(--hr-danger)]">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="text-sm text-[var(--hr-accent)]">
            {notice}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={busy || (isDev ? subject.trim().length === 0 : email.length === 0)}
          className="w-full rounded-lg bg-[var(--hr-accent)] px-4 py-2.5 text-sm font-semibold text-[#07101f] transition-opacity disabled:opacity-60"
        >
          {busy
            ? t('login.submitting')
            : recovering
              ? t('login.recover')
              : register && !isDev
                ? t('login.register')
                : t('login.submit')}
        </button>

        {!isDev ? (
          <div className="space-y-2 text-center text-sm text-[var(--hr-muted)]">
            {recovering ? (
              <button
                type="button"
                onClick={() => {
                  setRecovering(false);
                  setError(null);
                  setNotice(null);
                }}
                className="underline"
              >
                {t('login.back')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setRegister((value) => !value);
                    setError(null);
                  }}
                  className="block w-full underline"
                >
                  {register ? t('login.haveAccount') : t('login.noAccount')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecovering(true);
                    setRegister(false);
                    setError(null);
                  }}
                  className="block w-full underline"
                >
                  {t('login.forgot')}
                </button>
              </>
            )}
          </div>
        ) : null}
      </form>
    </main>
  );
}
