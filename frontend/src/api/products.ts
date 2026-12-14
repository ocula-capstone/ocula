import { api } from '@/api/client';
import type { ProductChoice } from '@/types/clinic';

// The products endpoint, and a product as an order picks it: its price and the stock at the branch.

interface ApiProduct {
  id: string;
  name: string;
  brand: string | null;
  category: string;
  price: number;
  stocked: boolean;
  stock: { branch: { id: string }; quantity: number }[];
}

// Active products with the stock at `branchId`: those matching `search` (name, brand or SKU), of
// one category when given ('frame', 'lens'). A search shows the first 8; a whole category (no
// search) the first 100. shortcut: 100 frames or lenses per category; page through them if the
// catalog grows past that.
export const listProducts = (
  { search = '', category }: { search?: string; category?: string },
  branchId: string | undefined,
) =>
  api<{ items: ApiProduct[] }>(
    `/products?${new URLSearchParams({
      search,
      isActive: 'true',
      pageSize: search ? '8' : '100',
      ...(category && { category }),
    })}`,
  ).then((res) =>
    res.items.map((p): ProductChoice => ({
      id: p.id,
      name: p.brand ? `${p.brand} ${p.name}` : p.name,
      price: p.price,
      inStock: p.stocked ? (p.stock.find((s) => s.branch.id === branchId)?.quantity ?? 0) : null,
    })),
  );
