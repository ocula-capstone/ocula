import { Fragment, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { NAV } from '@/app/nav';
import { useSlideTo } from '@/lib/theme';
import { useBranch } from '@/features/branches/branchContext';
import { branchCardText, shortBranchName } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Role } from '@/types/auth';

// The navy column: logo, menu, then the clinic and branch being worked in. Settings and Sign out
// are in the account menu at the top right.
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
        {NAV[role].map(({ to, label, icon: Icon, end, group }, index) => (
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
                  isActive
                    ? 'font-semibold text-white [&>svg]:text-brand-on-dark'
                    : 'text-navy-muted hover:bg-white/5 hover:text-white',
                )
              }
            >
              <Icon aria-hidden className="size-5" strokeWidth={1.7} />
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
        {/* Patients belong to no branch, so theirs is the clinic itself. */}
        <BranchCard name={current?.name ?? 'MRB Optical Clinic'} />
      </div>
    </div>
  );
}

// The sidebar's last block: the clinic and branch being worked in, e.g. "MRB Optical Clinic".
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

// A picker for people who work at several branches. With one branch there is no choice to make,
// so nothing is shown, unless `pill` asks for the branch name as a plain badge (the staff top bar).
// `dark` is the version that sits on the navy drawer.
export function BranchSwitcher({ dark, pill }: { dark?: boolean; pill?: boolean }) {
  const { branches, current, setCurrent } = useBranch();
  if (!current) return null;

  if (branches.length < 2) {
    return pill ? (
      <p className="flex min-h-10 items-center rounded-xl border border-line bg-surface px-3 text-sm font-medium whitespace-nowrap text-ink">
        {shortBranchName(current.name)}
      </p>
    ) : null;
  }

  return (
    <label className="block">
      <span className="sr-only">Branch</span>
      <select
        value={current.id}
        onChange={(e) => setCurrent(e.target.value)}
        // 16px on phones so iOS does not zoom the page when the picker is tapped.
        className={cn(
          'min-h-11 w-full truncate rounded-xl border px-3 text-base font-medium outline-none focus-visible:ring-2 lg:text-sm',
          pill && 'lg:min-h-10',
          dark
            ? 'border-white/15 bg-white/5 text-white focus-visible:ring-brand-on-dark [&>option]:text-ink'
            : 'border-line bg-surface text-ink focus-visible:ring-brand-link',
        )}
      >
        {branches.map((branch) => (
          <option key={branch.id} value={branch.id}>
            {pill ? shortBranchName(branch.name) : branch.name}
          </option>
        ))}
      </select>
    </label>
  );
}
