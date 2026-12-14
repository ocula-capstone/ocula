type StockLevel = 'In stock' | 'Low' | 'Out of stock';

// How much is left: none, at or below the reorder level (low), or enough.
export const stockLevel = (quantity: number, low: boolean): StockLevel =>
  quantity === 0 ? 'Out of stock' : low ? 'Low' : 'In stock';
