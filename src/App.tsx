/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy } from 'react';
import { AuthProvider, PROTECTED_ROUTES, useAuth } from './context/AuthContext.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { SignupPage } from './pages/SignupPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage.tsx').then((m) => ({ default: m.DashboardPage }))
);
const AutomaticTrackingPage = lazy(() =>
  import('./pages/AutomaticTrackingPage.tsx').then((m) => ({ default: m.AutomaticTrackingPage }))
);
const InvestmentsPage = lazy(() =>
  import('./pages/InvestmentsPage.tsx').then((m) => ({ default: m.InvestmentsPage }))
);
const LoansPage = lazy(() =>
  import('./pages/LoansPage.tsx').then((m) => ({ default: m.LoansPage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage.tsx').then((m) => ({ default: m.AnalyticsPage }))
);
const GoalsPage = lazy(() =>
  import('./pages/GoalsPage.tsx').then((m) => ({ default: m.GoalsPage }))
);
const InsightsPage = lazy(() =>
  import('./pages/InsightsPage.tsx').then((m) => ({ default: m.InsightsPage }))
);
const ProfilePage = lazy(() =>
  import('./pages/ProfilePage.tsx').then((m) => ({ default: m.ProfilePage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage.tsx').then((m) => ({ default: m.SettingsPage }))
);
const SecurityPage = lazy(() =>
  import('./pages/SecurityPage.tsx').then((m) => ({ default: m.SecurityPage }))
);
const LegalPage = lazy(() =>
  import('./pages/LegalPage.tsx').then((m) => ({ default: m.LegalPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2]">
      <div className="text-center space-y-2">
        <p className="font-display text-xl font-bold">ArthaRise</p>
        <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Loading workspace...</p>
      </div>
    </div>
  );
}

function ArthaRiseRouter() {
  const { route, loading, user } = useAuth();

  if (loading && PROTECTED_ROUTES.has(route)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F6F2] dark:bg-[#0B1712] text-[#10231C] dark:text-[#F3F6F2]">
        <div className="text-center space-y-2">
          <p className="font-display text-xl font-bold">ArthaRise</p>
          <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Verifying secure session...</p>
        </div>
      </div>
    );
  }

  if (!user && PROTECTED_ROUTES.has(route)) {
    return <LoginPage />;
  }

  let view: React.ReactNode;
  switch (route) {
    case '/':
      view = <LandingPage />;
      break;
    case '/signup':
      view = <SignupPage />;
      break;
    case '/login':
      view = <LoginPage />;
      break;
    case '/dashboard':
      view = <DashboardPage />;
      break;
    case '/auto-tracking':
      view = <AutomaticTrackingPage />;
      break;
    case '/investments':
      view = <InvestmentsPage />;
      break;
    case '/loans':
      view = <LoansPage />;
      break;
    case '/analytics':
      view = <AnalyticsPage />;
      break;
    case '/goals':
      view = <GoalsPage />;
      break;
    case '/insights':
      view = <InsightsPage />;
      break;
    case '/profile':
      view = <ProfilePage />;
      break;
    case '/settings':
      view = <SettingsPage />;
      break;
    case '/security':
      view = <SecurityPage />;
      break;
    case '/privacy':
      view = <LegalPage doc="privacy" />;
      break;
    case '/terms':
      view = <LegalPage doc="terms" />;
      break;
    case '/disclaimer':
      view = <LegalPage doc="disclaimer" />;
      break;
    default:
      view = <LandingPage />;
  }

  return <Suspense fallback={<RouteLoadingFallback />}>{view}</Suspense>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ArthaRiseRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
