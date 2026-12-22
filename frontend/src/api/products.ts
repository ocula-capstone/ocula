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

// A product as the screens name it: its brand first when it has one ("Ray-Ban RB2140").
export const productName = (brand: string | null, name: string) =>
  brand ? `${brand} ${name}` : name;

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
