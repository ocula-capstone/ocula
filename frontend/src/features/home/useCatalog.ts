import { useQuery } from '@tanstack/react-query';
import { listDoctors } from '@/api/schedules';
import { loadOf } from '@/lib/useRefresh';

// The public site's doctors (no sign-in). The same key as Doctor hours' doctor list, so the two share one copy.
export function useDoctors() {
  const result = useQuery({ queryKey: ['doctors'], queryFn: listDoctors });
  return { doctors: result.data ?? [], ...loadOf(result) };
}
