import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Calculator,
  CheckCheck,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  Settings,
  Sparkles,
  Target,
  User,
  X,
} from 'lucide-react';
import { useAuth, type AppRoute } from '../../context/AuthContext.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';

interface NavItem {
  label: string;
  route: AppRoute;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { label: 'Dashboard', route: '/dashboard', icon: LayoutDashboard },
  { label: 'Automatic Tracking', route: '/auto-tracking', icon: RefreshCw },
  { label: 'SIP Calculator', route: '/investments', icon: Calculator },
  { label: 'Loan EMI', route: '/loans', icon: Landmark },
  { label: 'Spending Analytics', route: '/analytics', icon: BarChart3 },
  { label: 'Financial Goals', route: '/goals', icon: Target },
  { label: 'AI Insights', route: '/insights', icon: Sparkles },
];

const ACCOUNT_NAV: NavItem[] = [
  { label: 'Profile', route: '/profile', icon: User },
  { label: 'Account Settings', route: '/settings', icon: Settings },
  { label: 'Privacy & Security', route: '/security', icon: Lock },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const {
    user,
    route,
    navigate,
    logout,
    notifications,
    unreadNotifications,
    markNotificationsRead,
  } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const handleNav = (to: AppRoute) => {
    setDrawerOpen(false);
    setNotifOpen(false);
    navigate(to);
  };

  const renderNavList = (items: NavItem[]) => (
    <div className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon;
        const active = route === item.route;
        return (
          <button
            key={item.route}
            type="button"
            onClick={() => handleNav(item.route)}
            aria-current={active ? 'page' : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[40px] rounded-lg text-sm font-medium transition-colors cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E7C66] ${
              active
                ? 'bg-[#0E7C66] text-white'
                : 'text-[#10231C]/80 dark:text-[#F3F6F2]/80 hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/8'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2] transition-colors">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[#10231C]/10 dark:border-[#F3F6F2]/10 bg-white dark:bg-[#14251D]">
        <div className="h-16 px-6 flex items-center border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="font-display text-xl font-bold tracking-tight text-[#10231C] dark:text-[#F3F6F2] whitespace-nowrap cursor-pointer"
          >
            ArthaRise
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-6">
          <nav aria-label="Workspace navigation">
            <p className="px-3 mb-2 text-xs font-medium text-[#10231C]/55 dark:text-[#F3F6F2]/55">
              Finance Workspace
            </p>
            {renderNavList(PRIMARY_NAV)}
          </nav>

          <nav aria-label="Account navigation">
            <p className="px-3 mb-2 text-xs font-medium text-[#10231C]/55 dark:text-[#F3F6F2]/55">
              Account & Security
            </p>
            {renderNavList(ACCOUNT_NAV)}
          </nav>
        </div>

        {user && (
          <div className="p-4 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 space-y-3">
            <div className="px-2">
              <p className="text-sm font-semibold truncate">{user.fullName}</p>
              <p className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/60 truncate">
                {user.email}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void logout();
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 min-h-[40px] rounded-lg text-sm font-medium text-[#E4572E] hover:bg-[#E4572E]/10 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-white dark:bg-[#14251D] h-full flex flex-col border-r border-[#10231C]/10 dark:border-[#F3F6F2]/10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10">
              <span className="font-display text-lg font-bold">ArthaRise</span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close workspace menu"
                className="p-2 rounded-lg hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-6">
              {renderNavList(PRIMARY_NAV)}
              {renderNavList(ACCOUNT_NAV)}
            </div>
            {user && (
              <div className="p-4 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10">
                <button
                  type="button"
                  onClick={() => {
                    void logout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-[#E4572E] hover:bg-[#E4572E]/10"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 flex items-center justify-between gap-4 bg-[#F3F6F2]/95 dark:bg-[#0B1712]/95 backdrop-blur-sm border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open workspace navigation"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight truncate">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 relative">
            {actions}
            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((prev) => !prev)}
                  aria-label="Open notifications"
                  aria-expanded={notifOpen}
                  className="inline-flex items-center gap-1.5 px-2.5 h-10 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-white dark:bg-[#14251D] text-xs font-medium hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/10 transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {unreadNotifications > 0 && (
                    <span className="font-mono tabular-nums text-[#E4572E] font-semibold">
                      {unreadNotifications}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    role="dialog"
                    aria-label="Notifications"
                    className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-white dark:bg-[#14251D] shadow-lg p-4 space-y-3 z-50"
                  >
                    <div className="flex items-center justify-between border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 pb-2.5">
                      <span className="text-sm font-semibold">Alerts & Notifications</span>
                      {unreadNotifications > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            void markNotificationsRead();
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0E7C66] dark:text-[#6EE7B7] hover:underline cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Mark all read</span>
                        </button>
                      )}
                    </div>

                    {notifications.length === 0 ? (
                      <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65 py-4 text-center">
                        No alerts yet. Budget warnings and auto-tracked activity appear here.
                      </p>
                    ) : (
                      <div className="max-h-72 overflow-y-auto divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8">
                        {notifications.slice(0, 12).map((n) => (
                          <div
                            key={n.id}
                            className={`py-2.5 space-y-1 ${n.isRead ? 'opacity-65' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold">{n.title}</p>
                              {!n.isRead && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void markNotificationsRead(n.id);
                                  }}
                                  className="text-[11px] text-[#0E7C66] dark:text-[#6EE7B7] hover:underline shrink-0 cursor-pointer"
                                >
                                  Dismiss
                                </button>
                              )}
                            </div>
                            <p className="text-xs text-[#10231C]/75 dark:text-[#F3F6F2]/75">
                              {n.message}
                            </p>
                            {n.kind === 'review_required' && (
                              <button
                                type="button"
                                onClick={() => handleNav('/auto-tracking')}
                                className="text-[11px] font-medium text-[#0E7C66] dark:text-[#F2B632] hover:underline cursor-pointer"
                              >
                                Review in Automatic Tracking
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-8 py-6 max-w-7xl w-full mx-auto">
          {subtitle && (
            <p className="text-sm text-[#10231C]/70 dark:text-[#F3F6F2]/75 mb-6 max-w-2xl">
              {subtitle}
            </p>
          )}
          {children}
        </main>

        <footer className="px-4 sm:px-8 py-4 border-t border-[#10231C]/8 dark:border-[#F3F6F2]/8 text-[11px] text-[#10231C]/55 dark:text-[#F3F6F2]/55 flex flex-wrap items-center justify-between gap-2 max-w-7xl w-full mx-auto">
          <span>ArthaRise · Educational personal finance workspace (INR ₹)</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/privacy')}
              className="hover:text-[#0E7C66] dark:hover:text-[#F2B632] cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigate('/terms')}
              className="hover:text-[#0E7C66] dark:hover:text-[#F2B632] cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => navigate('/disclaimer')}
              className="hover:text-[#0E7C66] dark:hover:text-[#F2B632] cursor-pointer"
            >
              Disclaimer
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
