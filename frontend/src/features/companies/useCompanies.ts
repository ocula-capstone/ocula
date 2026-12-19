import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { searchCompanies } from '@/api/catalog';
import { listCompanies, mergeCompany, removeCompany } from '@/api/companies';
import { listPatients } from '@/api/patients';
import { showUndo } from '@/lib/undoToast';
import { useDebounced } from '@/lib/useDebounced';
import { useRefresh } from '@/lib/useRefresh';
import type { Company } from '@/types/clinic';

// The company list, kept under 'companies'; merging (which also moves patients) and removing one.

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

// A company's patients, A–Z. shortcut: the first 100; page through them if a company has more.
export function useCompanyPatients(companyId: string) {
  return useQuery({
    queryKey: ['patients', 'company', companyId],
    queryFn: () => listPatients({ companyId, sort: 'name', page: 1, pageSize: 100 }),
  });
}

// /register/company's search (no sign-in): asked once 3+ letters are typed and typing pauses.
export function useCompanySearch(text: string) {
  const search = useDebounced(text.trim(), 300);
  return useQuery({
    queryKey: ['companies', 'search', search],
    queryFn: () => searchCompanies(search),
    enabled: search.length >= 3,
  });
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
