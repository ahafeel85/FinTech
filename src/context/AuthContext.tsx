import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import type { AppNotification, AuthUser, ThemeMode } from '../lib/types.ts';

export type AppRoute =
  | '/'
  | '/signup'
  | '/login'
  | '/dashboard'
  | '/auto-tracking'
  | '/investments'
  | '/loans'
  | '/analytics'
  | '/goals'
  | '/insights'
  | '/profile'
  | '/settings'
  | '/security'
  | '/privacy'
  | '/terms'
  | '/disclaimer';

const KNOWN_ROUTES = new Set<AppRoute>([
  '/',
  '/signup',
  '/login',
  '/dashboard',
  '/auto-tracking',
  '/investments',
  '/loans',
  '/analytics',
  '/goals',
  '/insights',
  '/profile',
  '/settings',
  '/security',
  '/privacy',
  '/terms',
  '/disclaimer',
]);

export const PROTECTED_ROUTES = new Set<AppRoute>([
  '/dashboard',
  '/auto-tracking',
  '/analytics',
  '/goals',
  '/insights',
  '/profile',
  '/settings',
  '/security',
]);

function normalizeRoute(pathname: string): AppRoute {
  if (KNOWN_ROUTES.has(pathname as AppRoute)) {
    return pathname as AppRoute;
  }
  return '/';
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  theme: ThemeMode;
  route: AppRoute;
  verificationNotice: string | null;
  ledgerVersion: number;
  notifications: AppNotification[];
  unreadNotifications: number;
  setVerificationNotice: (msg: string | null) => void;
  bumpLedgerVersion: () => void;
  refreshNotifications: () => Promise<void>;
  markNotificationsRead: (notificationId?: string) => Promise<void>;
  navigate: (to: AppRoute) => void;
  setUser: (user: AuthUser | null) => void;
  refreshSession: () => Promise<void>;
  toggleTheme: () => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? normalizeRoute(window.location.pathname) : '/'
  );
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const [ledgerVersion, setLedgerVersion] = useState(0);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const applyThemeToDom = useCallback((mode: ThemeMode) => {
    setTheme(mode);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', mode === 'dark');
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await api.getNotifications();
      setNotifications(res.notifications);
      setUnreadNotifications(res.unreadCount);
    } catch {
      // ignore if unauthenticated or offline
    }
  }, []);

  const bumpLedgerVersion = useCallback(() => {
    setLedgerVersion((v) => v + 1);
    void refreshNotifications();
  }, [refreshNotifications]);

  const markNotificationsRead = useCallback(async (notificationId?: string) => {
    try {
      await api.markNotificationsRead(notificationId);
      if (notificationId) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
        );
        setUnreadNotifications((prev) => Math.max(0, prev - 1));
      } else {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        setUnreadNotifications(0);
      }
    } catch {
      // ignore
    }
  }, []);

  const setUser = useCallback(
    (nextUser: AuthUser | null) => {
      setUserState(nextUser);
      if (nextUser?.theme) {
        applyThemeToDom(nextUser.theme);
      }
      if (nextUser) {
        void refreshNotifications();
      } else {
        setNotifications([]);
        setUnreadNotifications(0);
      }
    },
    [applyThemeToDom, refreshNotifications]
  );

  const navigate = useCallback((to: AppRoute) => {
    setRoute(to);
    if (typeof window !== 'undefined' && window.location.pathname !== to) {
      window.history.pushState({}, '', to);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const { user: sessionUser } = await api.getSession();
      setUserState(sessionUser);
      if (sessionUser?.theme) {
        applyThemeToDom(sessionUser.theme);
      }
      if (sessionUser) {
        void refreshNotifications();
      }
    } catch {
      setUserState(null);
    } finally {
      setLoading(false);
    }
  }, [applyThemeToDom, refreshNotifications]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(normalizeRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Redirect unauthenticated users away from protected routes once session resolves
  useEffect(() => {
    if (!loading && !user && PROTECTED_ROUTES.has(route)) {
      navigate('/login');
    }
  }, [loading, user, route, navigate]);

  const setThemeMode = useCallback(
    async (nextMode: ThemeMode) => {
      applyThemeToDom(nextMode);
      if (user) {
        try {
          const { user: updated } = await api.updatePreferences({ theme: nextMode });
          setUserState(updated);
        } catch {
          // Theme remains applied visually even if offline
        }
      }
    },
    [applyThemeToDom, user]
  );

  const toggleTheme = useCallback(async () => {
    const nextMode: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    await setThemeMode(nextMode);
  }, [theme, setThemeMode]);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUserState(null);
      setNotifications([]);
      setUnreadNotifications(0);
      setVerificationNotice(null);
      navigate('/');
    }
  }, [navigate]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        theme,
        route,
        verificationNotice,
        ledgerVersion,
        notifications,
        unreadNotifications,
        setVerificationNotice,
        bumpLedgerVersion,
        refreshNotifications,
        markNotificationsRead,
        navigate,
        setUser,
        refreshSession,
        toggleTheme,
        setThemeMode,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
