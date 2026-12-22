import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { LOGIN_PATH } from '@/features/auth/authContext';
import { cn } from '@/lib/utils';

const SITE = [
  { to: '/', label: 'Home' },
  { to: '/services', label: 'Services' },
  { to: '/branches', label: 'Branches' },
  { to: '/doctors', label: 'Doctors' },
  { to: '/about', label: 'About us' },
  { to: '/contact', label: 'Contact' },
];

const siteLink =
  'inline-flex min-h-11 shrink-0 items-center rounded-lg px-2 text-sm font-medium text-subtle hover:text-brand-link focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none';

// The frame of every public page: the top bar with the site's pages, the title, then the page. The
// footer is how staff, optometrists and the admin reach their sign-in: the patient one never links
// to it.
export function PublicPage({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 px-4 py-2 lg:px-6">
          <Link to="/" className="min-h-11 content-center font-semibold text-ink">
            MRB Optical Clinic
          </Link>
          <Link to={LOGIN_PATH.patient} className={cn(siteLink, 'ml-auto lg:order-last')}>
            Log in
          </Link>
          {/* Phones swipe the row sideways rather than wrap it. */}
          <nav aria-label="Site" className="-mx-2 flex w-full overflow-x-auto lg:w-auto">
            {SITE.map((s) => (
              <NavLink
                key={s.to}
                to={s.to}
                end
                className={({ isActive }) => cn(siteLink, isActive && 'text-brand-link')}
              >
                {s.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-6 lg:px-6">
        <PageHeader title={title} description={description} />
        {children}
      </main>
      <footer className="border-t border-line px-6 py-4 text-center text-sm text-subtle">
        <Link to={LOGIN_PATH.clinic} className={siteLink}>
          Clinic staff sign-in
        </Link>
      </footer>
    </div>
  );
}

// A spot waiting on the clinic's own words (never written by us), marked so it is not mistaken
// for real content.
export function TeamNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-ink">{children}</p>
  );
}
