import { Bell, Menu, X } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { pageTitle } from '@/app/nav';
import { BranchSwitcher } from '@/app/BranchSwitcher';
import { EmptyState, Loading } from '@/components/EmptyState';
import { UndoToastHost } from '@/components/UndoToast';
import { UserMenu } from '@/app/UserMenu';
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { ROLE_HOME, useAuth } from '@/features/auth/authContext';
import { useIdleLogout } from '@/features/auth/useIdleLogout';
import { useIsDesktop } from '@/lib/useMediaQuery';
import { useBranch } from '@/features/branches/branchContext';
import { useApplyTheme } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { useOverdueCount } from '@/features/recalls/useRecalls';
import { useUnreadCount } from '@/features/notifications/useNotifications';
import { PatientBottomBar } from '@/app/PatientBottomBar';
import { SidebarBody } from '@/app/Sidebar';
import { worksInBranch } from '@/features/branches/rules';
import { worksFrontDesk } from '@/features/patients/rules';

// 44px square button for the top bar.
const iconButton =
  'grid size-11 shrink-0 place-items-center rounded-xl text-ink outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-brand-link';

export function AppShell() {
  useApplyTheme();
  useIdleLogout();
  const { user } = useAuth();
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

  const role = user?.role;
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

  if (!user || !role) return null; // RequireRole only renders this for a signed-in user.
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
