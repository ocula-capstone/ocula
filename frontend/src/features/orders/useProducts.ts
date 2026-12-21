import { useQueries } from '@tanstack/react-query';
import { listProducts } from '@/api/products';
import { branchQuery, useBranch } from '@/features/branches/branchContext';
import { isShades } from '@/features/orders/rules';
import type { ProductCategory } from '@/types/clinic';

// The products New order picks from (GET /products), with the stock at the branch being worked in.

// Every product of one kind, for a dropdown. Shades have their own category now, but shades still
// filed as frames (named "… shades") count as shades until they are moved, so the frame and shades
// lists both read the frames.
export function useKindProducts(kind: ProductCategory) {
  const { current } = useBranch();
  const categories = kind === 'shades' ? ['shades', 'frame'] : [kind];
  const results = useQueries({
    queries: categories.map((category) => ({
      ...branchQuery('products', current?.id, category),
      queryFn: () => listProducts({ category }, current?.id),
    })),
  });
  const all = results.flatMap((r) => r.data ?? []);
  return {
    products:
      kind === 'frame' || kind === 'shades'
        ? all.filter((p) => isShades(p) === (kind === 'shades'))
        : all,
    isLoading: results.some((r) => r.isPending),
    error: results.find((r) => r.error)?.error ?? null,
  };
}
