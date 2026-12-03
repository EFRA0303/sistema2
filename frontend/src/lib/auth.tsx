'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api';

export interface Me { id: string; email: string; username?: string | null; fullName: string; phone?: string | null; photoAt?: string | null; role: string; patientId?: string | null; physiotherapistId?: string | null; permissions: Record<string, string[]> }
interface Ctx {
  user: Me | null; loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  can: (module: string, action?: string) => boolean;
}
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!getToken()) { setLoading(false); return; }
    api<Me>('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (identifier: string, password: string) => {
    const r = await api<{ accessToken: string; user: Me }>('/auth/login', { method: 'POST', body: { identifier, password } });
    setToken(r.accessToken); setUser(r.user);
  }, []);
  const logout = useCallback(async () => {
    try { await api('/presence', { method: 'DELETE' }); } catch {}
    try { await api('/auth/logout', { method: 'POST' }); } catch {}
    setToken(null); setUser(null); location.href = '/login';
  }, []);
  const refreshUser = useCallback(async () => { try { setUser(await api<Me>('/auth/me')); } catch {} }, []);
  const can = useCallback((m: string, a = 'view') => !!user?.permissions?.[m]?.includes(a), [user]);

  return <AuthCtx.Provider value={{ user, loading, login, logout, refreshUser, can }}>{children}</AuthCtx.Provider>;
}
