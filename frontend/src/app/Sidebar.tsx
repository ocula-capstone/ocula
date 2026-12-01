import { LogOut } from 'lucide-react';
import { Fragment, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { NAV } from '@/app/nav';
import { BranchSwitcher } from '@/components/BranchSwitcher';
import { useSlideTo } from '@/lib/useSlideTo';
import { useSignOut } from '@/features/auth/auth-context';
import { useBranch } from '@/features/branches/branch-context';
import { branchCardText } from '@/lib/branchName';
import { cn } from '@/lib/utils';
import type { Role } from '@/types/auth';

// The navy column: logo, menu, Settings at the bottom, then Sign Out.
// Used as the fixed sidebar on desktop and inside the drawer on phones.
export function SidebarBody({
  role,
  inDrawer,
  onNavigate,
  badges = {},
}: {
  role: Role;
  inDrawer?: boolean;
  onNavigate?: () => void;
  // A count shown on a menu item, by its address, e.g. overdue recalls.
  badges?: Record<string, number>;
}) {
  const { branches, current } = useBranch();
  const signOut = useSignOut();
  const isStaff = role === 'staff';
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const slide = useSlideTo(navRef, '[aria-current="page"]', [pathname, role]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-5">
        <img src="/favicon.png" alt="" className="size-10 object-contain" />
        <div>
          <p className="text-xl leading-none font-bold text-white">Ocula</p>
          <p className="mt-1 text-[9px] tracking-[0.22em] text-navy-muted uppercase">
            Optical Clinic Management
          </p>
        </div>
      </div>

      <nav
        ref={navRef}
        aria-label="Main"
        className="relative flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-4"
      >
        {/* The current page's highlight: one block that slides to the item you pick. */}
        <span
          aria-hidden
          style={slide.style}
          className={cn(
            'pointer-events-none absolute top-0 left-0 rounded-xl bg-navy-700',
            slide.animate &&
              'transition-[transform,width,height,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
          )}
        />
        {NAV[role].map(({ to, label, icon: Icon, end, bottom, group }, index) => (
          <Fragment key={to}>
            {/* The group name appears once, above the first item of the group. */}
            {group && group !== NAV[role][index - 1]?.group && (
              <p className="px-3 pt-4 pb-1 text-xs font-semibold tracking-wider text-navy-dim uppercase">
                {group}
              </p>
            )}
            <NavLink
              to={to}
              end={end}
              onClick={onNavigate}
              // The count is part of the name, so screen readers say "Recalls (3 overdue)".
              aria-label={badges[to] > 0 ? `${label} (${badges[to]} overdue)` : undefined}
              className={({ isActive }) =>
                cn(
                  'relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-brand-on-dark lg:min-h-10',
                  bottom && 'mt-auto',
                  isActive
                    ? 'font-semibold text-white [&>svg]:text-brand-on-dark'
                    : 'text-navy-muted hover:bg-white/5 hover:text-white',
                )
              }
            >
              {Icon && <Icon aria-hidden className="size-5" strokeWidth={1.7} />}
              {label}
              {badges[to] > 0 && (
                <span
                  aria-hidden
                  className="ml-auto grid min-w-5 place-items-center rounded-full bg-warning-ink px-1.5 text-xs font-bold text-white"
                >
                  {badges[to]}
                </span>
              )}
            </NavLink>
          </Fragment>
        ))}
      </nav>

      <div className="border-t border-white/10 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {/* The top bar hides the branch picker on phones, so the drawer carries it. */}
        {inDrawer && branches.length > 1 && (
          <div className="mb-3">
            <BranchSwitcher dark />
          </div>
        )}
        {isStaff ? (
          // Staff: the branch they are working in. Settings and Sign Out are in the account menu.
          current && <BranchCard name={current.name} />
        ) : (
          <button
            type="button"
            onClick={signOut}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-navy-muted outline-none hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-brand-on-dark"
          >
            <LogOut aria-hidden className="size-5" strokeWidth={1.7} />
            Sign Out
          </button>
        )}
      </div>
    </div>
  );
}

// The staff sidebar's last block: the clinic and branch being worked in, e.g. "MRB Optical Clinic".
function BranchCard({ name }: { name: string }) {
  const { mark, title, sub } = branchCardText(name);
  return (
    <div className="flex items-center gap-3 px-1 py-1">
      <span
        aria-hidden
        className="grid size-9 shrink-0 place-items-center rounded-lg bg-navy-700 text-[13px] font-semibold text-white"
      >
        {mark}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-white">{title}</p>
        {sub && <p className="text-[13px] text-navy-muted">{sub}</p>}
      </div>
    </div>
  );
}
