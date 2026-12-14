import { useQuery } from '@tanstack/react-query';
import { listProducts } from '@/api/products';
import { useBranch } from '@/features/branches/branchContext';
import { useDebounced } from '@/lib/useDebounced';

// The products New order picks from (GET /products), with the stock at the branch being worked in.

// The products matching what is typed.
export function useProductSearch(q: string) {
  const { current } = useBranch();
  const searched = useDebounced(q.trim(), 300);
  const result = useQuery({
    queryKey: ['products', current?.id ?? 'all', 'search', searched],
    queryFn: () => listProducts({ search: searched }, current?.id),
    enabled: searched !== '',
  });
  return {
    matches: result.data ?? [],
    searching: q.trim() !== searched || result.isFetching,
    error: result.error,
  };
}

// Every product of one category ('frame', 'lens'), for a dropdown.
export function useCategoryProducts(category: string) {
  const { current } = useBranch();
  const result = useQuery({
    queryKey: ['products', current?.id ?? 'all', category],
    queryFn: () => listProducts({ category }, current?.id),
  });
  return { products: result.data ?? [], isLoading: result.isPending, error: result.error };
}
