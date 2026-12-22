import { api } from '@/api/client';
import { productName } from '@/api/products';
import type { PublicFrame } from '@/types/clinic';

// The clinic's doctors as the public site lists them (GET /catalog/optometrists, no sign-in):
// names and branches only.
interface PublicDoctor {
  id: string;
  fullName: string;
  branches: { id: string; code: string; name: string }[];
}

export const listDoctors = () => api<PublicDoctor[]>('/catalog/optometrists');

interface ApiCatalogProduct {
  id: string;
  name: string;
  brand: string | null;
  price: number;
  frame: { frameShape: string | null; frameColor: string | null; frameMaterial: string | null };
  availability: { branch: { id: string; name: string }; inStock: boolean }[];
}

// The public Frames page: every active frame with its per-branch in-stock flag (no sign-in).
// shortcut: the first 100 (the server's page limit); page through them if the catalog grows past.
export const listFrames = () =>
  api<{ items: ApiCatalogProduct[] }>('/catalog/products?category=frame&pageSize=100').then((res) =>
    res.items.map((p): PublicFrame => ({
      id: p.id,
      name: productName(p.brand, p.name),
      price: p.price,
      shape: p.frame.frameShape,
      color: p.frame.frameColor,
      material: p.frame.frameMaterial,
      branches: p.availability.map((a) => ({ ...a.branch, inStock: a.inStock })),
    })),
  );

// /register/company: up to 5 companies whose name has the text (3+ letters), names starting with it
// first. No sign-in; 429 too_many_attempts after many searches from one network.
export const searchCompanies = (search: string) =>
  api<{ id: string; name: string }[]>(`/catalog/companies?${new URLSearchParams({ search })}`);
