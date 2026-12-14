import { useState } from 'react';
import { rowAction, textLink } from '@/components/buttons';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterTabs } from '@/components/FilterTabs';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import { SearchBox } from '@/components/SearchBox';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import { useBranch } from '@/features/branches/branchContext';
import { EditItemModal, ItemModal } from '@/features/inventory/ItemModal';
import { stockLevel } from '@/features/inventory/rules';
import { StockModal } from '@/features/inventory/StockModal';
import { useStock } from '@/features/inventory/useInventory';
import { CATEGORY_LABEL, plural } from '@/lib/format';
import { formatPeso } from '@/lib/money';
import { matchesSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import type { ProductCategory, StockRow } from '@/types/clinic';

const columnsFor = (
  onChange: (s: StockRow) => void,
  onEdit: (s: StockRow) => void,
): Column<StockRow>[] => [
  {
    key: 'name',
    header: 'Item',
    cell: (s) => (
      <button
        type="button"
        aria-label={`Edit ${s.name}`}
        onClick={() => onEdit(s)}
        className={cn(textLink, 'min-h-0 text-left')}
      >
        {s.name}
      </button>
    ),
  },
  { key: 'sku', header: 'SKU', cell: (s) => s.sku },
  { key: 'category', header: 'Category', cell: (s) => CATEGORY_LABEL[s.category] },
  {
    key: 'price',
    header: 'Price',
    cell: (s) => <span className="tabular-nums">{formatPeso(s.price)}</span>,
  },
  {
    key: 'quantity',
    header: 'On hand',
    cell: (s) => <span className="tabular-nums">{s.quantity}</span>,
  },
  {
    key: 'reorder',
    header: 'Reorder at',
    cell: (s) => <span className="tabular-nums">{s.reorderLevel}</span>,
  },
  {
    key: 'state',
    header: 'Status',
    cell: (s) => {
      const level = stockLevel(s.quantity, s.low);
      return <StatusBadge tone={statusTone(level)}>{level}</StatusBadge>;
    },
  },
  {
    key: 'change',
    header: 'Change stock',
    hideHeader: true,
    cell: (s) => (
      <button
        type="button"
        aria-label={`Change stock, ${s.name}`}
        onClick={() => onChange(s)}
        className={rowAction}
      >
        Change stock
      </button>
    ),
  },
];

// The tabs: what the clinic keeps on its shelves. No services (no stock) and no lenses: those are
// bought or made for each patient's order.
const TABS = ['All', 'Frames', 'Shades', 'Contact lenses', 'Solutions', 'Accessories'];
const categoryOf = (tab: string) =>
  (Object.keys(CATEGORY_LABEL) as ProductCategory[]).find((c) => CATEGORY_LABEL[c] === tab);

// The stock at the branch being worked in (GET /inventory). What is running out comes first: a
// panel naming it, and those rows at the top of the table. Change stock on a row receives a
// delivery, puts the count right, sends stock to the other branch or sets its reorder level; Add
// item puts a new item on the price list; an item's name opens it to edit or remove.
export function InventoryPage() {
  const { current } = useBranch();
  const { rows: all, isLoading, error, retry } = useStock();
  const rows = all.filter((s) => s.category !== 'lens');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('All');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // Looked up by id, so the window shows the refreshed row after a change.
  const [changingId, setChangingId] = useState<string | null>(null);
  const changing = rows.find((s) => s.productId === changingId);
  const restock = rows.filter((s) => s.low);
  const shown = rows
    .filter(
      (s) =>
        (tab === 'All' || s.category === categoryOf(tab)) && matchesSearch(query, s.name, s.sku),
    )
    .sort((a, b) => Number(b.low) - Number(a.low) || a.quantity - b.quantity);

  return (
    <>
      <PageHeader
        title="Inventory"
        description={current ? `Stock at ${current.name}` : 'Stock'}
        actions={<PrimaryAction label="Add item" onClick={() => setAdding(true)} />}
      />
      {restock.length > 0 && (
        <section
          aria-labelledby="restock"
          className="rounded-2xl border border-line bg-surface p-4 lg:p-5"
        >
          <h2 id="restock" className="text-base font-semibold text-ink">
            {plural(restock.length, 'item')} {restock.length === 1 ? 'needs' : 'need'} restocking
          </h2>
          <p className="mt-1 text-sm text-subtle">{restock.map((s) => s.name).join(' · ')}</p>
        </section>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox label="Search item or SKU" value={query} onChange={setQuery} />
        <FilterTabs label="Category" options={TABS} value={tab} onChange={setTab} />
      </div>
      <DataTable
        columns={columnsFor(
          (s) => setChangingId(s.productId),
          (s) => setEditingId(s.productId),
        )}
        rows={shown}
        getRowId={(s) => `${s.productId}-${s.branchId}`}
        isLoading={isLoading}
        error={error}
        onRetry={retry}
        emptyTitle={rows.length === 0 ? 'No stock yet' : 'No items match'}
        label="Inventory"
      />
      {changing && <StockModal row={changing} onClose={() => setChangingId(null)} />}
      {adding && <ItemModal onClose={() => setAdding(false)} />}
      {editingId && <EditItemModal productId={editingId} onClose={() => setEditingId(null)} />}
    </>
  );
}
