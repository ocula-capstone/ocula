import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { listAuditLog, type AuditQuery } from '@/api/audit';

// One page of the audit log, kept under 'audit-logs'; the page on screen stays while the next loads.
export function useAuditLog(q: AuditQuery) {
  const result = useQuery({
    queryKey: ['audit-logs', q],
    queryFn: () => listAuditLog(q),
    placeholderData: keepPreviousData,
  });
  return {
    entries: result.data?.items ?? [],
    total: result.data?.total ?? 0,
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}
