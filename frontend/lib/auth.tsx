"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { api, clearStoredAuth, getStoredUser, getToken, storeAuth } from "@/lib/api";
import type { UserOut } from "@/types";

interface AuthContextValue {
  user: UserOut | null;
  token: string | null;
  ready: boolean;
  isStaff: boolean;
  isAdmin: boolean;
  login: (email: string, password: string) => Promise<UserOut>;
  register: (name: string, email: string, password: string) => Promise<UserOut>;
  logout: () => void;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserOut | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const storedToken = getToken();
    const storedUser = getStoredUser();
    if (storedToken && storedUser) {
      setToken(storedToken);
      setUser(storedUser);
    }
    setReady(true);
    if (storedToken) {
      api
        .me()
        .then((fresh) => {
          setUser(fresh);
          storeAuth(storedToken, fresh);
        })
        .catch(() => {
          clearStoredAuth();
          setUser(null);
          setToken(null);
        });
    }
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await api.login(email, password);
    storeAuth(result.access_token, result.user);
    setToken(result.access_token);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const result = await api.register(name, email, password);
    storeAuth(result.access_token, result.user);
    setToken(result.access_token);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(() => {
    clearStoredAuth();
    setToken(null);
    setUser(null);
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) return;
    try {
      const fresh = await api.me();
      setUser(fresh);
      const t = getToken();
      if (t) storeAuth(t, fresh);
    } catch {
      clearStoredAuth();
      setUser(null);
      setToken(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      ready,
      isStaff: user?.role.name === "reviewer" || user?.role.name === "admin",
      isAdmin: user?.role.name === "admin",
      login,
      register,
      logout,
      refresh,
    }),
    [user, token, ready, login, register, logout, refresh]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
