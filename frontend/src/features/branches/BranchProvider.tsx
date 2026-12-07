import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useAuth } from '@/features/auth/authContext';
import {
  BranchContext,
  useBranches,
  type BranchContextValue,
} from '@/features/branches/branchContext';
import { readSaved, writeSaved } from '@/lib/storage';
import type { BranchRef } from '@/types/branch';

const storageKey = (userId: string) => `ocula.branch.${userId}`;

// The stored branch if the user still works there, otherwise the first one.
function pickBranch(available: BranchRef[], storedId: string | null): BranchRef | null {
  return available.find((b) => b.id === storedId) ?? available[0] ?? null;
}

export function BranchProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const { data: allBranches } = useBranches(isAdmin);

  const branches = useMemo<BranchRef[]>(
    () => (isAdmin ? (allBranches ?? []) : (user?.branches ?? [])),
    [isAdmin, allBranches, user?.branches],
  );

  const userId = user?.id;
  // The branch picked this session, tagged with who picked it so the next user never inherits it.
  // Before any pick, the saved choice from localStorage is used.
  const [chosen, setChosen] = useState<{ userId: string; branchId: string } | null>(null);
  const storedId = useMemo(() => {
    if (!userId) return null;
    return chosen?.userId === userId ? chosen.branchId : readSaved(storageKey(userId));
  }, [userId, chosen]);

  const current = pickBranch(branches, storedId);

  const setCurrent = useCallback(
    (id: string) => {
      if (!userId || !branches.some((b) => b.id === id)) return;
      writeSaved(storageKey(userId), id); // best effort: else it lasts this visit only
      setChosen({ userId, branchId: id });
    },
    [userId, branches],
  );

  const value = useMemo<BranchContextValue>(
    () => ({ branches, current, setCurrent }),
    [branches, current, setCurrent],
  );

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
}
