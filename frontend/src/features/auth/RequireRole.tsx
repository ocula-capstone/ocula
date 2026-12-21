import { Navigate, Outlet, useLocation } from 'react-router';
import { ErrorState, Loading } from '@/components/EmptyState';
import { changePasswordPath, loginPathFor, ROLE_HOME, useAuth } from '@/features/auth/authContext';
import type { Role } from '@/types/auth';

export function RequireRole({ role }: { role: Role }) {
  const { user, isLoading, unavailable, retry } = useAuth();
  const { pathname, search } = useLocation();
  if (isLoading) return <Loading className="p-6" />;
  // The server could not be reached while restoring a saved session: keep it, offer a retry.
  if (unavailable && !user) {
    return (
      <div className="p-6">
        <ErrorState error={null} onRetry={retry} />
      </div>
    );
  }
  // Signed out: remember the page so login can return here.
  if (!user)
    return <Navigate to={loginPathFor(role)} state={{ from: pathname + search }} replace />;
  // Signed in with another role: send them to their own area, not the login page.
  if (user.role !== role) return <Navigate to={ROLE_HOME[user.role]} replace />;
  // A temporary password (issued by staff or admin) must be changed before anything else.
  const changePath = changePasswordPath(user.role);
  if (user.mustChangePassword && pathname !== changePath) {
    return <Navigate to={changePath} replace />;
  }
  return <Outlet />;
}
