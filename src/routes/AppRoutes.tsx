import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { getHomePathForRole, useAuth } from '../auth/AuthContext';
import { ProtectedRoute } from '../auth/ProtectedRoute';
import { DashboardLayout } from '../components/layout/DashboardLayout';
import { LoginPage } from '../features/auth/LoginPage';
import { ForgotPasswordPage } from '../features/auth/ForgotPasswordPage';
import { ProfilePage } from '../features/auth/ProfilePage';
import { NotFoundPage, UnauthorizedPage } from '../features/auth/FallbackPages';
import { PrincipalDashboardPage } from '../features/admin/PrincipalDashboardPage';
import { AcademicClassesPage } from '../features/admin/AcademicClassesPage';
import { SubjectsPage } from '../features/admin/SubjectsPage';
import { TeacherAssignmentsPage } from '../features/admin/TeacherAssignmentsPage';
import { PeopleManagementPage } from '../features/admin/PeopleManagementPage';
import { AdminAnnouncementsPage } from '../features/admin/AdminAnnouncementsPage';
import { AttendanceReportsPage } from '../features/admin/AttendanceReportsPage';
import { ClassPeriodsPage } from '../features/admin/ClassPeriodsPage';
import { AdminMarkAttendancePage } from '../features/admin/AdminMarkAttendancePage';
import { TeacherDashboardPage } from '../features/teacher/TeacherDashboardPage';
import { MarkAttendancePage } from '../features/teacher/MarkAttendancePage';
import { TeacherClassPeriodsPage } from '../features/teacher/TeacherClassPeriodsPage';
import { TeacherPeriodAttendancePage } from '../features/teacher/TeacherPeriodAttendancePage';
import { TeacherLeaveRequestsPage } from '../features/teacher/TeacherLeaveRequestsPage';
import { TeacherAnnouncementsPage } from '../features/teacher/TeacherAnnouncementsPage';
import { ParentAttendancePage } from '../features/parent/ParentAttendancePage';
import { ParentAnnouncementsPage } from '../features/parent/ParentAnnouncementsPage';
import { ParentLeaveRequestsPage } from '../features/parent/ParentLeaveRequestsPage';
import { GoogleDrivePage } from '../features/shared/GoogleDrivePage';
import { StudentAnalyticsPage } from '../features/shared/StudentAnalyticsPage';
import { AdmissionDashboardPage } from '../features/admin/AdmissionDashboardPage';
import PublicWebsite from '../website/PublicWebsite';

function RootRedirect() {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={getHomePathForRole(user.role)} replace />;
}

function AttendancePortalRedirect() {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role === 'teacher') {
    return <Navigate to="/teacher/dashboard" replace />;
  }
  if (user.role === 'admin') {
    return <Navigate to="/admin/reports" replace />;
  }
  return <Navigate to="/unauthorized" replace />;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<PublicWebsite />} />
      <Route path="/user" element={<RootRedirect />} />
      <Route path="/admin" element={<Navigate to="/user" replace />} />
      <Route path="/attendance" element={<AttendancePortalRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<Navigate to="/login" replace />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />

      {/* Principal / Admin Portal */}
      <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
        <Route path="/admin/admissions-hub" element={<AdmissionDashboardPage />} />
        <Route element={<DashboardLayout />}>
          <Route path="/admin/dashboard" element={<PrincipalDashboardPage />} />
          <Route path="/admin/classes" element={<AcademicClassesPage />} />
          <Route path="/admin/subjects" element={<SubjectsPage />} />
          <Route path="/admin/assignments" element={<TeacherAssignmentsPage />} />
          <Route path="/admin/users" element={<PeopleManagementPage />} />
          <Route path="/admin/announcements" element={<AdminAnnouncementsPage />} />
          <Route path="/admin/class-periods" element={<ClassPeriodsPage />} />
          <Route path="/admin/reports" element={<AttendanceReportsPage />} />
          <Route path="/admin/student-analytics" element={<StudentAnalyticsPage />} />
          <Route path="/admin/mark-attendance" element={<AdminMarkAttendancePage />} />
        </Route>
      </Route>

      {/* Teacher Portal */}
      <Route element={<ProtectedRoute allowedRoles={['teacher']} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/teacher/dashboard" element={<TeacherDashboardPage />} />
          <Route path="/teacher/periods" element={<TeacherClassPeriodsPage />} />
          <Route
            path="/teacher/periods/:periodId/attendance"
            element={<TeacherPeriodAttendancePage />}
          />
          <Route path="/teacher/attendance/:sectionId" element={<MarkAttendancePage />} />
          <Route path="/teacher/leave-requests" element={<TeacherLeaveRequestsPage />} />
          <Route path="/teacher/student-analytics" element={<StudentAnalyticsPage />} />
          <Route path="/teacher/announcements" element={<TeacherAnnouncementsPage />} />
        </Route>
      </Route>

      {/* Parent Web Companion */}
      <Route element={<ProtectedRoute allowedRoles={['parent']} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/parent/dashboard" element={<ParentAttendancePage />} />
          <Route path="/parent/attendance" element={<ParentAttendancePage />} />
          <Route path="/parent/announcements" element={<ParentAnnouncementsPage />} />
          <Route path="/parent/leave-requests" element={<ParentLeaveRequestsPage />} />
        </Route>
      </Route>

      {/* Shared Authenticated Profile & Google Drive */}
      <Route element={<ProtectedRoute allowedRoles={['admin', 'teacher', 'parent']} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/drive" element={<GoogleDrivePage />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
