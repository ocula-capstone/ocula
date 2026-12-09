import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { JOB_STAGES, listMyOrders } from '@/api/orders';
import { outlineButton } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/Status';
import { statusTone } from '@/components/statusTone';
import { ReceiptPreview } from '@/features/orders/ReceiptPreview';
import { formatLongDay, formatWeekday } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Bill, JobStage } from '@/types/clinic';

// Where the glasses are, as four steps: Ordered, In lab, Ready, Picked up.
function GlassesTracker({ stage, pickupBy }: { stage: JobStage; pickupBy: string | null }) {
  const at = JOB_STAGES.indexOf(stage);
  return (
    <div className="rounded-xl bg-page p-4">
      <ol aria-label="Glasses" className="grid grid-cols-4 gap-2">
        {JOB_STAGES.map((s, i) => (
          <li
            key={s}
            aria-current={i === at ? 'step' : undefined}
            className="flex flex-col items-center gap-1.5 text-center"
          >
            <span
              className={cn(
                'grid size-7 place-items-center rounded-full text-[13px] font-semibold',
                i < at && 'bg-brand-link text-white',
                i === at && 'bg-brand text-white',
                i > at && 'border border-field-border bg-surface text-subtle',
              )}
            >
              {i < at ? <Check aria-hidden strokeWidth={3} className="size-3.5" /> : i + 1}
            </span>
            <span
              className={cn('text-[13px]', i === at ? 'font-semibold text-ink' : 'text-subtle')}
            >
              {s}
            </span>
          </li>
        ))}
      </ol>
      {pickupBy && stage !== 'Picked up' && (
        <p className="mt-3 text-center text-sm text-subtle">
          Promised for pickup {formatWeekday(pickupBy)}
        </p>
      )}
    </div>
  );
}

// The signed-in patient's orders (GET /me/orders), newest first: what was bought, the total, what
// is paid and still owed, where the glasses are, and the receipt to view or save.
export function MyOrdersPage() {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['orders', 'mine'],
    queryFn: listMyOrders,
  });
  const [receipt, setReceipt] = useState<Bill | null>(null);
  const orders = data ?? [];

  return (
    <>
      <PageHeader title="My orders" description="Your glasses, payments and receipts" />
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {isPending && <p className="text-sm text-subtle">Loading your orders…</p>}
      {data && orders.length === 0 && (
        <EmptyState
          title="No orders yet"
          description="Orders made at the clinic show here, with your glasses' progress."
        />
      )}
      <ul className="grid gap-4 lg:grid-cols-2">
        {orders.map((o) => (
          <li
            key={o.id}
            className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 lg:p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-ink">{o.code}</h2>
                <p className="text-sm text-subtle">{formatLongDay(o.day)}</p>
              </div>
              {o.status !== 'Confirmed' && (
                <StatusBadge tone={statusTone(o.status)}>{o.status}</StatusBadge>
              )}
            </div>
            <p className="text-sm text-ink">{o.items.map((i) => i.name).join(', ')}</p>
            {o.job && o.job !== 'Cancelled' && (
              <GlassesTracker stage={o.job} pickupBy={o.pickupBy} />
            )}
            <dl className="grid grid-cols-3 gap-2 text-sm">
              {(
                [
                  ['Total', o.total],
                  ['Paid', o.paid],
                  ['Balance', o.balance],
                ] as const
              ).map(([label, amount]) => (
                <div key={label}>
                  <dt className="text-subtle">{label}</dt>
                  <dd
                    className={cn(
                      'font-semibold tabular-nums text-ink',
                      label === 'Balance' && amount > 0 && 'text-warning-ink',
                    )}
                  >
                    {formatPeso(amount)}
                  </dd>
                </div>
              ))}
            </dl>
            {o.status !== 'Cancelled' && (
              <button
                type="button"
                onClick={() => setReceipt(o)}
                className={cn(outlineButton, 'self-start')}
              >
                View receipt<span className="sr-only"> for {o.code}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {receipt && <ReceiptPreview bill={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}
