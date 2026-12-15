import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { listCompanies, mergeCompany, removeCompany } from '@/api/companies';
import { showUndo } from '@/lib/undoToast';
import { useDebounced } from '@/lib/useDebounced';
import { useRefresh } from '@/lib/useRefresh';
import type { Company } from '@/types/clinic';

// The company list, kept under 'companies'; merging and removing one. Both change which company
// patients show, so 'patients' reloads too.

export function useCompanies(query: string) {
  const search = useDebounced(query.trim(), 300);
  const result = useQuery({
    queryKey: ['companies', search],
    queryFn: () => listCompanies(search),
    placeholderData: keepPreviousData,
  });
  return {
    companies: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

export function useMergeCompany(from: Company, onDone: () => void) {
  const refresh = useRefresh('companies', 'patients');
  return useMutation({
    mutationFn: (into: Company) => mergeCompany(from.id, into.id),
    onSuccess: (kept) => {
      showUndo(`${from.name} merged into ${kept.name}`);
      onDone();
    },
    onSettled: refresh,
  });
}

export function useRemoveCompany(company: Company, onDone: () => void) {
  const refresh = useRefresh('companies');
  return useMutation({
    mutationFn: () => removeCompany(company.id),
    onSuccess: () => {
      showUndo(`${company.name} removed`);
      onDone();
    },
    onSettled: refresh,
  });
}
