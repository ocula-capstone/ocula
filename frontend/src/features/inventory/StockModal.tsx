import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { ErrorState } from '@/components/EmptyState';
import { primaryButton } from '@/components/buttons';
import { FilterTabs } from '@/components/FilterTabs';
import { FormError, FormField, FormSelect } from '@/components/FormField';
import { Modal, ModalFooter } from '@/components/Modal';
import { useBranches } from '@/features/branches/branchContext';
import { changeWords, MOVEMENT } from '@/features/inventory/format';
import { useMovements, useStockChange, type StockChange } from '@/features/inventory/useInventory';
import { formatManilaTime, formatShortDate, manilaDayKey } from '@/lib/dates';
import type { StockRow } from '@/types/clinic';

const TABS = ['Receive', 'Count', 'Transfer', 'Reorder level', 'History'] as const;
type Tab = (typeof TABS)[number];

// A whole number typed in a box, or null while it is not one yet.
const wholeOf = (typed: string) => (/^\d+$/.test(typed.trim()) ? Number(typed) : null);

// The product's stock history at this branch, newest first: what changed, by how much, who did it
// and when, and the note.
function History({ row }: { row: StockRow }) {
  const { movements, isLoading, error, retry } = useMovements(row);
  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (isLoading) return <p className="text-sm text-subtle">Loading the history…</p>;
  if (movements.length === 0) return <p className="text-sm text-subtle">No changes yet.</p>;
  return (
    <ul aria-label="Stock history" className="divide-y divide-line text-sm">
      {movements.map((m) => (
        <li key={m.id} className="flex justify-between gap-4 py-2">
          <span className="min-w-0">
            <span className="text-ink">{MOVEMENT[m.type]}</span>
            <span className="block text-[13px] text-subtle">
              {formatShortDate(manilaDayKey(m.at))}, {formatManilaTime(m.at)}
              {m.by && ` · ${m.by}`}
              {m.reason && ` · ${m.reason}`}
            </span>
          </span>
          <span className="shrink-0 font-semibold tabular-nums text-ink">
            {changeWords(m.change)}
          </span>
        </li>
      ))}
    </ul>
  );
}

// Changing one product's stock at this branch: a delivery received, the shelf counted (the change
// is worked out from what is there), stock sent to the other branch, or the level at which it is
// low; and its history. One form per tab; the server's refusal (not enough stock, a removed
// product) shows on top. Mount it only while open.
export function StockModal({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('Receive');
  const [quantity, setQuantity] = useState('');
  const [count, setCount] = useState(String(row.quantity));
  const [reorder, setReorder] = useState(String(row.reorderLevel));
  const [reason, setReason] = useState('');
  const [toBranchId, setToBranchId] = useState('');
  const branches = (useBranches().data ?? []).filter((b) => b.id !== row.branchId);
  const change = useStockChange(row);
  const fields = change.error instanceof ApiError ? (change.error.fields ?? {}) : {};
  const toBranch = branches.find((b) => b.id === toBranchId);

  const n = wholeOf(tab === 'Count' ? count : tab === 'Reorder level' ? reorder : quantity);
  // What the tab would send, or null while something it needs is missing.
  const ready: StockChange | null =
    n === null
      ? null
      : tab === 'Receive'
        ? n > 0
          ? { kind: 'receive', quantity: n, reason: reason.trim() }
          : null
        : tab === 'Count'
          ? n !== row.quantity && reason.trim().length >= 3
            ? { kind: 'count', count: n, reason: reason.trim() }
            : null
          : tab === 'Transfer'
            ? n > 0 && toBranch
              ? {
                  kind: 'transfer',
                  toBranchId: toBranch.id,
                  toBranch: toBranch.name,
                  quantity: n,
                  reason: reason.trim(),
                }
              : null
            : tab === 'Reorder level'
              ? { kind: 'reorder', reorderLevel: n }
              : null;

  return (
    <Modal title={row.name} description={`${row.sku} · ${row.quantity} on hand`} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) change.mutate(ready, { onSuccess: onClose });
        }}
      >
        <FilterTabs
          label="Change"
          options={[...TABS]}
          value={tab}
          onChange={(t) => {
            change.reset();
            setTab(t as Tab);
          }}
        />
        <FormError message={change.error ? errorMessage(change.error) : ''} />
        {tab === 'History' && <History row={row} />}
        {tab === 'Count' && (
          <FormField
            label="Count on the shelf"
            name="stock-count"
            inputMode="numeric"
            value={count}
            error={fields.quantityChange}
            onChange={(e) => setCount(e.target.value)}
          />
        )}
        {tab === 'Reorder level' && (
          <FormField
            label="Low at or below"
            name="stock-reorder"
            inputMode="numeric"
            value={reorder}
            error={fields.reorderLevel}
            onChange={(e) => setReorder(e.target.value)}
          />
        )}
        {tab === 'Transfer' && (
          <FormSelect
            label="To branch"
            name="stock-to"
            value={toBranchId}
            error={fields.toBranchId}
            onChange={(e) => setToBranchId(e.target.value)}
          >
            <option value="">Choose a branch</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </FormSelect>
        )}
        {(tab === 'Receive' || tab === 'Transfer') && (
          <FormField
            label="Quantity"
            name="stock-quantity"
            inputMode="numeric"
            value={quantity}
            error={fields.quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        )}
        {(tab === 'Receive' || tab === 'Count' || tab === 'Transfer') && (
          <FormField
            label={tab === 'Count' ? 'Reason' : 'Note (optional)'}
            name="stock-reason"
            value={reason}
            error={fields.reason}
            onChange={(e) => setReason(e.target.value)}
          />
        )}
        {tab !== 'History' && (
          <ModalFooter>
            <button type="submit" disabled={!ready || change.isPending} className={primaryButton}>
              {change.isPending ? 'Saving…' : 'Save'}
            </button>
          </ModalFooter>
        )}
      </form>
    </Modal>
  );
}
