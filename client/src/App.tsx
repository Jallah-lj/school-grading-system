import { Navigate, Route, Routes } from 'react-router-dom';

import { AppLayout } from './components/layout/AppLayout';
import { Spinner } from './components/ui';
import { useAuth } from './lib/auth';
import Administration from './pages/Administration';
import Analytics from './pages/Analytics';
import Announcements from './pages/Announcements';
import Approvals from './pages/Approvals';
import AuditLogs from './pages/AuditLogs';
import Dashboard from './pages/Dashboard';
import ForgotPassword from './pages/ForgotPassword';
import GradeEntry from './pages/GradeEntry';
import Legal from './pages/Legal';
import Login from './pages/Login';
import MyGrades from './pages/MyGrades';
import MyProfile from './pages/MyProfile';
import NotFound from './pages/NotFound';
import Parents from './pages/Parents';
import Questions from './pages/Questions';
import ReportCards from './pages/ReportCards';
import StudentProfile from './pages/StudentProfile';
import Students from './pages/Students';
import TeacherProfile from './pages/TeacherProfile';
import Teachers from './pages/Teachers';
import VerifyReportCard from './pages/VerifyReportCard';

import type { ReactNode } from 'react';

import type { Role } from './lib/types';

function Splash() {
  return (
    <div
      role="status"
      className="flex min-h-dvh items-center justify-center gap-3 text-sm text-stone-600 dark:text-stone-400"
    >
      <Spinner className="text-brand-700 dark:text-brand-300" />
      Loading your portal…
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

/**
 * The sidebar calls this feature “Announcements”. Older links and bookmarks may
 * use /announcements or /broadcast, so both URLs point at the same protected
 * page and a deep link never falls through to the catch-all route.
 */
function AdminAnnouncementsRoute() {
  return (
    <RequireRole roles={['ADMIN']}>
      <Announcements />
    </RequireRole>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      {/* Older links. Resetting now happens on one page. */}
      <Route path="/reset-password-code" element={<Navigate to="/forgot-password" replace />} />
      <Route path="/reset-password" element={<Navigate to="/forgot-password" replace />} />
      <Route path="/terms" element={<Legal />} />
      <Route path="/privacy" element={<Legal />} />
      <Route path="/verify/:code" element={<VerifyReportCard />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Dashboard />} />
        <Route
          path="/students"
          element={
            <RequireRole roles={['ADMIN', 'TEACHER']}>
              <Students />
            </RequireRole>
          }
        />
        <Route
          path="/students/:id"
          element={
            <RequireRole roles={['ADMIN', 'TEACHER']}>
              <StudentProfile />
            </RequireRole>
          }
        />
        <Route
          path="/teachers"
          element={
            <RequireRole roles={['ADMIN']}>
              <Teachers />
            </RequireRole>
          }
        />
        <Route
          path="/teachers/:id"
          element={
            <RequireRole roles={['ADMIN']}>
              <TeacherProfile />
            </RequireRole>
          }
        />
        <Route
          path="/parents"
          element={
            <RequireRole roles={['ADMIN']}>
              <Parents />
            </RequireRole>
          }
        />
        <Route
          path="/my-profile"
          element={
            <RequireRole roles={['TEACHER', 'STUDENT']}>
              <MyProfile />
            </RequireRole>
          }
        />
        <Route
          path="/grade-entry"
          element={
            <RequireRole roles={['TEACHER', 'ADMIN']}>
              <GradeEntry />
            </RequireRole>
          }
        />
        <Route
          path="/questions"
          element={
            <RequireRole roles={['TEACHER', 'ADMIN']}>
              <Questions />
            </RequireRole>
          }
        />
        <Route
          path="/approvals"
          element={
            <RequireRole roles={['ADMIN']}>
              <Approvals />
            </RequireRole>
          }
        />
        <Route
          path="/grades"
          element={
            <RequireRole roles={['STUDENT', 'PARENT']}>
              <MyGrades />
            </RequireRole>
          }
        />
        <Route path="/report-cards" element={<ReportCards />} />
        <Route
          path="/analytics"
          element={
            <RequireRole roles={['ADMIN', 'TEACHER']}>
              <Analytics />
            </RequireRole>
          }
        />
        <Route
          path="/audit-logs"
          element={
            <RequireRole roles={['ADMIN']}>
              <AuditLogs />
            </RequireRole>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireRole roles={['ADMIN']}>
              <Administration />
            </RequireRole>
          }
        />
        {/* /broadcast is retained for older bookmarks and notification links. */}
        <Route path="/announcements" element={<AdminAnnouncementsRoute />} />
        <Route path="/broadcast" element={<AdminAnnouncementsRoute />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
