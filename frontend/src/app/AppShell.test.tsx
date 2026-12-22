import { screen, within, act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell, UndoToastHost } from '@/app/AppShell';
import type { AuthContextValue } from '@/features/auth/authContext';
import { startFakeServer } from '@/test/fakeServer';
import { fakeUser, renderWithProviders } from '@/test/render';
import type { AuthUser } from '@/types/auth';
import { dismissUndo, showError, showUndo } from '@/lib/undoToast';

// Three overdue recalls and one due today: only the overdue ones count on the badge.
vi.mock('@/mocks/samples', () => {
  const rc = (id: string, daysOverdue: number) => ({
    id,
    patientId: id,
    patient: id,
    phone: null,
    hasAccount: false,
    reason: 'Annual eye exam',
    dueDate: '2026-11-01',
    daysOverdue,
    state: 'pending',
    lastContactedOn: null,
  });
  return {
    recalls: [rc('a', 7), rc('b', 14), rc('c', 21), rc('d', 0)],
    // The fake server reads these when it loads.
    agenda: [],
    // Each recall's patient lives at Pasay (the fake server files a recall under its patient's
    // branch).
    patients: ['a', 'b', 'c', 'd'].map((id) => ({ id, branch: 'MRB Optical Clinic Pasay' })),
    doctors: [],
  };
});

// The badge counts come from the fake server (GET /recalls?due=overdue, the unread count).
const server = startFakeServer();

const PASAY = { id: 'b-pasay', code: 'PASAY', name: 'MRB Optical Clinic Pasay' };
const TAGUIG = { id: 'b-taguig', code: 'TAGUIG', name: 'MRB Optical Clinic Taguig' };

// Mounts the shell under every role's area, with a stand-in page inside it.
function renderShell(user: AuthUser, route: string, auth?: Partial<AuthContextValue>) {
  return renderWithProviders(
    <Routes>
      {['/staff', '/doctor', '/admin', '/me'].map((base) => (
        <Route key={base} path={base} element={<AppShell />}>
          <Route index element={<p>Home page</p>} />
          <Route path="*" element={<p>Inner page</p>} />
        </Route>
      ))}
      <Route path="/login" element={<p>Login page</p>} />
      <Route path="/clinic/login" element={<p>Clinic login page</p>} />
    </Routes>,
    { user, route, auth },
  );
}

const mainNav = () => screen.getByRole('navigation', { name: 'Main' });

// Pretends the screen is phone-sized: no min-width query matches.
function usePhoneScreen() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe('AppShell menus', () => {
  it('staff: marks the current page and hides other roles’ items', () => {
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff/patients');
    const nav = mainNav();
    expect(within(nav).getByRole('link', { name: 'Patients' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Job orders' })).toBeInTheDocument();
    // The EOD report opens from the dashboard, not the menu.
    expect(within(nav).queryByRole('link', { name: 'EOD report' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Frame finder' })).toHaveAttribute(
      'href',
      '/staff/frame-finder',
    );
    expect(within(nav).queryByRole('link', { name: 'Users' })).toBeNull();
    // Staff reach Settings and Sign Out from the account menu, not the sidebar.
    expect(within(nav).queryByRole('link', { name: 'Settings' })).toBeNull();
  });

  it.each([
    ['staff', '/staff'],
    ['optometrist', '/doctor'],
  ] as const)(
    '%s: the sidebar ends with a branch card instead of Settings and Sign Out',
    (role, path) => {
      renderShell(fakeUser({ role, branches: [PASAY] }), path);
      expect(screen.getByText('Pasay branch')).toBeInTheDocument();
      expect(within(mainNav()).queryByRole('link', { name: 'Settings' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Sign Out' })).toBeNull();
    },
  );

  it('patient: the sidebar ends with the clinic card, with no Settings or Sign Out', () => {
    renderShell(fakeUser({ role: 'patient', branches: [] }), '/me');
    expect(screen.getAllByText('MRB Optical Clinic').length).toBeGreaterThanOrEqual(1);
    expect(within(mainNav()).queryByRole('link', { name: 'Settings' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Sign Out' })).toBeNull();
  });

  it('staff: the menu is grouped as Clinic, Operations and Tools, with an icon on every item', () => {
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');
    const nav = mainNav();
    ['Clinic', 'Operations', 'Tools'].forEach((group) => {
      expect(within(nav).getByText(group)).toBeInTheDocument();
    });
    const links = within(nav).getAllByRole('link');
    expect(links.every((link) => link.querySelector('svg'))).toBe(true);
  });

  it('doctors get the same group names as staff; patients keep a flat menu', () => {
    renderShell(fakeUser({ role: 'optometrist', branches: [PASAY] }), '/doctor');
    // The EOD report opens from the dashboard, so the doctor's menu has no Tools group.
    for (const group of ['Clinic', 'Operations'])
      expect(within(mainNav()).getByText(group)).toBeInTheDocument();
    expect(within(mainNav()).queryByText('Tools')).toBeNull();
  });

  it('a patient menu has no group names', () => {
    renderShell(fakeUser({ role: 'patient' }), '/me');
    expect(within(mainNav()).queryByText('Clinic')).toBeNull();
  });

  it('doctor: has Inventory, not Billing or EOD report; Dashboard is current at /doctor', () => {
    renderShell(fakeUser({ role: 'optometrist', branches: [PASAY] }), '/doctor');
    const nav = mainNav();
    expect(within(nav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).queryByRole('link', { name: 'EOD report' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Inventory' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Billing' })).toBeNull();
  });

  it('admin: has Users, not Billing', () => {
    renderShell(fakeUser({ role: 'admin', branches: [PASAY, TAGUIG] }), '/admin');
    const nav = mainNav();
    expect(within(nav).getByRole('link', { name: 'Users' })).toBeInTheDocument();
    expect(within(nav).queryByRole('link', { name: 'Billing' })).toBeNull();
  });
});

describe('AppShell branches', () => {
  it('shows a notice instead of the page when staff has no branch', () => {
    renderShell(fakeUser({ role: 'staff', branches: [] }), '/staff/patients');
    expect(screen.getByText('No branch assigned')).toBeInTheDocument();
    expect(screen.queryByText('Inner page')).toBeNull();
  });

  it('still lets someone with no branch change a temporary password', () => {
    renderShell(fakeUser({ role: 'staff', branches: [] }), '/staff/change-password');
    expect(screen.getByText('Inner page')).toBeInTheDocument();
  });

  it('offers a branch picker only to people with several branches', async () => {
    renderShell(fakeUser({ role: 'optometrist', branches: [PASAY, TAGUIG] }), '/doctor');
    const picker = screen.getByRole('combobox', { name: 'Branch' });
    await userEvent.setup().selectOptions(picker, 'MRB Optical · Taguig');
    expect(picker).toHaveValue('b-taguig');
  });

  it('shows staff their single branch as a pill, with no picker', () => {
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');
    expect(screen.queryByRole('combobox', { name: 'Branch' })).toBeNull();
    expect(screen.getByText('MRB Optical · Pasay')).toBeInTheDocument();
  });

  it('shows a doctor their single branch as a pill too, like staff', () => {
    renderShell(fakeUser({ role: 'optometrist', branches: [PASAY] }), '/doctor');
    expect(screen.queryByRole('combobox', { name: 'Branch' })).toBeNull();
    expect(screen.getByText('MRB Optical · Pasay')).toBeInTheDocument();
    expect(screen.queryByText('MRB OCULA')).toBeNull();
  });

  it('shows patients a breadcrumb on the dashboard too, with no branch or greeting', () => {
    renderShell(fakeUser({ role: 'patient', fullName: 'Pat Patient', branches: [] }), '/me');
    const bar = screen.getByRole('banner');
    const crumbs = within(bar).getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByText('Dashboard')).toHaveAttribute('aria-current', 'page');
    expect(bar).not.toHaveTextContent(/Good \w+, Pat/);
    expect(bar).not.toHaveTextContent('MRB');
  });

  it('their other pages get the same breadcrumb, leading home', () => {
    renderShell(
      fakeUser({ role: 'patient', fullName: 'Pat Patient', branches: [] }),
      '/me/records',
    );
    const bar = screen.getByRole('banner');
    expect(bar).not.toHaveTextContent(/Good \w+, Pat/);
    const crumbs = within(bar).getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByRole('link', { name: 'Ocula' })).toHaveAttribute('href', '/me');
    expect(within(crumbs).getByText('My records')).toHaveAttribute('aria-current', 'page');
  });

  it('on a phone, other patient pages show their name in the top bar', () => {
    usePhoneScreen();
    renderShell(
      fakeUser({ role: 'patient', fullName: 'Pat Patient', branches: [] }),
      '/me/records',
    );
    const bar = screen.getByRole('banner');
    expect(bar).toHaveTextContent('My records');
    expect(bar).not.toHaveTextContent(/Good \w+, Pat/);
    vi.unstubAllGlobals();
  });
});

describe('AppShell page title', () => {
  it('puts the page name in the browser tab so screen readers and history say where you are', () => {
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff/patients');
    expect(document.title).toBe('Patients · OCULA');
  });
});

describe('AppShell staff top bar', () => {
  it('has no search box: searching patients lives on the Patient records page', () => {
    const { unmount } = renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');
    expect(screen.queryByRole('searchbox')).toBeNull();
    unmount();
    renderShell(fakeUser({ role: 'optometrist', branches: [PASAY] }), '/doctor');
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('shows no role line anywhere: not on the account button and not in the menu', async () => {
    renderShell(fakeUser({ role: 'staff', fullName: 'Sam Staff', branches: [PASAY] }), '/staff');
    const button = screen.getByRole('button', { name: 'Account menu' });
    expect(button).toHaveTextContent('Sam Staff');
    expect(screen.queryByText('Clinic staff')).toBeNull();
    await userEvent.setup().click(button);
    await screen.findByRole('menu');
    expect(screen.queryByText(/Clinic staff/)).toBeNull();
  });
});

describe('AppShell account', () => {
  it('the account menu has Settings, Sign in with another account and Sign out, and nothing else', async () => {
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Account menu' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      'Settings',
      'Sign in with another account',
      'Sign out',
    ]);
    expect(items[0]).toHaveAttribute('href', '/staff/settings');
  });

  it('the account menu has a Dark mode switch between Settings and Sign out', async () => {
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Account menu' }));
    const dark = await screen.findByRole('menuitemcheckbox', { name: 'Dark mode' });
    const items = screen.getByRole('menu').querySelectorAll('[role^="menuitem"]');
    const order = [...items].map((i) => i.textContent?.trim());
    expect(order).toEqual(['Settings', 'Dark mode', 'Sign in with another account', 'Sign out']);
    expect(dark).toHaveAttribute('aria-checked', 'false');
  });

  it('turning Dark mode on darkens the app, is remembered, and keeps the menu open', async () => {
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Account menu' }));
    await user.click(await screen.findByRole('menuitemcheckbox', { name: 'Dark mode' }));
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem('ocula-theme')).toBe('dark');
    expect(screen.getByRole('menuitemcheckbox', { name: 'Dark mode' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    await user.click(screen.getByRole('menuitemcheckbox', { name: 'Dark mode' }));
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem('ocula-theme')).toBe('light');
  });

  it('starts dark when it was saved dark, and the light pages are not left dark', () => {
    localStorage.setItem('ocula-theme', 'dark');
    const { unmount } = renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');
    expect(document.documentElement).toHaveClass('dark');
    unmount();
    expect(document.documentElement).not.toHaveClass('dark');
  });

  it('the account menu starts with who is signed in: name and email', async () => {
    renderShell(
      fakeUser({
        role: 'staff',
        fullName: 'Sam Staff',
        email: 'staff@ocula.test',
        branches: [PASAY],
      }),
      '/staff',
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Account menu' }));
    const header = await screen.findByText('staff@ocula.test');
    const card = header.parentElement as HTMLElement;
    expect(within(card).getByText('Sam Staff')).toBeInTheDocument();
    expect(within(card).getByText('staff@ocula.test')).toBeInTheDocument();
  });

  it('the account menu Sign Out logs out and goes to the clinic sign-in page', async () => {
    const logout = vi.fn(async () => undefined);
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff', { logout });
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Account menu' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(logout).toHaveBeenCalledOnce();
    expect(await screen.findByText('Clinic login page')).toBeInTheDocument();
  });
});

describe('AppShell on a phone', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('staff: the menu button opens the drawer with the menu', async () => {
    usePhoneScreen();
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');
    expect(screen.queryByRole('navigation', { name: 'Main' })).toBeNull();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Open menu' }));
    expect(
      within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('link', {
        name: 'Billing',
      }),
    ).toBeInTheDocument();
  });

  it('staff: the page name sits in the top bar next to the menu button, and there is no search', () => {
    usePhoneScreen();
    renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff/patients');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.getByText('Patients', { selector: 'p' })).toBeInTheDocument();
  });

  it('patient: on a phone the top bar names the page, as for staff', () => {
    usePhoneScreen();
    renderShell(fakeUser({ role: 'patient', fullName: 'Pat Patient', branches: [] }), '/me');
    const bar = screen.getByRole('banner');
    expect(bar).toHaveTextContent('Dashboard');
    expect(bar).not.toHaveTextContent(/Good \w+, Pat/);
  });

  it('patient: a bottom bar with five tabs (Settings is in the account menu) and no branch picker', () => {
    usePhoneScreen();
    renderShell(fakeUser({ role: 'patient', branches: [] }), '/me/records');
    const nav = mainNav();
    const links = within(nav).getAllByRole('link');
    // Short labels: five tabs share a phone's width (#57); the menu and page titles keep the full ones.
    expect(links.map((l) => l.textContent)).toEqual([
      'Dashboard',
      'Visits',
      'My records',
      'My orders',
      'Frames',
    ]);
    expect(within(nav).getByRole('link', { name: 'My records' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.queryByRole('combobox', { name: 'Branch' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open menu' })).toBeNull();
  });
});

describe('AppShell badges', () => {
  const renderStaff = () => renderShell(fakeUser({ role: 'staff', branches: [PASAY] }), '/staff');

  it('Recalls shows how many recalls are overdue, readable by screen readers', async () => {
    renderStaff();
    expect(
      await within(mainNav()).findByRole('link', { name: 'Recalls (3 overdue)' }),
    ).toBeInTheDocument();
  });

  it('the bell shows how many notifications are unread, from the server', async () => {
    server.use(
      http.get('*/api/me/notifications/unread-count', () => HttpResponse.json({ count: 2 })),
    );
    renderStaff();
    const bell = await screen.findByRole('link', { name: 'Notifications, 2 unread' });
    expect(bell).toHaveTextContent('2');
  });
});

afterEach(() => act(() => dismissUndo()));

describe('UndoToastHost', () => {
  it('shows the message with a done mark and a dismiss button', async () => {
    render(<UndoToastHost />);
    act(() => showUndo("Ana Reyes's visit cancelled"));
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent("Ana Reyes's visit cancelled");
    expect(toast.querySelector('svg')).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('Undo takes the change back once and closes the message', async () => {
    const undo = vi.fn();
    render(<UndoToastHost />);
    act(() => showUndo('Visit cancelled', undo));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('a failure shows an alert mark in danger ink instead of the done mark', () => {
    render(<UndoToastHost />);
    act(() => showError('Could not save. Try again.'));
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Could not save. Try again.');
    expect(toast.querySelector('.lucide-circle-alert')).toHaveClass('text-danger-ink');
    expect(toast.querySelector('.lucide-circle-check')).toBeNull();
  });

  it('a plain message offers no Undo', () => {
    render(<UndoToastHost />);
    act(() => showUndo('Saved'));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});
