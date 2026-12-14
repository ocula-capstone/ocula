import { useMutation, useQuery } from '@tanstack/react-query';
import {
  createProduct,
  getProduct,
  updateProduct,
  type NewProduct,
  type ProductDetails,
} from '@/api/products';
import {
  adjustStock,
  listMovements,
  listStock,
  receiveStock,
  setReorderLevel,
  transferStock,
} from '@/api/inventory';
import { useBranch } from '@/features/branches/branchContext';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';
import type { StockRow } from '@/types/clinic';

// The stock at the branch being worked in, kept under 'inventory', and the changes to it.

export function useStock() {
  const { current } = useBranch();
  const result = useQuery({
    queryKey: ['inventory', current?.id ?? 'all'],
    queryFn: () => listStock(current?.id),
  });
  return {
    rows: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// A row's stock history, under 'inventory' so every change refreshes it.
export function useMovements(row: StockRow) {
  const result = useQuery({
    queryKey: ['inventory', 'movements', row.branchId, row.productId],
    queryFn: () => listMovements(row.branchId, row.productId),
  });
  return {
    movements: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// One change to a row's stock: a delivery received, the shelf counted (the change is the count
// less what the system has), stock sent to another branch, or a new reorder level.
export type StockChange =
  | { kind: 'receive'; quantity: number; reason: string }
  | { kind: 'count'; count: number; reason: string }
  | { kind: 'transfer'; toBranchId: string; toBranch: string; quantity: number; reason: string }
  | { kind: 'reorder'; reorderLevel: number };

const send = (row: StockRow, c: StockChange) => {
  const at = { branchId: row.branchId, productId: row.productId };
  switch (c.kind) {
    case 'receive':
      return receiveStock({ ...at, quantity: c.quantity, reason: c.reason });
    case 'count':
      return adjustStock({ ...at, quantityChange: c.count - row.quantity, reason: c.reason });
    case 'transfer':
      return transferStock({
        productId: row.productId,
        fromBranchId: row.branchId,
        toBranchId: c.toBranchId,
        quantity: c.quantity,
        reason: c.reason,
      });
    case 'reorder':
      return setReorderLevel({ ...at, reorderLevel: c.reorderLevel });
  }
};

const done = (row: StockRow, c: StockChange) =>
  c.kind === 'receive'
    ? `${c.quantity} × ${row.name} received`
    : c.kind === 'count'
      ? `${row.name} counted: ${c.count}`
      : c.kind === 'transfer'
        ? `${c.quantity} × ${row.name} sent to ${c.toBranch}`
        : `${row.name} is low at ${c.reorderLevel} or fewer`;

// Every change refreshes the stock lists here and in New order (its products show the stock).
export function useStockChange(row: StockRow) {
  const refresh = useRefresh('inventory', 'products');
  return useMutation({
    mutationFn: (c: StockChange) => send(row, c),
    onSuccess: (_, c) => showUndo(done(row, c)),
    onSettled: refresh,
  });
}

// What has no shelf stock: services, and lenses (bought or made for each patient's order). They
// are price-list entries only.
export const keepsStock = (category: NewProduct['category']) =>
  category !== 'service' && category !== 'lens';

// One product's details, for its edit window.
export const useProductDetails = (id: string) =>
  useQuery({ queryKey: ['products', 'one', id], queryFn: () => getProduct(id) });

// A new item for the price list, or changes to one. A new one with a starting count at the branch
// being worked in is received there too, so it shows in Inventory at once.
export function useSaveItem() {
  const { current } = useBranch();
  const refresh = useRefresh('inventory', 'products');
  return useMutation({
    mutationFn: async ({
      editing,
      product,
      startingStock,
    }: {
      editing?: ProductDetails;
      product: NewProduct;
      startingStock: number;
    }) => {
      if (editing) {
        // The category stays: the server does not change it.
        const { sku, name, brand, price, cost, ...frame } = product;
        return void (await updateProduct(editing.id, {
          sku,
          name,
          brand,
          price,
          ...(cost !== null && { cost }),
          frameModel: frame.frameModel,
          frameColor: frame.frameColor,
          frameSize: frame.frameSize,
          frameMaterial: frame.frameMaterial,
          frameShape: frame.frameShape,
        }));
      }
      const productId = await createProduct(product);
      if (startingStock > 0 && current && keepsStock(product.category))
        await receiveStock({
          branchId: current.id,
          productId,
          quantity: startingStock,
          reason: 'Starting stock',
        });
    },
    onSuccess: (_, { editing, product }) =>
      showUndo(`${product.name} ${editing ? 'saved' : 'added'}`),
    onSettled: refresh,
  });
}

// Takes an item off sale (out of Inventory and New order), with Undo in the toast.
export function useRemoveItem() {
  const refresh = useRefresh('inventory', 'products');
  const setActive = (id: string, isActive: boolean) =>
    updateProduct(id, { isActive }).finally(refresh);
  return useMutation({
    mutationFn: (p: ProductDetails) => setActive(p.id, false),
    onSuccess: (_, p) => showUndo(`${p.name} removed`, () => void setActive(p.id, true)),
  });
}
