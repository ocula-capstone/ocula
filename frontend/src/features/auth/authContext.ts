import { createContext, useCallback, useContext } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type {
  AuthUser,
  CodeStep,
  LoginPortal,
  LoginRequest,
  RegisterRequest,
  Role,
  VerifyLoginRequest,
} from '@/types/auth';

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

// Patients sign in on /login, clinic accounts on /clinic/login: the server refuses the other page.
export const LOGIN_PATH: Record<LoginPortal, string> = {
  patient: '/login',
  clinic: '/clinic/login',
};
export const loginPathFor = (role: Role | undefined) =>
  LOGIN_PATH[role && role !== 'patient' ? 'clinic' : 'patient'];

// Where a signed-in user changes their password (a temporary one must be changed first).
export const changePasswordPath = (role: Role) => `${ROLE_HOME[role]}/change-password`;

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
  // Clinic accounts get a CodeStep (a code was emailed) unless this device is remembered.
  login: (data: LoginRequest) => Promise<AuthUser | CodeStep>;
  // Finishes a clinic sign-in with the emailed code.
  verifyLogin: (data: VerifyLoginRequest) => Promise<AuthUser>;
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

// logout() clears the session synchronously; going to the login page in the same tick stops
// RequireRole from redirecting there first with a "remembered" page.
export function useSwitchAccount() {
  const { user, switchAccount } = useAuth();
  const navigate = useNavigate();
  return () => {
    switchAccount();
    navigate(loginPathFor(user?.role), { replace: true });
  };
}

// `idle`: signed out for being idle, which the login page says. Stable while the role stays, so an
// effect can depend on it.
export function useSignOut() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const role = user?.role;
  return useCallback(
    (idle = false) => {
      void logout();
      navigate(loginPathFor(role), { replace: true, ...(idle && { state: { idle } }) });
    },
    [logout, navigate, role],
  );
}
