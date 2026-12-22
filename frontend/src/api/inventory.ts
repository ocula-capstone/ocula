import { api } from '@/api/client';
import type { ProductCategory, StockRow, ProductChoice } from '@/types/clinic';

// The inventory endpoints: each product's stock at a branch (services have none).

interface ApiStock {
  product: {
    id: string;
    sku: string;
    name: string;
    category: ProductCategory;
    brand: string | null;
    price: number;
  };
  branch: { id: string };
  quantity: number;
  reorderLevel: number;
  isLow: boolean;
}

const toStockRow = (s: ApiStock): StockRow => ({
  productId: s.product.id,
  sku: s.product.sku,
  name: productName(s.product.brand, s.product.name),
  category: s.product.category,
  price: s.product.price,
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

// A product as the screens name it: its brand first when it has one ("Ray-Ban RB2140").
const productName = (brand: string | null, name: string) => (brand ? `${brand} ${name}` : name);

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
      name: productName(p.brand, p.name),
      category: p.category,
      price: p.price,
      inStock: p.stocked ? (p.stock.find((s) => s.branch.id === branchId)?.quantity ?? 0) : null,
    })),
  );

// A new product. Frames and shades may carry their frame details; `cost` is the buying cost, which
// only admins and doctors see. 409 sku_taken; 422 with the field for a bad value.
export interface NewProduct {
  sku: string;
  name: string;
  category: ProductCategory;
  brand: string | null;
  price: number;
  // Left out by staff, who do not see it.
  cost?: number | null;
  frameModel: string | null;
  frameColor: string | null;
  frameSize: string | null;
  frameMaterial: string | null;
  frameShape: string | null;
}
export const createProduct = (product: NewProduct) =>
  api<{ id: string }>('/products', { method: 'POST', body: product }).then((p) => p.id);

// One product as its edit window shows it. `cost` is null for staff (the server sends it only to
// admins and doctors).
export interface ProductDetails extends NewProduct {
  id: string;
}
interface ApiProductDetails {
  id: string;
  sku: string;
  name: string;
  category: ProductCategory;
  brand: string | null;
  price: number;
  cost?: number | null;
  frame: Record<
    'frameModel' | 'frameColor' | 'frameSize' | 'frameMaterial' | 'frameShape',
    string | null
  > | null;
}
export const getProduct = (id: string) =>
  api<ApiProductDetails>(`/products/${id}`).then((p): ProductDetails => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    brand: p.brand,
    price: p.price,
    cost: p.cost ?? null,
    frameModel: p.frame?.frameModel ?? null,
    frameColor: p.frame?.frameColor ?? null,
    frameSize: p.frame?.frameSize ?? null,
    frameMaterial: p.frame?.frameMaterial ?? null,
    frameShape: p.frame?.frameShape ?? null,
  }));

// Changes to a product (its category stays); `isActive: false` removes it. 409 sku_taken.
export const updateProduct = (
  id: string,
  changes: Partial<Omit<NewProduct, 'category'>> & { isActive?: boolean },
) => api<unknown>(`/products/${id}`, { method: 'PATCH', body: changes });
