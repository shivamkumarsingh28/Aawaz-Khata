import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { getToken } from "../api/client";
import type { User } from "../api/schemas";
import type { Lang } from "./appStore";
import { loadUser, saveUser } from "./session";

export type AuthState = {
  token: string | null;
  user: User | null;
  login: (token: string, user: User) => void;
  logout: () => void;
};

const AuthContext = createContext<AuthState>({
  token: null,
  user: null,
  login: () => {},
  logout: () => {},
});

export function useAuth(): AuthState {
  return useContext(AuthContext);
}

export type PrefsState = {
  lang: Lang;
  setLang: (l: Lang) => void;
  serverUrl: string;
  setServerUrl: (u: string) => void;
};

const PrefsContext = createContext<PrefsState>({
  lang: "hi",
  setLang: () => {},
  serverUrl: "",
  setServerUrl: () => {},
});

export function usePrefs(): PrefsState {
  return useContext(PrefsContext);
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
      gcTime: 1000 * 60 * 60 * 24,
    },
  },
});

export function AppProviders({
  children,
  initialAuth,
}: {
  children: React.ReactNode;
  /** Optional synchronous seed (tests). When omitted, the saved session is loaded from storage. */
  initialAuth?: { token: string | null; user: User | null };
}) {
  const [token, setToken] = useState<string | null>(initialAuth?.token ?? null);
  const [user, setUser] = useState<User | null>(initialAuth?.user ?? null);
  const [ready, setReady] = useState(initialAuth !== undefined);
  const [lang, setLang] = useState<Lang>("hi");
  const [serverUrl, setServerUrl] = useState("");

  useEffect(() => {
    if (initialAuth !== undefined) return;
    (async () => {
      const [t, u] = await Promise.all([getToken(), loadUser()]);
      setToken(t);
      setUser(t ? u : null);
      setReady(true);
    })();
  }, [initialAuth]);

  const login = useCallback((t: string, u: User) => {
    setToken(t);
    setUser(u);
    void saveUser(u);
  }, []);
  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    void saveUser(null);
  }, []);

  const auth = useMemo(() => ({ token, user, login, logout }), [token, user, login, logout]);
  const prefs = useMemo(
    () => ({ lang, setLang, serverUrl, setServerUrl }),
    [lang, serverUrl],
  );

  if (!ready) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={auth}>
        <PrefsContext.Provider value={prefs}>{children}</PrefsContext.Provider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
