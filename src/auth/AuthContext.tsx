import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  clearStoredSession,
  getStoredToken,
  getStoredUserJson,
  registerAuthHandlers,
  setStoredSession,
  updateStoredUserJson,
} from '../api/axios';
import {
  authApi,
  type LoginPayload,
  type UpdateProfilePayload,
} from '../api/auth.api';
import { clearGoogleDriveAccessToken } from '../lib/googleDriveAuth';
import type { User, UserRole } from '../types/school';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<User>;
  hasRole: (roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function getHomePathForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/admin/dashboard';
    case 'teacher':
      return '/teacher/dashboard';
    case 'parent':
      return '/parent/dashboard';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const [user, setUser] = useState<User | null>(() => {
    try {
      const raw = getStoredUserJson();
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [isLoading, setIsLoading] = useState(false);

  const handleForceLogout = useCallback(() => {
    clearStoredSession();
    clearGoogleDriveAccessToken();
    setToken(null);
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  useEffect(() => {
    registerAuthHandlers({
      onUnauthorized: handleForceLogout,
      onForbidden: () => navigate('/unauthorized', { replace: true }),
    });
  }, [handleForceLogout, navigate]);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    if (!getStoredToken()) return null;
    setIsLoading(true);
    try {
      const freshUser = await authApi.me();
      setUser(freshUser);
      updateStoredUserJson(JSON.stringify(freshUser));
      return freshUser;
    } catch {
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getStoredToken()) {
      void refreshUser();
    }
  }, [refreshUser]);

  const login = useCallback(async (payload: LoginPayload): Promise<User> => {
    const res = await authApi.login(payload);
    setStoredSession(res.token, JSON.stringify(res.user), Boolean(payload.remember));
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await authApi.logout();
    clearStoredSession();
    clearGoogleDriveAccessToken();
    setToken(null);
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const updateProfile = useCallback(
    async (payload: UpdateProfilePayload): Promise<User> => {
      if (!user) throw new Error('Not authenticated');
      const updated = await authApi.updateProfile(user.id, payload);
      setUser(updated);
      updateStoredUserJson(JSON.stringify(updated));
      return updated;
    },
    [user]
  );

  const hasRole = useCallback(
    (roles: UserRole[]) => {
      if (!user) return false;
      return roles.includes(user.role);
    },
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(user && token),
      isLoading,
      login,
      logout,
      refreshUser,
      updateProfile,
      hasRole,
    }),
    [user, token, isLoading, login, logout, refreshUser, updateProfile, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
