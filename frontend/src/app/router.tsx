import { Placeholder } from '@/components/PageHeader';
import { createBrowserRouter } from 'react-router';
import { AppShell } from '@/app/AppShell';
import { AppointmentsPage } from '@/features/appointments/AppointmentsPage';
import { DoctorSchedulePage } from '@/features/appointments/DoctorSchedulePage';
import { BookRedirect } from '@/features/appointments/BookRedirect';
import { HomePage } from '@/features/home/HomePage';
import { NotFoundPage } from '@/features/home/NotFoundPage';
import { MyAppointmentsPage } from '@/features/appointments/MyAppointmentsPage';
import { MyOrdersPage } from '@/features/orders/MyOrdersPage';
import { RequireRole } from '@/features/auth/RequireRole';
import { ChangePasswordPage } from '@/features/auth/ChangePasswordPage';
import { ForgotPasswordPage } from '@/features/auth/ForgotPasswordPage';
import { LOGIN_PATH } from '@/features/auth/authContext';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import { AutoRefractorPage } from '@/features/exams/AutoRefractorPage';
import { BillingPage } from '@/features/orders/BillingPage';
import { AdminDashboard } from '@/features/dashboard/AdminDashboard';
import { DoctorDashboard } from '@/features/dashboard/DoctorDashboard';
import { PatientDashboard } from '@/features/dashboard/PatientDashboard';
import { StaffDashboard } from '@/features/dashboard/StaffDashboard';
import { FrameFinderPage } from '@/features/frame-finder/FrameFinderPage';
import { InventoryPage } from '@/features/inventory/InventoryPage';
import { JobOrdersPage } from '@/features/orders/JobOrdersPage';
import { PatientProfilePage } from '@/features/patients/PatientProfilePage';
import { PatientRecordsPage } from '@/features/patients/PatientRecordsPage';
import { RecallsPage } from '@/features/recalls/RecallsPage';
import { MyRecordsPage } from '@/features/exams/MyRecordsPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { AuditLogPage } from '@/features/audit/AuditLogPage';
import { CompaniesPage } from '@/features/companies/CompaniesPage';
import { BranchesPage } from '@/features/branches/BranchesPage';
import { DoctorHoursPage } from '@/features/schedules/DoctorHoursPage';
import { RevenueReportPage } from '@/features/reports/RevenueReportPage';
import { UsersPage } from '@/features/users/UsersPage';
import { SettingsPage } from '@/features/settings/SettingsPage';

// Pages every signed-in area has. The menu (src/app/nav.ts) links to settings; the bell to
// notifications.
const shared = [
  { path: 'settings', element: <SettingsPage /> },
  { path: 'notifications', element: <NotificationsPage /> },
  { path: 'change-password', element: <ChangePasswordPage /> },
];

export const router = createBrowserRouter([
  {
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/services', element: <Placeholder title="Services" /> },
      { path: '/frames', element: <Placeholder title="Frames" /> },
      { path: '/branches', element: <Placeholder title="Branches" /> },
      { path: '/doctors', element: <Placeholder title="Doctors" /> },
      // shortcut: the notice's text comes from the team and adviser (never written here); the page
      // is a placeholder until it arrives (#26).
      { path: '/privacy', element: <Placeholder title="Data Privacy Notice" /> },
      { path: '/book', element: <BookRedirect /> },
      { path: LOGIN_PATH.patient, element: <LoginPage portal="patient" /> },
      { path: LOGIN_PATH.clinic, element: <LoginPage portal="clinic" /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/register/company', element: <RegisterPage company /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/reset-password', element: <ResetPasswordPage /> },
    ],
  },
  {
    element: <RequireRole role="staff" />,
    children: [
      {
        path: '/staff',
        element: <AppShell />,
        children: [
          { index: true, element: <StaffDashboard /> },
          { path: 'patients', element: <PatientRecordsPage /> },
          { path: 'patients/:id', element: <PatientProfilePage /> },
          { path: 'appointments', element: <AppointmentsPage /> },
          { path: 'billing', element: <BillingPage /> },
          { path: 'job-orders', element: <JobOrdersPage /> },
          { path: 'auto-refractor', element: <AutoRefractorPage /> },
          { path: 'recalls', element: <RecallsPage /> },
          { path: 'doctor-hours', element: <DoctorHoursPage /> },
          { path: 'reports', element: <RevenueReportPage /> },
          { path: 'inventory', element: <InventoryPage /> },
          { path: 'frame-finder', element: <FrameFinderPage /> },
          ...shared,
        ],
      },
    ],
  },
  {
    element: <RequireRole role="optometrist" />,
    children: [
      {
        path: '/doctor',
        element: <AppShell />,
        children: [
          { index: true, element: <DoctorDashboard /> },
          { path: 'schedule', element: <DoctorSchedulePage /> },
          { path: 'reports', element: <RevenueReportPage /> },
          { path: 'patients', element: <PatientRecordsPage /> },
          { path: 'patients/:id', element: <PatientProfilePage /> },
          { path: 'auto-refractor', element: <AutoRefractorPage /> },
          { path: 'inventory', element: <InventoryPage /> },
          ...shared,
        ],
      },
    ],
  },
  {
    element: <RequireRole role="admin" />,
    children: [
      {
        path: '/admin',
        element: <AppShell />,
        children: [
          { index: true, element: <AdminDashboard /> },
          { path: 'users', element: <UsersPage /> },
          { path: 'patients', element: <PatientRecordsPage /> },
          { path: 'patients/:id', element: <PatientProfilePage /> },
          { path: 'companies', element: <CompaniesPage /> },
          { path: 'appointments', element: <AppointmentsPage /> },
          { path: 'branches', element: <BranchesPage /> },
          { path: 'doctor-hours', element: <DoctorHoursPage /> },
          { path: 'inventory', element: <InventoryPage /> },
          { path: 'reports', element: <RevenueReportPage /> },
          { path: 'audit-log', element: <AuditLogPage /> },
          ...shared,
        ],
      },
    ],
  },
  {
    element: <RequireRole role="patient" />,
    children: [
      {
        path: '/me',
        element: <AppShell />,
        children: [
          { index: true, element: <PatientDashboard /> },
          { path: 'records', element: <MyRecordsPage /> },
          { path: 'frame-finder', element: <FrameFinderPage /> },
          { path: 'appointments', element: <MyAppointmentsPage /> },
          { path: 'orders', element: <MyOrdersPage /> },
          ...shared,
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]);
