import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { LOGIN_PATH } from '@/features/auth/authContext';

const SITE = [
  { to: '/', label: 'Home' },
  { to: '/services', label: 'Services' },
  { to: '/frames', label: 'Frames' },
  { to: '/branches', label: 'Branches' },
  { to: '/doctors', label: 'Doctors' },
];

const footerLink =
  'inline-flex min-h-11 items-center rounded-lg px-1 hover:text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none';

// The frame of every public page: its title, then the page, then the footer with the site's pages.
// The footer is how staff, optometrists and the admin reach their sign-in: the patient one never
// links to it.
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
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-6 lg:px-6">
        <PageHeader title={title} description={description} />
        {children}
      </main>
      <footer className="border-t border-line px-6 py-4 text-center text-sm text-subtle">
        <nav aria-label="Site" className="flex flex-wrap justify-center gap-x-4">
          {SITE.map((s) => (
            <Link key={s.to} to={s.to} className={footerLink}>
              {s.label}
            </Link>
          ))}
          <Link to={LOGIN_PATH.clinic} className={footerLink}>
            Clinic staff sign-in
          </Link>
        </nav>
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
