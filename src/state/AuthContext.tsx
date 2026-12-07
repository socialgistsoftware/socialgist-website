import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Capacitor } from '@capacitor/core';
import { loginRequest, logoutRequest, refreshSession, signupRequest } from '../lib/api';
import { clearOwner } from '../lib/localdb';
import {
  clearSession,
  getSession,
  setSession,
  subscribeSession,
  updateUser,
} from '../lib/session';
import type { Session } from '../lib/types';

interface AuthContextValue {
  session: Session | null;
  user: Session['user'] | null;
  loading: boolean;
  /** False while the persisted session is being validated on cold start. */
  ready: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  signup: (input: {
    name: string;
    username?: string;
    email?: string;
    phone?: string;
    password: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<Session | null>(() => getSession());
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const lastRefresh = useRef(0);

  useEffect(() => subscribeSession(setSessionState), []);

  // Cold start: silently rotate the stored refresh token so a returning user
  // lands straight in their chats. An offline start keeps the cached session.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (getSession()) {
        const result = await refreshSession();
        lastRefresh.current = Date.now();
        if (!cancelled && result === 'expired') clearSession();
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Native apps stay alive for days. Refresh when the app returns to the
  // foreground (throttled) so the 15-minute access token is never stale.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let remove: (() => void) | undefined;
    let disposed = false;

    void (async () => {
      try {
        const { App } = await import('@capacitor/app');
        const handle = await App.addListener('appStateChange', ({ isActive }) => {
          if (!isActive || !getSession()) return;
          if (Date.now() - lastRefresh.current < 5 * 60_000) return;
          lastRefresh.current = Date.now();
          void refreshSession();
        });
        if (disposed) void handle.remove();
        else remove = () => void handle.remove();
      } catch {
        /* browser or plugin unavailable */
      }
    })();

    return () => {
      disposed = true;
      remove?.();
    };
  }, []);

  const login = useCallback(async (identifier: string, password: string) => {
    setLoading(true);
    try {
      const next = await loginRequest(identifier, password);
      setSession(next);
      lastRefresh.current = Date.now();
    } finally {
      setLoading(false);
    }
  }, []);

  const signup = useCallback<AuthContextValue['signup']>(async (input) => {
    setLoading(true);
    try {
      const next = await signupRequest(input);
      setSession(next);
      lastRefresh.current = Date.now();
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    const userId = getSession()?.user.id;
    await logoutRequest();
    clearSession();
    if (userId) void clearOwner(userId);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      ready,
      login,
      signup,
      logout,
    }),
    [session, loading, ready, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** Keeps the cached user row in sync after a profile edit. */
export function patchSessionUser(user: Session['user']): void {
  updateUser(user);
}
