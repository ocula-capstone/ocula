import { useState } from 'react';
import { JOB_STAGES } from '@/api/orders';
import { rowAction, textLink } from '@/components/buttons';
import { CallLink } from '@/components/CallLink';
import { ErrorState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SearchBox } from '@/components/SearchBox';
import { BillModal } from '@/features/orders/BillModal';
import { JOB_NEXT } from '@/features/orders/format';
import { JobOrderModal } from '@/features/orders/JobOrderModal';
import { ReceiptPreview } from '@/features/orders/ReceiptPreview';
import { usePatientBills } from '@/features/orders/useBilling';
import { useAdvanceJob, useJobBoard } from '@/features/orders/useJobOrders';
import { plural } from '@/lib/format';
import { formatPeso } from '@/lib/money';
import { matchesSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import type { JobOrder } from '@/types/clinic';

// A board, because glasses move left to right: ordered, in the lab, ready, picked up. Each card has
// its one next step; Ready ones show what is still owed and a call button, and Picked up on one
// that owes opens its order's payment first (paid in full, the glasses are handed over and the
// receipt opens). The patient's name opens the lab and notes. Four columns on wide screens, two on
// tablets, stacked on phones.
export function JobOrdersPage() {
  const { jobOrders, isLoading, error, retry } = useJobBoard();
  const advance = useAdvanceJob();
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  // The order of a card being paid at pickup, then its receipt.
  const [billFor, setBillFor] = useState<{ job: JobOrder; show: 'pay' | 'receipt' } | null>(null);
  const bill = usePatientBills(billFor?.job.patientId ?? '', billFor !== null).find(
    (b) => b.id === billFor?.job.orderId,
  );
  const shown = jobOrders.filter((j) => matchesSearch(query, j.patient, j.item));
  // Looked up by id, so the window shows the refreshed job order after a save.
  const open = jobOrders.find((j) => j.id === openId);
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
            const next = JOB_NEXT[stage];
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
                  {orders.map((j) => (
                    <li
                      key={j.id}
                      className="flex flex-col gap-1 rounded-xl border border-line bg-surface p-4"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenId(j.id)}
                        className={cn(textLink, 'self-start text-left')}
                      >
                        {j.patient}
                      </button>
                      <p className="text-[13px] text-subtle">{j.item}</p>
                      {j.lab && <p className="text-[13px] text-subtle">{j.lab}</p>}
                      {stage === 'Ready' && (
                        <p className="text-[13px] font-medium text-ink">
                          {j.balance ? `${formatPeso(j.balance)} to pay` : 'Paid'}
                        </p>
                      )}
                      {next && (
                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            aria-label={`${next.label}, ${j.patient}`}
                            disabled={advance.isPending || billFor !== null}
                            onClick={() =>
                              stage === 'Ready' && j.balance
                                ? setBillFor({ job: j, show: 'pay' })
                                : advance.mutate(j)
                            }
                            className={rowAction}
                          >
                            {billFor?.job.id === j.id && !bill ? 'Opening…' : next.label}
                          </button>
                          {stage === 'Ready' && j.phone && (
                            <CallLink icon phone={j.phone} name={j.patient} />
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
      {open && <JobOrderModal job={open} onClose={() => setOpenId(null)} />}
      {billFor?.show === 'pay' && bill && (
        <BillModal
          bill={bill}
          onReceipt={() => setBillFor({ ...billFor, show: 'receipt' })}
          onPaidInFull={() => {
            advance.mutate(billFor.job);
            setBillFor({ ...billFor, show: 'receipt' });
          }}
          onClose={() => setBillFor(null)}
        />
      )}
      {billFor?.show === 'receipt' && bill && (
        <ReceiptPreview bill={bill} onClose={() => setBillFor(null)} />
      )}
    </>
  );
}
