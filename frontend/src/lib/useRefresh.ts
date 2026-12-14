import { useQueryClient } from '@tanstack/react-query';

// After a change: reloads every list kept under these first keys (e.g. 'orders', 'patients').
export function useRefresh(...keys: string[]) {
  const queryClient = useQueryClient();
  return () => Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}
