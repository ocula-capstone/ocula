import type { ReactNode } from 'react';
import { errorMessage } from '@/api/client';
import { FormSelect } from '@/components/FormField';
import { stockWords } from '@/features/orders/format';
import { useKindProducts } from '@/features/orders/useProducts';
import { formatPeso } from '@/lib/money';
import type { ProductCategory, ProductChoice } from '@/types/clinic';

// Picking products for an order: a dropdown for one product of a kind, and the card of a picked
// other item.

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

// One product of a kind (the frame, the shades, the lenses, or an other item to add) from a
// dropdown, each with its price and stock here. What is out of stock shows but cannot be picked.
export function ProductSelect({
  label,
  none,
  kind,
  value,
  onChange,
}: {
  label: string;
  // The empty choice, e.g. "No lenses".
  none: string;
  kind: ProductCategory;
  value: ProductChoice | null;
  onChange: (product: ProductChoice | null) => void;
}) {
  const { products, isLoading, error } = useKindProducts(kind);
  return (
    <FormSelect
      label={label}
      name={`order-${kind}`}
      value={value?.id ?? ''}
      error={error ? errorMessage(error) : undefined}
      onChange={(e) => onChange(products.find((p) => p.id === e.target.value) ?? null)}
    >
      <option value="">{isLoading ? 'Loading…' : none}</option>
      {products.map((p) => (
        <option key={p.id} value={p.id} disabled={p.inStock === 0}>
          {p.name} · {formatPeso(p.price)} · {stockWords(p)}
        </option>
      ))}
    </FormSelect>
  );
}
