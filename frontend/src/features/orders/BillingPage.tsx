import { useState } from 'react';
import { textLink } from '@/components/buttons';
import { DataTable, type Column } from '@/components/DataTable';
import { FilterTabs } from '@/components/FilterTabs';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import { SearchBox } from '@/components/SearchBox';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import { useBranch } from '@/features/branches/branchContext';
import { BillModal } from '@/features/orders/BillModal';
import { NewOrderModal } from '@/features/orders/NewOrderModal';
import { ReceiptPreview } from '@/features/orders/ReceiptPreview';
import { useBills, type BillTab } from '@/features/orders/useBilling';
import { formatShortDate } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { matchesSearch } from '@/lib/search';
import type { Bill } from '@/types/clinic';

const TABS: BillTab[] = ['Unpaid', 'Today'];

// The patient's name is the row's button, so the keyboard opens it too.
const columnsFor = (open: (b: Bill) => void): Column<Bill>[] => [
  {
    key: 'patient',
    header: 'Patient',
    cell: (b) => (
      <button type="button" onClick={() => open(b)} className={textLink}>
        {b.patient}
      </button>
    ),
  },
  { key: 'code', header: 'Order', cell: (b) => `${b.code} · ${formatShortDate(b.day)}` },
  { key: 'items', header: 'Items', cell: (b) => b.items.map((i) => i.name).join(', ') },
  {
    key: 'total',
    header: 'Total',
    cell: (b) => <span className="tabular-nums">{formatPeso(b.total)}</span>,
  },
  {
    key: 'balance',
    header: 'Balance',
    cell: (b) => <span className="tabular-nums">{formatPeso(b.balance)}</span>,
  },
  {
    key: 'status',
    header: 'Status',
    cell: (b) => <StatusBadge tone={statusTone(b.status)}>{b.status}</StatusBadge>,
  },
];

// The branch's orders: those with money still owed, or today's. New order makes one; opening one
// shows what was bought and its payments, and takes a payment or a cancel.
export function BillingPage() {
  const { current } = useBranch();
  const [tab, setTab] = useState<BillTab>('Unpaid');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const { bills, isLoading, error, retry } = useBills(tab);
  const rows = bills.filter((b) => matchesSearch(query, b.patient, b.code));
  // Looked up by id, so the window shows the refreshed order after a payment.
  const open = bills.find((b) => b.id === openId);
  const receipt = bills.find((b) => b.id === receiptId);

  return (
    <>
      <PageHeader
        title="Billing"
        description={current ? `Orders and payments at ${current.name}` : 'Orders and payments'}
        actions={<PrimaryAction label="New order" onClick={() => setAdding(true)} />}
      />
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox label="Search patient or order" value={query} onChange={setQuery} />
        <FilterTabs
          label="Show"
          options={TABS}
          value={tab}
          onChange={(t) => setTab(t as BillTab)}
        />
      </div>
      <DataTable
        columns={columnsFor((b) => setOpenId(b.id))}
        rows={rows}
        getRowId={(b) => b.id}
        isLoading={isLoading}
        error={error}
        onRetry={retry}
        onRowClick={(b) => setOpenId(b.id)}
        emptyTitle={
          bills.length > 0
            ? 'No orders match'
            : tab === 'Unpaid'
              ? 'Nothing owed'
              : 'No orders today'
        }
        label="Orders"
      />
      {open && (
        <BillModal
          bill={open}
          onReceipt={() => {
            setOpenId(null);
            setReceiptId(open.id);
          }}
          onClose={() => setOpenId(null)}
        />
      )}
      {receipt && <ReceiptPreview bill={receipt} onClose={() => setReceiptId(null)} />}
      {adding && <NewOrderModal onClose={() => setAdding(false)} />}
    </>
  );
}
