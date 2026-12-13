'use client';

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
import {
  api,
  onSessionChange,
  refreshSession,
  setAccessToken,
  type AuthResponse,
  type AuthUser,
} from './api';
import { clearOfflineData } from './offline-checks';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  /** Sube con cada login/logout: el chequeo inicial no debe pisar una sesión más nueva. */
  const sessionVersion = useRef(0);

  // Al cargar la app se intenta recuperar la sesión con la cookie httpOnly de refresh.
  useEffect(() => {
    let active = true;
    const version = sessionVersion.current;
    const isCurrent = () => active && version === sessionVersion.current;
    refreshSession()
      .then((res) => {
        if (isCurrent()) setUser(res.user);
      })
      .catch(() => {
        if (isCurrent()) setUser(null);
      })
      .finally(() => {
        if (active) setBootstrapped(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Refresh automático por un 401 en cualquier petición, o sesión vencida/revocada.
  useEffect(() => onSessionChange(setUser), []);
  const login = useCallback(async (email: string, password: string) => {
    const res = await api<AuthResponse>('/auth/login', {
      method: 'POST',
      auth: false,
      json: { email, password },
    });
    sessionVersion.current += 1;
    setAccessToken(res.accessToken);
    setUser(res.user);
    setBootstrapped(true);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api<null>('/auth/logout', { method: 'POST', auth: false });
    } catch {
      // Aunque falle la red, la sesión local se cierra igual.
    }
    void clearOfflineData();
    sessionVersion.current += 1;
    setAccessToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const me = await api<AuthUser>('/auth/me');
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const status: AuthStatus = !bootstrapped ? 'loading' : user ? 'authenticated' : 'unauthenticated';

  const value = useMemo<AuthContextValue>(
    () => ({ user, status, isLoading: status === 'loading', login, logout, refreshUser }),
    [user, status, login, logout, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe utilizarse dentro de un <AuthProvider>');
  return ctx;
}
