import {
  Boxes,
  Building2,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  Clock,
  FileText,
  Glasses,
  LayoutDashboard,
  PhoneCall,
  ReceiptText,
  ScanEye,
  ScrollText,
  Factory,
  UserCog,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@/types/auth';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  // Group name shown above this item and the ones after it ("Clinic"); the sidebar prints it
  // whenever it changes from the previous item.
  group?: string;
  // Only marked current on its exact address (the dashboard), not on pages below it.
  end?: boolean;
}

// Each role's menu, in order. Settings and Sign out are in the account menu, and Notifications
// has no item: the bell in the top bar opens it.
export const NAV: Record<Role, NavItem[]> = {
  staff: [
    { to: '/staff', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/staff/patients', label: 'Patients', icon: Users, group: 'Clinic' },
    { to: '/staff/appointments', label: 'Appointments', icon: CalendarDays, group: 'Clinic' },
    { to: '/staff/auto-refractor', label: 'Eye exams', icon: ScanEye, group: 'Clinic' },
    { to: '/staff/recalls', label: 'Recalls', icon: PhoneCall, group: 'Clinic' },
    { to: '/staff/doctor-hours', label: 'Doctor hours', icon: Clock, group: 'Clinic' },
    { to: '/staff/billing', label: 'Billing', icon: ReceiptText, group: 'Operations' },
    { to: '/staff/job-orders', label: 'Job orders', icon: ClipboardList, group: 'Operations' },
    { to: '/staff/inventory', label: 'Inventory', icon: Boxes, group: 'Operations' },
    { to: '/staff/reports', label: 'Reports', icon: ChartColumn, group: 'Operations' },
    { to: '/staff/frame-finder', label: 'Frame finder', icon: Glasses, group: 'Tools' },
  ],
  optometrist: [
    { to: '/doctor', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/doctor/schedule', label: 'My schedule', icon: CalendarDays, group: 'Clinic' },
    { to: '/doctor/patients', label: 'Patient records', icon: Users, group: 'Clinic' },
    { to: '/doctor/auto-refractor', label: 'Eye exams', icon: ScanEye, group: 'Clinic' },
    { to: '/doctor/inventory', label: 'Inventory', icon: Boxes, group: 'Operations' },
    { to: '/doctor/reports', label: 'Reports', icon: ChartColumn, group: 'Operations' },
  ],
  admin: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/users', label: 'Users', icon: UserCog },
    { to: '/admin/patients', label: 'Patients', icon: Users },
    { to: '/admin/companies', label: 'Companies', icon: Factory },
    { to: '/admin/appointments', label: 'Appointments', icon: CalendarDays },
    { to: '/admin/branches', label: 'Branches', icon: Building2 },
    { to: '/admin/doctor-hours', label: 'Doctor hours', icon: Clock },
    { to: '/admin/inventory', label: 'Inventory', icon: Boxes },
    { to: '/admin/reports', label: 'Reports', icon: ChartColumn },
    { to: '/admin/audit-log', label: 'Audit log', icon: ScrollText },
  ],
  patient: [
    { to: '/me', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/me/appointments', label: 'My appointments', icon: CalendarDays },
    { to: '/me/records', label: 'My records', icon: FileText },
    { to: '/me/orders', label: 'My orders', icon: ReceiptText },
    { to: '/me/frame-finder', label: 'Frame finder', icon: Glasses },
  ],
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrator',
  staff: 'Clinic staff',
  optometrist: 'Optometrist',
  patient: 'Patient',
};

// Pages that live in every area but are not in the menu.
const EXTRA_PAGES: Record<string, string> = {
  notifications: 'Notifications',
  // Everyone opens Settings from the account menu, not the sidebar.
  settings: 'Settings',
  'change-password': 'Change password',
};

// The page name for the top bar: the most specific menu item that matches, else an extra page.
export function pageTitle(role: Role, pathname: string): string {
  const path = pathname.replace(/\/+$/, '') || '/';
  const match = NAV[role]
    .filter((item) => path === item.to || (!item.end && path.startsWith(`${item.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0];
  return match?.label ?? EXTRA_PAGES[path.split('/').pop() ?? ''] ?? NAV[role][0].label;
}
