import { Plus } from 'lucide-react';
import { useState } from 'react';
import { primaryButton, rowAction } from '@/components/buttons';
import { ErrorState, Loading } from '@/components/EmptyState';
import { FilterTabs } from '@/components/FilterTabs';
import { FormCheck } from '@/components/FormField';
import { MoreMenu, MoreMenuItem } from '@/components/MoreMenu';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { SearchBox } from '@/components/SearchBox';
import { useAuth } from '@/features/auth/authContext';
import { ROLE_LABEL } from '@/app/nav';
import { lastLoginWords } from '@/features/users/format';
import { canResetOrDisable, notSignedInYet } from '@/features/users/rules';
import { ResetUserPasswordDialog, UserDialog } from '@/features/users/UserDialogs';
import { useSetActive, useUsers } from '@/features/users/useUsers';
import { plural } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import type { StaffAccount } from '@/types/auth';

// The role tabs, named as roles are everywhere else (ROLE_LABEL).
const ROLES = ['staff', 'optometrist', 'admin'] as const;
const TABS = ['All', ...ROLES.map((r) => ROLE_LABEL[r])];
const roleOf = (tab: string) => ROLES.find((r) => ROLE_LABEL[r] === tab);

// The admin's list of clinic accounts: who they are, their role and branches, and when they last
// signed in. New user makes a staff member or optometrist and shows their one-time password once;
// each one can be edited, given a new password, or disabled (Undo in the toast). The admin account
// only has Edit, for its name, email and phone: the server refuses anything else.
export function UsersPage() {
  const [tab, setTab] = useState('All');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<
    { kind: 'new' } | { kind: 'edit' | 'reset'; user: StaffAccount } | null
  >(null);
  const [waiting, setWaiting] = useState(false);
  const list = useUsers(roleOf(tab), query);
  const { isLoading, error, retry } = list;
  const users = waiting ? list.users.filter(notSignedInYet) : list.users;

  return (
    <>
      <PageHeader
        title="Users"
        description={isLoading ? 'Loading…' : plural(users.length, 'account')}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <SearchBox label="Search name, email or phone" value={query} onChange={setQuery} />
            <button
              type="button"
              onClick={() => setOpen({ kind: 'new' })}
              className={primaryButton}
            >
              <Plus aria-hidden className="size-4" />
              New user
            </button>
          </div>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs label="Role" options={TABS} value={tab} onChange={setTab} />
        <FormCheck label="Not signed in yet" checked={waiting} onChange={setWaiting} />
      </div>
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : (
        <Panel title="Accounts" count={isLoading ? undefined : users.length}>
          {isLoading && <Loading className="px-2 py-3" />}
          {!isLoading && users.length === 0 && <PanelEmpty>No accounts match.</PanelEmpty>}
          <ul className="divide-y divide-line">
            {users.map((u) => (
              <UserRow
                key={u.id}
                user={u}
                onEdit={() => setOpen({ kind: 'edit', user: u })}
                onReset={() => setOpen({ kind: 'reset', user: u })}
              />
            ))}
          </ul>
        </Panel>
      )}
      {open?.kind === 'new' && <UserDialog onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && <UserDialog editing={open.user} onClose={() => setOpen(null)} />}
      {open?.kind === 'reset' && (
        <ResetUserPasswordDialog user={open.user} onClose={() => setOpen(null)} />
      )}
    </>
  );
}

// One account: name and status, role and branches, contact, last sign-in, and its actions.
function UserRow({
  user,
  onEdit,
  onReset,
}: {
  user: StaffAccount;
  onEdit: () => void;
  onReset: () => void;
}) {
  const me = useAuth().user;
  const setActive = useSetActive();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium text-ink">
          {user.fullName}
          {!user.isActive && (
            <span className="ml-2 rounded-full bg-neutral-line px-2 py-0.5 text-xs font-semibold text-subtle">
              Disabled
            </span>
          )}
        </p>
        <p className="text-[13px] text-subtle">
          {[ROLE_LABEL[user.role], user.branches.map((b) => b.name).join(', ')]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p className="text-[13px] text-subtle">
          {[user.email, user.phone && formatPhone(user.phone)].filter(Boolean).join(' · ')}
        </p>
        <p className="text-[13px] text-subtle">
          {user.mustChangePassword
            ? 'Has not changed the one-time password yet'
            : lastLoginWords(user)}
        </p>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`Edit ${user.fullName}`}
          onClick={onEdit}
          className={rowAction}
        >
          Edit
        </button>
        {canResetOrDisable(user) && (
          <MoreMenu label={`More for ${user.fullName}`}>
            <MoreMenuItem onClick={onReset}>Reset password</MoreMenuItem>
            {user.id !== me?.id && (
              <MoreMenuItem
                danger={user.isActive}
                disabled={setActive.isPending}
                onClick={() => setActive.mutate({ user, isActive: !user.isActive })}
              >
                {user.isActive ? 'Disable account' : 'Enable account'}
              </MoreMenuItem>
            )}
          </MoreMenu>
        )}
      </div>
    </li>
  );
}
