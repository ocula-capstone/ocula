import { Link } from 'react-router';
import { LOGIN_PATH } from '@/features/auth/authContext';

// The public landing page. shortcut: only the title and the footer until the public site is built.
// The footer is how staff, optometrists and the admin reach their sign-in: the patient one never
// links to it.
export function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <h1 className="p-6 text-2xl font-semibold text-ink">Home</h1>
      <footer className="mt-auto border-t border-line px-6 py-4 text-center text-sm text-subtle">
        <Link
          to={LOGIN_PATH.clinic}
          className="inline-flex min-h-11 items-center rounded-lg px-1 hover:text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
        >
          Clinic staff sign-in
        </Link>
      </footer>
    </div>
  );
}
