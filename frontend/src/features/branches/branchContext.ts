import { createContext, useContext } from 'react';
import { formatManilaToday } from '@/lib/dates';
import type { BranchRef } from '@/types/branch';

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

// "Wednesday, November 25 · MRB Optical Clinic Pasay" for page headers; the date alone without a branch.
export function useTodayLine(): string {
  const { current } = useBranch();
  return [formatManilaToday(), current?.name].filter(Boolean).join(' · ');
}
