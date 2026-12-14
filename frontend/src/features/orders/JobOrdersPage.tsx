import { useState } from 'react';
import { JOB_STAGES } from '@/api/orders';
import { rowAction } from '@/components/buttons';
import { CallLink } from '@/components/CallLink';
import { ErrorState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SearchBox } from '@/components/SearchBox';
import { BillModal } from '@/features/orders/BillModal';
import { nextStep } from '@/features/orders/format';
import { paysFirst } from '@/features/orders/rules';
import { useOpenBill } from '@/features/orders/useBilling';
import { useAdvanceJob, useJobBoard } from '@/features/orders/useJobOrders';
import { owedWords, plural } from '@/lib/format';
import { matchesSearch } from '@/lib/search';
import type { JobOrder } from '@/types/clinic';

// A tracker of where each order's glasses are (the lab is another company), and frame repairs (at
// the repair shop while In lab): ordered, in the lab, ready, picked up, left to right. Each card
// has its one next step; Ready ones show what is still owed and a call button, and Picked up on one
// that owes opens its order's payment first (paid in full, the glasses are handed over and the
// receipt opens). Four columns on wide screens, two on tablets, stacked on phones.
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
      <PageHeader title="Job orders" description="Glasses being made, from order to pickup" />
      <div className="flex flex-wrap items-center gap-3">
        <SearchBox label="Search patient or job order" value={query} onChange={setQuery} />
        {!isLoading && (
          <p role="status" className="text-sm text-subtle">
            {plural(jobOrders.length, 'order')} · {ready} ready for pickup
          </p>
        )}
      </div>
      {error && <ErrorState error={error} onRetry={retry} />}
      {isLoading && <p className="text-sm text-subtle">Loading job orders…</p>}
      {!isLoading && !error && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {JOB_STAGES.map((stage) => {
            const orders = shown.filter((j) => j.stage === stage);
            const headingId = `stage-${stage.replace(/\s+/g, '-').toLowerCase()}`;
            return (
              <section
                key={stage}
                aria-labelledby={headingId}
                className="rounded-2xl bg-surface/60 p-3 ring-1 ring-line"
              >
                <h2 id={headingId} className="px-1 pb-3 text-base font-semibold text-ink">
                  {stage} <span className="font-normal text-subtle">{orders.length}</span>
                  {stage === 'Picked up' && (
                    <span className="block text-[13px] font-normal text-subtle">Last 7 days</span>
                  )}
                </h2>
                <ul className="space-y-3">
                  {orders.map((j) => {
                    const next = nextStep(j);
                    return (
                      <li
                        key={j.id}
                        className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-4"
                      >
                        <p className="font-semibold text-ink">{j.patient}</p>
                        <p className="text-[13px] text-subtle">{j.item}</p>
                        {stage === 'In lab' && j.repair && (
                          <p className="text-[13px] font-medium text-ink">At the repair shop</p>
                        )}
                        {stage === 'Ready' && (
                          <p className="text-[13px] font-medium text-ink">{owedWords(j.balance)}</p>
                        )}
                        {next && (
                          <div className="mt-2 flex items-center gap-2">
                            <button
                              type="button"
                              aria-label={`${next.label}, ${j.patient}`}
                              disabled={advance.isPending || openingId !== null}
                              onClick={() => {
                                if (!paysFirst(j)) return advance.mutate(j);
                                setPaying(j);
                                openBill(j.orderId);
                              }}
                              className={rowAction}
                            >
                              {openingId && openingId === j.orderId ? 'Opening…' : next.label}
                            </button>
                            {stage === 'Ready' && j.phone && (
                              <CallLink icon phone={j.phone} name={j.patient} />
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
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
