import { Bell, Menu, X, CircleAlert, CircleCheck } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, Outlet, useLocation, NavLink } from 'react-router';
import { pageTitle, NAV } from '@/app/nav';
import { BranchSwitcher, SidebarBody } from '@/app/Sidebar';
import { EmptyState, Loading } from '@/components/Panel';
import { UserMenu } from '@/app/UserMenu';
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { ROLE_HOME, useAuth } from '@/features/auth/authContext';
import { useIdleLogout } from '@/features/auth/useIdleLogout';
import { useIsDesktop, useApplyTheme, useSlideTo } from '@/lib/theme';
import { useBranch } from '@/features/branches/branchContext';
import { cn } from '@/lib/utils';
import { useOverdueCount } from '@/features/recalls/useRecalls';
import { useUnreadCount } from '@/features/notifications/useNotifications';
import { worksInBranch } from '@/features/branches/rules';
import { worksFrontDesk } from '@/features/patients/rules';
import { currentToast, dismissUndo, subscribe } from '@/lib/undoToast';

// 44px square button for the top bar.
const iconButton =
  'grid size-11 shrink-0 place-items-center rounded-xl text-ink outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-brand-link';

export function AppShell() {
  useApplyTheme();
  useIdleLogout();
  const role = useAuth().user?.role;
  const { current } = useBranch();
  const { pathname } = useLocation();
  const isDesktop = useIsDesktop();
  const [menuOpen, setMenuOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const lastPath = useRef(pathname);

  // After moving to another page, put keyboard and screen-reader focus on it (not on first load).
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    mainRef.current?.focus();
  }, [pathname]);

  const title = role ? pageTitle(role, pathname) : '';
  // Staff see how many recalls are overdue right on the menu (asked only for staff).
  const overdue = useOverdueCount(worksFrontDesk(role) && Boolean(current)).count ?? 0;
  const unreadNotifications = useUnreadCount();

  // The browser tab, history and screen readers say which page this is: "Patients · OCULA".
  useEffect(() => {
    if (!title) return;
    document.title = `${title} · OCULA`;
    return () => {
      document.title = 'OCULA';
    };
  }, [title]);

  if (!role) return null; // RequireRole only renders this for a signed-in user.
  // Staff and doctors work inside a branch; with none they can only change their password.
  const blocked = worksInBranch(role) && !current && !pathname.endsWith('/change-password');
  const isPatientPhone = role === 'patient' && !isDesktop;
  const isStaff = worksFrontDesk(role);
  const badges: Record<string, number> = isStaff ? { '/staff/recalls': overdue } : {};

  return (
    <div className="min-h-dvh bg-page lg:pl-60 print:bg-surface print:pl-0">
      {isDesktop && (
        <aside className="fixed inset-y-0 left-0 w-60 bg-navy-900 print:hidden">
          <SidebarBody role={role} badges={badges} />
        </aside>
      )}

      <header className="sticky top-0 z-20 border-b border-line bg-surface pt-[env(safe-area-inset-top)] print:hidden">
        {/* Same column and side gutter as <main>, so the bar lines up with the page below it. */}
        <div className="mx-auto flex min-h-16 max-w-[1600px] items-center gap-3 px-4 lg:min-h-18 lg:gap-4 lg:px-6 xl:px-8">
          {!isDesktop && role !== 'patient' && (
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger
                render={<button type="button" aria-label="Open menu" className={iconButton} />}
              >
                <Menu aria-hidden className="size-6" />
              </SheetTrigger>
              <SheetContent
                side="left"
                showCloseButton={false}
                className="gap-0 border-navy-800 bg-navy-900 p-0 text-white data-[side=left]:w-72"
              >
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <SidebarBody
                  role={role}
                  inDrawer
                  badges={badges}
                  onNavigate={() => setMenuOpen(false)}
                />
                <SheetClose
                  render={
                    <button
                      type="button"
                      aria-label="Close menu"
                      className="absolute top-[max(0.5rem,env(safe-area-inset-top))] right-2 grid size-11 place-items-center rounded-xl text-navy-muted outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-brand-on-dark"
                    />
                  }
                >
                  <X aria-hidden className="size-5" />
                </SheetClose>
              </SheetContent>
            </Sheet>
          )}

          {isDesktop && role === 'patient' ? (
            // Patients belong to no branch: on a laptop their bar shows where they are, and the way
            // home.
            <nav aria-label="Breadcrumb">
              <ol className="flex items-center gap-2 text-sm">
                <li>
                  <Link
                    to={ROLE_HOME.patient}
                    className="rounded text-subtle outline-none hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link"
                  >
                    Ocula
                  </Link>
                </li>
                <li aria-hidden className="text-subtle">
                  /
                </li>
                <li aria-current="page" className="font-semibold text-ink">
                  {title}
                </li>
              </ol>
            </nav>
          ) : isDesktop ? (
            // On a laptop staff and doctors see the branch they work in (a picker when they have
            // several); on a phone, the page name beside the menu button.
            <div className="shrink-0">
              <BranchSwitcher pill />
            </div>
          ) : (
            <p className="truncate font-semibold text-ink">{title}</p>
          )}

          <div className="ml-auto flex items-center gap-2 lg:gap-3">
            <Link
              to={`${ROLE_HOME[role]}/notifications`}
              aria-label={
                unreadNotifications > 0
                  ? `Notifications, ${unreadNotifications} unread`
                  : 'Notifications'
              }
              className={cn(iconButton, 'relative')}
            >
              <Bell aria-hidden className="size-5" strokeWidth={1.7} />
              {unreadNotifications > 0 && (
                <span
                  aria-hidden
                  className="absolute top-1 right-0.5 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-danger px-1 text-[11px] leading-none font-semibold text-white tabular-nums ring-2 ring-surface"
                >
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </Link>
            <UserMenu />
          </div>
        </div>
      </header>

      <main
        ref={mainRef}
        tabIndex={-1}
        className={cn(
          // Phones: room at the bottom for the patient bar. On paper (the admin's report) only the
          // page prints, inside the paper's own margin.
          'mx-auto max-w-[1600px] space-y-6 p-4 outline-none lg:p-6 xl:p-8 print:max-w-none print:p-0',
          isPatientPhone && 'pb-28',
        )}
      >
        {blocked ? (
          <EmptyState
            title="No branch assigned"
            description="Ask the clinic admin to add you to MRB Pasay or Taguig. You can still change your password from the account menu."
          />
        ) : (
          // Pages load on first open (router.tsx); the frame stays put while one downloads.
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        )}
      </main>

      {isPatientPhone && <PatientBottomBar />}
      <UndoToastHost />
    </div>
  );
}

// Five tabs share a phone's width: a long label wraps onto two lines (#57).
const SHORT: Record<string, string> = { 'My appointments': 'Visits', 'Frame finder': 'Frames' };

// Patients mostly use phones: their menu sits at the bottom, within thumb reach.
function PatientBottomBar() {
  const ref = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const slide = useSlideTo(ref, '[aria-current="page"]', [pathname]);
  return (
    <nav
      ref={ref}
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      {/* The current page's bar: one line that slides along the top to the item you pick. */}
      <span
        aria-hidden
        style={{ ...slide.style, height: 3 }}
        className={cn(
          'pointer-events-none absolute top-0 left-0 rounded-b-full bg-brand',
          slide.animate &&
            'transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
        )}
      />
      {NAV.patient.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn(
              'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-center text-xs leading-tight font-medium outline-none focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:ring-inset',
              'transition-colors duration-200',
              isActive ? 'font-semibold text-brand-text' : 'text-subtle',
            )
          }
        >
          <Icon aria-hidden className="size-5" strokeWidth={1.7} />
          {SHORT[label] ?? label}
        </NavLink>
      ))}
    </nav>
  );
}

// Shows the current message (see lib/undoToast.ts); AppShell mounts it once, so every toast in the
// app looks the same. A white card with a done mark (an alert mark for a failure) and the message
// (as wide as it needs, wrapping at the screen's edge, never cut): bottom right on a laptop, and
// centred above the patient bottom bar on a phone. `key` replays the entrance when a newer message replaces one.
export function UndoToastHost() {
  const toast = useSyncExternalStore(subscribe, currentToast, () => null);
  if (!toast) return null;
  return (
    <div
      key={toast.id}
      role="status"
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 z-60 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-line bg-surface py-3 pr-2 pl-4 text-sm text-ink shadow-lg duration-200 animate-in fade-in slide-in-from-bottom-2 motion-reduce:animate-none lg:right-6 lg:bottom-6 lg:left-auto lg:translate-x-0"
    >
      {toast.error ? (
        <CircleAlert aria-hidden className="size-5 shrink-0 text-danger-ink" strokeWidth={2} />
      ) : (
        <CircleCheck aria-hidden className="size-5 shrink-0 text-success" strokeWidth={2} />
      )}
      <p className="min-w-0 flex-1 font-medium break-words">{toast.message}</p>
      {toast.undo && (
        <button
          type="button"
          onClick={() => {
            toast.undo?.();
            dismissUndo();
          }}
          className="min-h-9 shrink-0 rounded-lg px-2.5 font-semibold text-brand-link outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-brand-link"
        >
          Undo
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={dismissUndo}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-subtle outline-none hover:bg-page hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
