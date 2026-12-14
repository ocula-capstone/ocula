import { api } from '@/api/client';
import type { ProductCategory, StockRow } from '@/types/clinic';

// The inventory endpoints: each product's stock at a branch (services have none).

interface ApiStock {
  product: {
    id: string;
    sku: string;
    name: string;
    category: ProductCategory;
    brand: string | null;
    price: number;
    isActive: boolean;
  };
  branch: { id: string };
  quantity: number;
  reorderLevel: number;
  isLow: boolean;
}

const toStockRow = (s: ApiStock): StockRow => ({
  productId: s.product.id,
  sku: s.product.sku,
  name: s.product.brand ? `${s.product.brand} ${s.product.name}` : s.product.name,
  category: s.product.category,
  price: s.product.price,
  active: s.product.isActive,
  branchId: s.branch.id,
  quantity: s.quantity,
  reorderLevel: s.reorderLevel,
  low: s.isLow,
});

// The stock of the products still sold, at a branch (every branch you work at when none is given),
// by name. shortcut: the first 100 rows; page through them if a branch ever stocks more products
// than that.
export const listStock = (branchId: string | undefined) =>
  api<{ items: ApiStock[] }>(
    `/inventory?${new URLSearchParams({
      pageSize: '100',
      isActive: 'true',
      ...(branchId && { branchId }),
    })}`,
  ).then((res) => res.items.map(toStockRow));

// A change to one product's stock at one branch. The server answers 409 insufficient_stock (more
// out than there is), not_stocked (a service) or product_inactive (adding to a removed product),
// and 422 with the field for a bad number or a missing reason.
type At = { branchId: string; productId: string };

// A delivery came in; `reason` is an optional note (supplier, delivery number).
export const receiveStock = (c: At & { quantity: number; reason: string }) =>
  api<ApiStock>('/inventory/receive', {
    method: 'POST',
    body: { ...c, reason: c.reason || undefined },
  }).then(toStockRow);

// The count put right, with the reason (broken, lost, counted wrong). Never 0.
export const adjustStock = (c: At & { quantityChange: number; reason: string }) =>
  api<ApiStock>('/inventory/adjust', { method: 'POST', body: c }).then(toStockRow);

// Stock sent from a branch you work at to another, in one step.
export const transferStock = (c: {
  productId: string;
  fromBranchId: string;
  toBranchId: string;
  quantity: number;
  reason: string;
}) =>
  api<{ from: ApiStock; to: ApiStock }>('/inventory/transfer', {
    method: 'POST',
    body: { ...c, reason: c.reason || undefined },
  }).then((res) => toStockRow(res.from));

// Low stock from here down (0 to 1,000).
export const setReorderLevel = (c: At & { reorderLevel: number }) =>
  api<ApiStock>('/inventory/reorder-level', { method: 'PUT', body: c }).then(toStockRow);

// One change in a product's stock history.
export type MovementType =
  'receive' | 'sale' | 'adjustment' | 'return' | 'transfer_in' | 'transfer_out';
interface ApiMovement {
  id: string;
  type: MovementType;
  quantityChange: number;
  reason: string | null;
  createdBy: { fullName: string } | null;
  createdAt: string;
}
interface Movement {
  id: string;
  type: MovementType;
  change: number;
  reason: string | null;
  by: string | null;
  at: string;
}

// A product's stock history at a branch, newest first. shortcut: the newest 50; add "Show older"
// if staff need to look further back.
export const listMovements = (branchId: string, productId: string) =>
  api<{ items: ApiMovement[] }>(
    `/inventory/movements?${new URLSearchParams({ branchId, productId, pageSize: '50' })}`,
  ).then((res) =>
    res.items.map((m): Movement => ({
      id: m.id,
      type: m.type,
      change: m.quantityChange,
      reason: m.reason,
      by: m.createdBy?.fullName ?? null,
      at: m.createdAt,
    })),
  );
