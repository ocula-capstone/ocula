import { useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { NAV } from '@/app/nav';

// Five tabs share a phone's width: a long label wraps onto two lines (#57).
const SHORT: Record<string, string> = { 'My appointments': 'Visits', 'Frame finder': 'Frames' };
import { useSlideTo } from '@/lib/useSlideTo';
import { cn } from '@/lib/utils';

// Patients mostly use phones: their menu sits at the bottom, within thumb reach.
export function PatientBottomBar() {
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
