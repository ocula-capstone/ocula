import { useQuery } from '@tanstack/react-query';
import { listDoctors, listFrames } from '@/api/catalog';
import { loadOf } from '@/lib/load';

// The public site's data, from the catalog routes that need no sign-in.

export function useFrames() {
  const result = useQuery({ queryKey: ['catalog', 'frames'], queryFn: listFrames });
  return { frames: result.data ?? [], ...loadOf(result) };
}

// The same key as Doctor hours' doctor list, so the two share one copy.
export function useDoctors() {
  const result = useQuery({ queryKey: ['doctors'], queryFn: listDoctors });
  return { doctors: result.data ?? [], ...loadOf(result) };
}
