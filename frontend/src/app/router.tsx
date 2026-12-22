import { lazy, Suspense, type ComponentType } from 'react';
import { Loading } from '@/components/EmptyState';
import { createBrowserRouter, Outlet, type RouteObject } from 'react-router';
import { AppShell } from '@/app/AppShell';
import { BookRedirect } from '@/features/appointments/BookRedirect';
import { CrashPage } from '@/features/home/CrashPage';
import { HomePage } from '@/features/home/HomePage';
import { NotFoundPage } from '@/features/home/NotFoundPage';
import { RequireRole } from '@/features/auth/RequireRole';
import { LOGIN_PATH } from '@/features/auth/authContext';

// A page's code downloads the first time its route opens (AppShell, or the public routes' Suspense
// below, shows the wait), so the first visit loads only the home page and the app frame.
// A screen that is not built yet: just its title (a plain function, as this file exports the router).
const placeholder = (title: string) => <h1 className="p-6 text-2xl font-semibold">{title}</h1>;

function page<P extends object>(load: () => Promise<ComponentType<P>>) {
  return lazy(() => load().then((Page) => ({ default: Page })));
}

const BranchesPublicPage = page(() =>
  import('@/features/home/BranchesPage').then((m) => m.BranchesPage),
);
const DoctorsPage = page(() => import('@/features/home/DoctorsPage').then((m) => m.DoctorsPage));
const AboutPage = page(() => import('@/features/home/ClinicInfoPages').then((m) => m.AboutPage));
const ContactPage = page(() =>
  import('@/features/home/ClinicInfoPages').then((m) => m.ContactPage),
);
const ServicesPage = page(() => import('@/features/home/ServicesPage').then((m) => m.ServicesPage));

const ChangePasswordPage = page(() =>
  import('@/features/auth/ChangePasswordPage').then((m) => m.ChangePasswordPage),
);
const ForgotPasswordPage = page(() =>
  import('@/features/auth/ForgotPasswordPage').then((m) => m.ForgotPasswordPage),
);
const LoginPage = page(() => import('@/features/auth/LoginPage').then((m) => m.LoginPage));
const RegisterPage = page(() => import('@/features/auth/RegisterPage').then((m) => m.RegisterPage));
const ResetPasswordPage = page(() =>
  import('@/features/auth/ResetPasswordPage').then((m) => m.ResetPasswordPage),
);

const AppointmentsPage = page(() =>
  import('@/features/appointments/AppointmentsPage').then((m) => m.AppointmentsPage),
);
const DoctorSchedulePage = page(() =>
  import('@/features/appointments/DoctorSchedulePage').then((m) => m.DoctorSchedulePage),
);
const MyAppointmentsPage = page(() =>
  import('@/features/appointments/MyAppointmentsPage').then((m) => m.MyAppointmentsPage),
);
const MyOrdersPage = page(() =>
  import('@/features/orders/MyOrdersPage').then((m) => m.MyOrdersPage),
);
const AutoRefractorPage = page(() =>
  import('@/features/exams/AutoRefractorPage').then((m) => m.AutoRefractorPage),
);
const BillingPage = page(() => import('@/features/orders/BillingPage').then((m) => m.BillingPage));
const AdminDashboard = page(() =>
  import('@/features/dashboard/AdminDashboard').then((m) => m.AdminDashboard),
);
const DoctorDashboard = page(() =>
  import('@/features/dashboard/DoctorDashboard').then((m) => m.DoctorDashboard),
);
const PatientDashboard = page(() =>
  import('@/features/dashboard/PatientDashboard').then((m) => m.PatientDashboard),
);
const StaffDashboard = page(() =>
  import('@/features/dashboard/StaffDashboard').then((m) => m.StaffDashboard),
);
const FrameFinderPage = page(() =>
  import('@/features/frame-finder/FrameFinderPage').then((m) => m.FrameFinderPage),
);
const InventoryPage = page(() =>
  import('@/features/inventory/InventoryPage').then((m) => m.InventoryPage),
);
const JobOrdersPage = page(() =>
  import('@/features/orders/JobOrdersPage').then((m) => m.JobOrdersPage),
);
const PatientProfilePage = page(() =>
  import('@/features/patients/PatientProfilePage').then((m) => m.PatientProfilePage),
);
const PatientRecordsPage = page(() =>
  import('@/features/patients/PatientRecordsPage').then((m) => m.PatientRecordsPage),
);
const RecallsPage = page(() => import('@/features/recalls/RecallsPage').then((m) => m.RecallsPage));
const MyRecordsPage = page(() =>
  import('@/features/exams/MyRecordsPage').then((m) => m.MyRecordsPage),
);
const NotificationsPage = page(() =>
  import('@/features/notifications/NotificationsPage').then((m) => m.NotificationsPage),
);
const AuditLogPage = page(() =>
  import('@/features/audit/AuditLogPage').then((m) => m.AuditLogPage),
);
const CompaniesPage = page(() =>
  import('@/features/companies/CompaniesPage').then((m) => m.CompaniesPage),
);
const BranchesPage = page(() =>
  import('@/features/branches/BranchesPage').then((m) => m.BranchesPage),
);
const DoctorHoursPage = page(() =>
  import('@/features/schedules/DoctorHoursPage').then((m) => m.DoctorHoursPage),
);
const RevenueReportPage = page(() =>
  import('@/features/reports/RevenueReportPage').then((m) => m.RevenueReportPage),
);
const UsersPage = page(() => import('@/features/users/UsersPage').then((m) => m.UsersPage));
const SettingsPage = page(() =>
  import('@/features/settings/SettingsPage').then((m) => m.SettingsPage),
);

// Pages every signed-in area has. The menu (src/app/nav.ts) links to settings; the bell to
// notifications.
const shared = [
  { path: 'settings', element: <SettingsPage /> },
  { path: 'notifications', element: <NotificationsPage /> },
  { path: 'change-password', element: <ChangePasswordPage /> },
];

const routes: RouteObject[] = [
  {
    element: (
      <Suspense fallback={<Loading className="p-4" />}>
        <Outlet />
      </Suspense>
    ),
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/services', element: <ServicesPage /> },
      { path: '/branches', element: <BranchesPublicPage /> },
      { path: '/doctors', element: <DoctorsPage /> },
      { path: '/about', element: <AboutPage /> },
      { path: '/contact', element: <ContactPage /> },
      // shortcut: the notice's text comes from the team and adviser (never written here); the page
      // is a placeholder until it arrives (#26).
      { path: '/privacy', element: placeholder('Data Privacy Notice') },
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
];

// One root so a page that throws while rendering, anywhere, shows the crash page.
export const router = createBrowserRouter([{ errorElement: <CrashPage />, children: routes }]);
