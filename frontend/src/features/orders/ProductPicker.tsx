import { useState, type ReactNode } from 'react';
import { FormSelect } from '@/components/FormField';
import { SearchBox } from '@/components/SearchBox';
import { stockWords } from '@/features/orders/format';
import { useCategoryProducts, useProductSearch } from '@/features/orders/useBilling';
import { formatPeso } from '@/lib/money';
import type { ProductChoice } from '@/types/clinic';

// Picking products for an order: a search over every product with the card of a picked one (other
// items), and a dropdown for one product of a kind (the frame, the lenses).

export function ProductSearch({
  label,
  onPick,
}: {
  label: string;
  onPick: (product: ProductChoice) => void;
}) {
  const [query, setQuery] = useState('');
  const { matches, searching } = useProductSearch(query);
  return (
    <div className="flex flex-col gap-2">
      <SearchBox label={label} value={query} onChange={setQuery} className="sm:w-full" />
      {query.trim() && (
        <ul aria-live="polite" className="rounded-xl border border-line text-sm">
          {matches.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  onPick(p);
                }}
                className="flex w-full justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-page"
              >
                <span className="font-medium text-ink">{p.name}</span>
                <span className="shrink-0 text-subtle">
                  {formatPeso(p.price)} · {stockWords(p)}
                </span>
              </button>
            </li>
          ))}
          {!searching && matches.length === 0 && (
            <li className="px-3.5 py-2.5 text-subtle">No product found</li>
          )}
        </ul>
      )}
    </div>
  );
}

// A picked product: its name, stock and price, with its action (Change, or Remove).
export function PickedProduct({ product, action }: { product: ProductChoice; action: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">{product.name}</p>
        <p className="text-[13px] text-subtle">{stockWords(product)}</p>
      </div>
      <span className="tabular-nums">{formatPeso(product.price)}</span>
      {action}
    </div>
  );
}

// One product of a kind (the frame, the lenses) from a dropdown of the whole category, each with its
// price and stock here. What is out of stock shows but cannot be picked.
export function ProductSelect({
  label,
  none,
  category,
  value,
  onChange,
}: {
  label: string;
  // The empty choice, e.g. "No lenses".
  none: string;
  category: string;
  value: ProductChoice | null;
  onChange: (product: ProductChoice | null) => void;
}) {
  const products = useCategoryProducts(category);
  return (
    <FormSelect
      label={label}
      name={`order-${category}`}
      value={value?.id ?? ''}
      onChange={(e) => onChange(products.find((p) => p.id === e.target.value) ?? null)}
    >
      <option value="">{none}</option>
      {products.map((p) => (
        <option key={p.id} value={p.id} disabled={p.inStock === 0}>
          {p.name} · {formatPeso(p.price)} · {stockWords(p)}
        </option>
      ))}
    </FormSelect>
  );
}
