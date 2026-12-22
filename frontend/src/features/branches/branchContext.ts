import { useQuery } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { listBranches } from '@/api/branches';
import { formatManilaToday } from '@/lib/dates';
import type { BranchRef } from '@/types/clinic';

export interface BranchContextValue {
  // Branches this person can work at (admin: all of them).
  branches: BranchRef[];
  // The branch being worked in. null when the person has no branch (e.g. a patient).
  current: BranchRef | null;
  // Ignored when the person does not work at that branch.
  setCurrent: (id: string) => void;
}

export const BranchContext = createContext<BranchContextValue | null>(null);

export function useBranch() {
  const ctx = useContext(BranchContext);
  if (!ctx) throw new Error('useBranch must be used inside <BranchProvider>');
  return ctx;
}

// placeholderData for a list keyed ['resource', branch, …]: the rows on screen stay while another
// page or search loads, but one branch's rows never show under another.
const keepSameBranch =
  (branch: string) =>
  <T>(rows: T | undefined, query?: { queryKey: readonly unknown[] }) =>
    query?.queryKey[1] === branch ? rows : undefined;

// A branch list's query key, ['resource', branch or 'all', …rest], with keepSameBranch to match.
export const branchQuery = (
  resource: string,
  branchId: string | undefined,
  ...rest: unknown[]
) => ({
  queryKey: [resource, branchId ?? 'all', ...rest],
  placeholderData: keepSameBranch(branchId ?? 'all'),
});

// "Wednesday, November 25 · MRB Optical Clinic Pasay" for page headers; the date alone without a
// branch.
export function useTodayLine(): string {
  const { current } = useBranch();
  return [formatManilaToday(), current?.name].filter(Boolean).join(' · ');
}

// The branch being worked in closes at ("17:00", Manila), once the branches have loaded.
export function useClosingTime(): string | undefined {
  const { current } = useBranch();
  return useBranches().data?.find((b) => b.id === current?.id)?.closingTime;
}

// Every branch of the clinic (GET /branches), cached under one key for all the screens that list
// them.
export const useBranches = (enabled = true) =>
  useQuery({ queryKey: ['branches'], queryFn: listBranches, enabled });
