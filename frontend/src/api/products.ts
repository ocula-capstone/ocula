import { api } from '@/api/client';
import type { ProductCategory, ProductChoice } from '@/types/clinic';

// The products endpoint, and a product as an order picks it: its price and the stock at the branch.

interface ApiProduct {
  id: string;
  name: string;
  brand: string | null;
  category: ProductCategory;
  price: number;
  stocked: boolean;
  stock: { branch: { id: string }; quantity: number }[];
}

// Active products with the stock at `branchId`: those matching `search` (name, brand or SKU), of
// one category when given ('frame', 'lens'). shortcut: the first 100; page through them if the
// catalog grows past that.
export const listProducts = (
  { search = '', category }: { search?: string; category?: string },
  branchId: string | undefined,
) =>
  api<{ items: ApiProduct[] }>(
    `/products?${new URLSearchParams({
      search,
      isActive: 'true',
      pageSize: '100',
      ...(category && { category }),
    })}`,
  ).then((res) =>
    res.items.map((p): ProductChoice => ({
      id: p.id,
      name: p.brand ? `${p.brand} ${p.name}` : p.name,
      category: p.category,
      price: p.price,
      inStock: p.stocked ? (p.stock.find((s) => s.branch.id === branchId)?.quantity ?? 0) : null,
    })),
  );
