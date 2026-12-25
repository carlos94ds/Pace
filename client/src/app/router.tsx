import { createBrowserRouter } from 'react-router';
import { AuthLayout } from '../features/auth/AuthLayout';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { PublicOnly, RequireAuth, RequireOnboarded } from '../features/auth/guards';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { ResetPasswordPage } from '../features/auth/ResetPasswordPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { ReportPage } from '../features/reports/ReportPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { PrivacyPage } from '../features/legal/PrivacyPage';
import { OnboardingPage } from '../features/plan/OnboardingPage';
import { PlanPage } from '../features/plan/PlanPage';
import { PeriodReportPage } from '../features/reports/PeriodReportPage';
import { NotificationsPage } from '../features/notifications/NotificationsPage';
import { FriendsPage } from '../features/social/FriendsPage';
import { UserProfilePage } from '../features/social/UserProfilePage';
import { CalendarPage } from '../features/training/CalendarPage';
import { HistoryPage } from '../features/training/HistoryPage';
import { WeightPage } from '../features/weight/WeightPage';
import { AppShell } from './AppShell';
import { NotFoundPage } from './NotFoundPage';

export const router = createBrowserRouter([
  {
    element: <PublicOnly />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
          { path: 'forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
    ],
  },
  { path: 'privacy', element: <PrivacyPage /> },
  // Reachable with or without a session: the link comes from an email.
  {
    element: <AuthLayout />,
    children: [{ path: 'reset-password', element: <ResetPasswordPage /> }],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: 'welcome', element: <OnboardingPage /> },
      {
        element: (
          <RequireOnboarded>
            <AppShell />
          </RequireOnboarded>
        ),
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'calendar', element: <CalendarPage /> },
          { path: 'history', element: <HistoryPage /> },
          { path: 'reports', element: <ReportsPage /> },
          { path: 'reports/:weekStart', element: <ReportPage /> },
          { path: 'reports/:period/:start', element: <PeriodReportPage /> },
          { path: 'plan', element: <PlanPage /> },
          { path: 'friends', element: <FriendsPage /> },
          { path: 'u/:username', element: <UserProfilePage /> },
          { path: 'weight', element: <WeightPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
