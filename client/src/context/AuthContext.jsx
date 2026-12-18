import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi } from "../api/endpoints";
import { TOKEN_KEY } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    window.localStorage.removeItem(TOKEN_KEY);
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;
    const token = window.localStorage.getItem(TOKEN_KEY);
    if (!token) {
      setLoading(false);
      return () => { active = false; };
    }

    authApi.me()
      .then((currentUser) => { if (active) setUser(currentUser); })
      .catch(() => {
        if (active) {
          window.localStorage.removeItem(TOKEN_KEY);
          setUser(null);
        }
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, []);

  const login = useCallback(async (credentials) => {
    const result = await authApi.login(credentials);
    window.localStorage.setItem(TOKEN_KEY, result.accessToken);
    setUser(result.user);
    return result.user;
  }, []);

  const register = useCallback(async (details) => {
    await authApi.register(details);
    return login({ email: details.email, password: details.password });
  }, [login]);

  const value = useMemo(() => ({ user, loading, login, register, logout }), [user, loading, login, register, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
