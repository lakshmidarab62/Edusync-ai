import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { api, setActiveUserId, setAuthToken } from '../lib/api';
import {
  hasLocalAccount,
  saveLocalAccount,
  updateLocalAccountProfile,
  verifyLocalAccount,
} from '../lib/localAccountStore';
import type { User } from '../types';

const CACHED_PROFILE_KEY = 'edusync_cached_profile_v1';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isOfflineSession: boolean;
  theme: 'dark' | 'light';
  setTheme: (next: 'dark' | 'light', persist?: boolean) => Promise<void>;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: { name: string; email: string; password: string; major?: string }) => Promise<User>;
  enterOfflineWorkspace: () => User;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (updates: Partial<User>) => Promise<User>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyThemeToDocument(theme: 'dark' | 'light') {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

function saveCachedProfile(profile: User | null) {
  try {
    if (!profile) {
      localStorage.removeItem(CACHED_PROFILE_KEY);
    } else {
      // Only cache non-sensitive display profile fields — never credentials or session tokens
      localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(profile));
    }
  } catch {
    // ignore storage errors
  }
}

function loadCachedProfile(): User | null {
  try {
    const raw = localStorage.getItem(CACHED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    if (parsed && typeof parsed.id === 'string' && typeof parsed.email === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOfflineSession, setIsOfflineSession] = useState(false);
  const [theme, setThemeState] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const applyUser = useCallback((nextUser: User | null, offlineMode = false) => {
    setUser(nextUser);
    // Scope IndexedDB offline study data by stable lowercase email so it persists across server restarts
    setActiveUserId(nextUser ? nextUser.email.trim().toLowerCase() : null);
    setIsOfflineSession(offlineMode);
    if (nextUser) {
      saveCachedProfile(nextUser);
      const nextTheme = nextUser.theme_preference === 'light' ? 'light' : 'dark';
      setThemeState(nextTheme);
      applyThemeToDocument(nextTheme);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    // If browser is already known to be offline, immediately restore cached student profile
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      const cached = loadCachedProfile();
      if (cached) {
        applyUser(cached, true);
      } else {
        applyUser(null, false);
      }
      setLoading(false);
      return;
    }

    try {
      const { data } = await api.get<{ user: User }>('/auth/me', { timeout: 5000 });
      applyUser(data.user, false);
    } catch (err) {
      const isNetworkFailure =
        (axios.isAxiosError(err) && !err.response) ||
        (typeof navigator !== 'undefined' && !navigator.onLine);

      if (isNetworkFailure) {
        const cached = loadCachedProfile();
        if (cached) {
          applyUser(cached, true);
        } else {
          applyUser(null, false);
        }
      } else {
        // Session cookie invalid/expired on server (e.g. after server restart)
        saveCachedProfile(null);
        applyUser(null, false);
      }
    } finally {
      setLoading(false);
    }
  }, [applyUser]);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(
    async (email: string, password: string): Promise<User> => {
      const cleanEmail = email.trim().toLowerCase();
      const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine;

      if (isOnlineNow) {
        try {
          const { data } = await api.post<{ user: User; token: string }>('/auth/login', {
            email: cleanEmail,
            password,
          });
          setAuthToken(data.token);
          await saveLocalAccount(data.user, password);
          applyUser(data.user, false);
          return data.user;
        } catch (err) {
          // If server SQLite was reset on a cloud container restart (401) or unreachable,
          // verify credentials against the student's salted PBKDF2 local browser account vault.
          const localUser = await verifyLocalAccount(cleanEmail, password);
          if (!localUser) {
            throw err;
          }

          // Credentials verified locally! Silently re-sync the server session so Online AI Chat works immediately.
          try {
            const { data } = await api.post<{ user: User; token: string }>('/auth/register', {
              name: localUser.name,
              email: localUser.email,
              password,
              major: localUser.major,
            });
            setAuthToken(data.token);
            const mergedUser: User = {
              ...data.user,
              study_goal: localUser.study_goal,
              daily_goal_minutes: localUser.daily_goal_minutes,
              theme_preference: localUser.theme_preference,
            };
            await saveLocalAccount(mergedUser, password);
            applyUser(mergedUser, false);
            return mergedUser;
          } catch {
            // Even if server sync fails, enter offline workspace cleanly
            applyUser(localUser, true);
            return localUser;
          }
        }
      }

      // Offline login verified strictly via Web Crypto PBKDF2 in IndexedDB
      const localUser = await verifyLocalAccount(cleanEmail, password);
      if (!localUser) {
        throw new Error('Invalid email or password. Please check your credentials.');
      }
      applyUser(localUser, true);
      return localUser;
    },
    [applyUser]
  );

  const register = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      major?: string;
    }): Promise<User> => {
      const cleanEmail = payload.email.trim().toLowerCase();
      const cleanName = payload.name.trim();
      const cleanMajor = payload.major?.trim() || 'Computer Science';
      const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine;

      if (isOnlineNow) {
        try {
          const { data } = await api.post<{ user: User; token: string }>('/auth/register', {
            ...payload,
            name: cleanName,
            email: cleanEmail,
            major: cleanMajor,
          });
          setAuthToken(data.token);
          await saveLocalAccount(data.user, payload.password);
          applyUser(data.user, false);
          return data.user;
        } catch (err) {
          // If server is unreachable due to network outage, register locally in browser vault
          const isNetworkErr = axios.isAxiosError(err) && !err.response;
          if (!isNetworkErr) {
            throw err;
          }
        }
      }

      if (await hasLocalAccount(cleanEmail)) {
        throw new Error('An account with this email already exists on this device. Please sign in.');
      }

      const localUser: User = {
        id: `usr_local_${Date.now()}`,
        name: cleanName,
        email: cleanEmail,
        major: cleanMajor,
        study_goal: 'Master core concepts and achieve 90%+ on exams',
        daily_goal_minutes: 60,
        theme_preference: theme,
        created_at: new Date().toISOString(),
      };
      await saveLocalAccount(localUser, payload.password);
      applyUser(localUser, true);
      return localUser;
    },
    [applyUser, theme]
  );

  const enterOfflineWorkspace = useCallback((): User => {
    const existing = loadCachedProfile();
    if (existing) {
      applyUser(existing, true);
      return existing;
    }
    const localStudent: User = {
      id: 'local_offline_student',
      name: 'Offline Student',
      email: 'offline@edusync.local',
      major: 'Independent Study',
      study_goal: 'Master PDF notes, quizzes, and flashcards offline',
      daily_goal_minutes: 60,
      theme_preference: theme,
      created_at: new Date().toISOString(),
    };
    applyUser(localStudent, true);
    return localStudent;
  }, [applyUser, theme]);

  const logout = useCallback(async () => {
    if (typeof navigator === 'undefined' || navigator.onLine) {
      try {
        await api.post('/auth/logout');
      } catch {
        // Clear local state regardless
      }
    }
    setAuthToken(null);
    saveCachedProfile(null);
    applyUser(null, false);
  }, [applyUser]);

  const updateProfile = useCallback(
    async (updates: Partial<User>): Promise<User> => {
      if (isOfflineSession || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        const merged: User = {
          ...(user as User),
          ...updates,
        };
        await updateLocalAccountProfile(merged);
        applyUser(merged, true);
        return merged;
      }
      const { data } = await api.patch<{ user: User }>('/auth/profile', updates);
      await updateLocalAccountProfile(data.user);
      applyUser(data.user, false);
      return data.user;
    },
    [applyUser, isOfflineSession, user]
  );

  const setTheme = useCallback(
    async (next: 'dark' | 'light', persist = true) => {
      setThemeState(next);
      applyThemeToDocument(next);
      if (persist && user) {
        const updatedLocal: User = { ...user, theme_preference: next };
        saveCachedProfile(updatedLocal);
        setUser(updatedLocal);
        void updateLocalAccountProfile(updatedLocal);
        if (!isOfflineSession && (typeof navigator === 'undefined' || navigator.onLine)) {
          try {
            const { data } = await api.patch<{ user: User }>('/auth/profile', {
              theme_preference: next,
            });
            applyUser(data.user, false);
          } catch {
            // Non-fatal UI theme update
          }
        }
      }
    },
    [applyUser, isOfflineSession, user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isOfflineSession,
        theme,
        setTheme,
        login,
        register,
        enterOfflineWorkspace,
        logout,
        refreshUser,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
