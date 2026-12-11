import type { AuthSession } from '@hexrealms/game-contracts';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { type ApiClient, createDefaultApiClient } from '../api/client';
import { createSessionStore, type SessionStore, type StoredSession } from './storage';

export interface SessionContextValue {
  readonly token: string | null;
  readonly status: 'anonymous' | 'authenticated';
  readonly client: ApiClient;
  signInDev(sub: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string): Promise<void>;
  signOut(): void;
  recover(email: string): Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);
const REFRESH_MARGIN_MS = 60_000;

function toStored(session: AuthSession): StoredSession {
  return {
    accessToken: session.accessToken,
    ...(session.refreshToken ? { refreshToken: session.refreshToken } : {}),
    expiresAt: Date.now() + session.expiresInSeconds * 1000,
  };
}

export function SessionProvider({
  children,
  store,
}: {
  children: ReactNode;
  store?: SessionStore;
}) {
  const sessionStore = useMemo(() => store ?? createSessionStore(window.localStorage), [store]);
  const [session, setSession] = useState<StoredSession | null>(() => sessionStore.get());
  const sessionRef = useRef<StoredSession | null>(session);

  const client = useMemo(
    () => createDefaultApiClient(() => sessionRef.current?.accessToken ?? null),
    [],
  );

  const persist = useCallback(
    (next: StoredSession | null) => {
      sessionRef.current = next;
      setSession(next);
      if (next) sessionStore.set(next);
      else sessionStore.clear();
    },
    [sessionStore],
  );

  const refreshSession = useCallback(async () => {
    const current = sessionRef.current;
    if (!current?.refreshToken) {
      persist(null);
      return;
    }
    try {
      persist(toStored(await client.refresh(current.refreshToken)));
    } catch {
      persist(null);
    }
  }, [client, persist]);

  useEffect(() => {
    if (!session) return;
    const untilExpiry = session.expiresAt - Date.now();
    if (session.refreshToken) {
      const delay = Math.max(0, untilExpiry - REFRESH_MARGIN_MS);
      const timer = window.setTimeout(() => void refreshSession(), delay);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => persist(null), Math.max(0, untilExpiry));
    return () => window.clearTimeout(timer);
  }, [session, refreshSession, persist]);

  useEffect(() => {
    const onFocus = () => {
      const current = sessionRef.current;
      if (!current) return;
      if (current.expiresAt <= Date.now()) void refreshSession();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onFocus();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshSession]);

  const signInDev = useCallback(
    async (sub: string) => {
      const result = await client.devLogin(sub);
      persist({
        accessToken: result.token,
        expiresAt: Date.now() + result.expiresInSeconds * 1000,
      });
    },
    [client, persist],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      persist(toStored(await client.login(email, password)));
    },
    [client, persist],
  );

  const signUp = useCallback(
    async (email: string, password: string) => {
      persist(toStored(await client.register(email, password)));
    },
    [client, persist],
  );

  const signOut = useCallback(() => {
    void client.logout().catch(() => undefined);
    persist(null);
  }, [client, persist]);

  const recover = useCallback(
    async (email: string) => {
      await client.recover(email);
    },
    [client],
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      token: session?.accessToken ?? null,
      status: session ? 'authenticated' : 'anonymous',
      client,
      signInDev,
      signIn,
      signUp,
      signOut,
      recover,
    }),
    [session, client, signInDev, signIn, signUp, signOut, recover],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession используется вне SessionProvider');
  return value;
}
