import { useState } from 'react';
import { JOB_STAGES } from '@/api/orders';
import { outlineButton, primaryButton } from '@/components/buttons';
import { CallLink } from '@/components/CallLink';
import { ErrorState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SearchBox } from '@/components/SearchBox';
import { BillModal } from '@/features/orders/BillModal';
import { JOB_NEXT, jobTimeWords, STAGE_TITLE } from '@/features/orders/format';
import { paysFirst } from '@/features/orders/rules';
import { useOpenBill } from '@/features/orders/useBilling';
import { useAdvanceJob, useJobBoard } from '@/features/orders/useJobOrders';
import { plural } from '@/lib/format';
import { formatPeso } from '@/lib/money';
import { matchesSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import type { JobOrder, JobStage } from '@/types/clinic';

// Each column's dot: grey ordered, blue in the lab, green ready, teal picked up.
const STAGE_DOT: Record<JobStage, string> = {
  Ordered: 'bg-icon',
  'In lab': 'bg-action',
  Ready: 'bg-success',
  'Picked up': 'bg-brand-link',
};

// Each step's button, in its column's colour: white outlined to send, blue to mark ready, green
// to hand over (dark text on the lighter green of dark mode).
const STEP_BUTTON: Partial<Record<JobStage, string>> = {
  Ordered: cn(outlineButton, 'border-neutral-line bg-surface'),
  'In lab': primaryButton,
  Ready: cn(
    primaryButton,
    'bg-success hover:bg-success/90 focus-visible:ring-success dark:text-navy-900',
  ),
};

// A tracker of where each order's glasses are (the lab is another company), and frame repairs (an
// outside shop): ordered, in the lab, ready for pickup, picked up, left to right. Each card names
// the patient, the job order and what it is, when it last moved, and its one next step; ready ones
// show the balance, Hand over and Call patient. Hand over on one that owes opens its order's
// payment first (paid in full, the glasses are handed over and the receipt opens). Four columns on
// wide screens, two on tablets, stacked on phones.
export function JobOrdersPage() {
  const { jobOrders, isLoading, error, retry } = useJobBoard();
  const advance = useAdvanceJob();
  const [query, setQuery] = useState('');
  // The card being paid at pickup, kept as clicked (after the hand-over it moves columns, and the
  // lists refresh one by one), and its order, open once loaded.
  const [paying, setPaying] = useState<JobOrder | null>(null);
  const { bill, openingId, openBill, closeBill } = useOpenBill();
  const shown = jobOrders.filter((j) => matchesSearch(query, j.patient, j.item));
  const ready = jobOrders.filter((j) => j.stage === 'Ready').length;

  return (
    <>
      <PageHeader
        title="Job orders"
        description={
          isLoading
            ? 'Loading…'
            : `${plural(jobOrders.length, 'order')} · ${ready} ready for pickup`
        }
        actions={
          <SearchBox label="Search patient or job order" value={query} onChange={setQuery} />
        }
      />
      {error && <ErrorState error={error} onRetry={retry} />}
      {!isLoading && !error && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {JOB_STAGES.map((stage) => {
            const orders = shown.filter((j) => j.stage === stage);
            const headingId = `stage-${stage.replace(/\s+/g, '-').toLowerCase()}`;
            const next = JOB_NEXT[stage];
            return (
              <section
                key={stage}
                aria-labelledby={headingId}
                className="rounded-2xl bg-neutral-line/40 p-3"
              >
                <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-neutral-line/70 px-3 py-2">
                  <h2
                    id={headingId}
                    className="flex items-center gap-2 text-sm font-semibold text-ink"
                  >
                    <span aria-hidden className={cn('size-2 rounded-full', STAGE_DOT[stage])} />
                    {STAGE_TITLE[stage]}
                    <span className="rounded-full bg-surface px-2 text-xs font-semibold tabular-nums">
                      {orders.length}
                    </span>
                  </h2>
                  {stage === 'Picked up' && (
                    <span className="text-[13px] text-subtle">Last 7 days</span>
                  )}
                </div>
                <ul className="space-y-3">
                  {orders.map((j) => (
                    <li key={j.id} className="rounded-xl border border-line bg-surface p-4">
                      <div className="flex items-baseline justify-between gap-3">
                        <h3 className="min-w-0 truncate font-semibold text-ink">{j.patient}</h3>
                        <span className="shrink-0 text-[13px] text-subtle tabular-nums">
                          {j.item}
                        </span>
                      </div>
                      <p className="text-[13px] text-subtle">
                        {j.repair ? 'Frame repair · Outside shop' : 'Eyeglasses'}
                      </p>
                      <p className="mt-2 text-[13px] text-subtle">{jobTimeWords(j)}</p>
                      {stage === 'Ready' && (
                        <p className="mt-3 flex items-baseline justify-between text-sm">
                          <span className="text-subtle">Balance due</span>
                          <span className="font-semibold text-ink tabular-nums">
                            {j.balance ? formatPeso(j.balance) : 'Paid'}
                          </span>
                        </p>
                      )}
                      {next && (
                        <div
                          className={cn(
                            'mt-3 flex items-center gap-3 border-t border-line pt-3',
                            stage === 'Ready' && 'justify-between',
                          )}
                        >
                          <button
                            type="button"
                            aria-label={`${next.label}, ${j.patient}`}
                            disabled={advance.isPending || openingId !== null}
                            onClick={() => {
                              if (!paysFirst(j)) return advance.mutate(j);
                              setPaying(j);
                              openBill(j.orderId);
                            }}
                            className={STEP_BUTTON[stage]}
                          >
                            {openingId && openingId === j.orderId ? 'Opening…' : next.label}
                          </button>
                          {stage === 'Ready' && j.phone && (
                            <CallLink link phone={j.phone} name={j.patient} />
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                  {orders.length === 0 && (
                    <li className="px-1 text-sm text-subtle">Nothing here.</li>
                  )}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {paying && bill && (
        <BillModal
          bill={bill}
          handOver={() => advance.mutateAsync(paying)}
          onClose={() => {
            closeBill();
            setPaying(null);
          }}
        />
      )}
    </>
  );
}
