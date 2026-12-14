import { useQueries, useQuery } from '@tanstack/react-query';
import { listProducts } from '@/api/products';
import { useBranch } from '@/features/branches/branchContext';
import { isOtherItem, isShades } from '@/features/orders/rules';
import { useDebounced } from '@/lib/useDebounced';

// The products New order picks from (GET /products), with the stock at the branch being worked in.

// The first 8 products matching what is typed, other than frames, shades and lenses (the Other
// items search: those have their own dropdowns). They are dropped from up to 100 matches, so a
// word that matches many lenses ("lens") still finds the contact lenses and solutions.
export function useProductSearch(q: string) {
  const { current } = useBranch();
  const searched = useDebounced(q.trim(), 300);
  const result = useQuery({
    queryKey: ['products', current?.id ?? 'all', 'search', searched],
    queryFn: () => listProducts({ search: searched }, current?.id),
    enabled: searched !== '',
  });
  return {
    matches: (result.data ?? []).filter(isOtherItem).slice(0, 8),
    searching: q.trim() !== searched || result.isFetching,
    error: result.error,
  };
}

export type ProductKind = 'frame' | 'shades' | 'lens';

// Every product of one kind, for a dropdown. Shades have their own category now, but shades still
// filed as frames (named "… shades") count as shades until they are moved, so the frame and shades
// lists both read the frames.
export function useKindProducts(kind: ProductKind) {
  const { current } = useBranch();
  const categories =
    kind === 'lens' ? ['lens'] : kind === 'shades' ? ['shades', 'frame'] : ['frame'];
  const results = useQueries({
    queries: categories.map((category) => ({
      queryKey: ['products', current?.id ?? 'all', category],
      queryFn: () => listProducts({ category }, current?.id),
    })),
  });
  const all = results.flatMap((r) => r.data ?? []);
  return {
    products: kind === 'lens' ? all : all.filter((p) => isShades(p) === (kind === 'shades')),
    isLoading: results.some((r) => r.isPending),
    error: results.find((r) => r.error)?.error ?? null,
  };
}
