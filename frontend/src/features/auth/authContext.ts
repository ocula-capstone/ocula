import { createContext, useContext } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { AuthUser, LoginRequest, RegisterRequest, Role } from '@/types/auth';

export const ROLE_HOME: Record<Role, string> = {
  admin: '/admin',
  staff: '/staff',
  optometrist: '/doctor',
  patient: '/me',
};

// Where a signed-in user lands: the page RequireRole remembered, if it is in their own area.
export function landingFor(role: Role, from: unknown) {
  const home = ROLE_HOME[role];
  return typeof from === 'string' && (from === home || from.startsWith(`${home}/`)) ? from : home;
}

// The page RequireRole remembered when it sent a signed-out visitor to login or register.
export const useFromState = () => (useLocation().state as { from?: string } | null)?.from;

export interface AuthContextValue {
  user: AuthUser | null;
  // true until the first GET /auth/me on page load has settled
  isLoading: boolean;
  // The server could not be reached (offline, or it failed) while restoring a saved session. The
  // session is kept: show a retry, never the login page.
  unavailable: boolean;
  retry: () => void;
  login: (data: LoginRequest) => Promise<AuthUser>;
  register: (data: RegisterRequest) => Promise<AuthUser>;
  logout: () => Promise<void>;
  // Signs out of this tab only, so another account can sign in here; other tabs stay signed in.
  switchAccount: () => void;
  // Call after the server accepted a password change: the temporary-password flag is now off.
  passwordChanged: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

// logout() clears the session synchronously; going to /login in the same tick stops
// RequireRole from redirecting there first with a "remembered" page.
export function useSwitchAccount() {
  const { switchAccount } = useAuth();
  const navigate = useNavigate();
  return () => {
    switchAccount();
    navigate('/login', { replace: true });
  };
}

export function useSignOut() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  return () => {
    void logout();
    navigate('/login', { replace: true });
  };
}
