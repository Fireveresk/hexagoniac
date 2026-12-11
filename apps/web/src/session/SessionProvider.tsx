import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';

import { type ApiClient, createDefaultApiClient } from '../api/client';
import { createTokenStore, type TokenStore } from './storage';

export interface SessionContextValue {
  readonly token: string | null;
  readonly status: 'anonymous' | 'authenticated';
  readonly client: ApiClient;
  signInDev(sub: string): Promise<void>;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string): Promise<void>;
  signOut(): void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children, store }: { children: ReactNode; store?: TokenStore }) {
  const tokenStore = useMemo(() => store ?? createTokenStore(window.localStorage), [store]);
  const [token, setToken] = useState<string | null>(() => tokenStore.get());
  const tokenRef = useRef<string | null>(token);

  const client = useMemo(() => createDefaultApiClient(() => tokenRef.current), []);

  const persist = useCallback(
    (next: string | null) => {
      tokenRef.current = next;
      setToken(next);
      if (next) tokenStore.set(next);
      else tokenStore.clear();
    },
    [tokenStore],
  );

  const signInDev = useCallback(
    async (sub: string) => {
      const result = await client.devLogin(sub);
      persist(result.token);
    },
    [client, persist],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      const result = await client.login(email, password);
      persist(result.accessToken);
    },
    [client, persist],
  );

  const signUp = useCallback(
    async (email: string, password: string) => {
      const result = await client.register(email, password);
      persist(result.accessToken);
    },
    [client, persist],
  );

  const signOut = useCallback(() => persist(null), [persist]);

  const value = useMemo<SessionContextValue>(
    () => ({
      token,
      status: token ? 'authenticated' : 'anonymous',
      client,
      signInDev,
      signIn,
      signUp,
      signOut,
    }),
    [token, client, signInDev, signIn, signUp, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession используется вне SessionProvider');
  return value;
}
