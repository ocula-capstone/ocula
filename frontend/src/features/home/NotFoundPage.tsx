import { Link } from 'react-router';
import { primaryButton } from '@/components/buttons';
import { EmptyState } from '@/components/EmptyState';
import { ROLE_HOME, useAuth } from '@/features/auth/authContext';

// Any address the router does not know, signed in or not: back to the user's own home.
export function NotFoundPage() {
  const { user } = useAuth();
  return (
    <main aria-label="Page not found" className="grid min-h-screen place-items-center bg-page p-4">
      <h1 className="sr-only">Page not found</h1>
      <EmptyState
        title="Page not found"
        description="This page does not exist or has moved."
        action={
          <Link to={user ? ROLE_HOME[user.role] : '/'} className={primaryButton}>
            Go to home
          </Link>
        }
      />
    </main>
  );
}
