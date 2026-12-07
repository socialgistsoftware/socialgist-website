import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { loginRequest, logoutRequest, signupRequest } from '../lib/api';
import { clearSession, getSession, setSession, subscribeSession } from '../lib/session';
import type { Session } from '../lib/types';

interface AuthContextValue {
  session: Session | null;
  user: Session['user'] | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  signup: (input: {
    name: string;
    username: string;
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

  useEffect(() => subscribeSession(setSessionState), []);

  const login = useCallback(async (identifier: string, password: string) => {
    setLoading(true);
    try {
      const next = await loginRequest(identifier, password);
      setSession(next);
    } finally {
      setLoading(false);
    }
  }, []);

  const signup = useCallback<AuthContextValue['signup']>(async (input) => {
    setLoading(true);
    try {
      const next = await signupRequest(input);
      setSession(next);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await logoutRequest();
    clearSession();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      login,
      signup,
      logout,
    }),
    [session, loading, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
