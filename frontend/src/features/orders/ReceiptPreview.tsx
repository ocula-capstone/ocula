import type { ReactNode } from 'react';
import { primaryButton } from '@/components/buttons';
import { Modal } from '@/components/Modal';
import { useBranch, useBranches } from '@/features/branches/branchContext';
import { METHOD } from '@/features/orders/format';
import { formatLongDay, formatShortDate } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { Bill } from '@/types/clinic';

// A label and an amount on one line of the receipt.
function Row({
  label,
  children,
  strong,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className={cn('flex justify-between gap-4', strong && 'text-base font-bold text-ink')}>
      <span>{label}</span>
      <span className="tabular-nums">{children}</span>
    </div>
  );
}

// The order's receipt for the patient, previewed before "Print or save PDF": the branch, the order
// number and day, what was bought, the totals, every payment, the balance and the lens notes. Not a
// BIR official receipt, and it says so. Only the sheet prints. Mount it only while open.
export function ReceiptPreview({ bill, onClose }: { bill: Bill; onClose: () => void }) {
  const { current } = useBranch();
  const branch = useBranches().data?.find((b) => b.id === current?.id);

  return (
    <Modal
      compact
      flush
      title={`Receipt ${bill.code}`}
      onClose={onClose}
      className="max-w-xl bg-page p-4 pt-14 lg:p-6 lg:pt-14 print:bg-surface"
    >
      <div className="print-sheet flex flex-col gap-4">
        <article className="rounded-xl border border-line bg-surface p-6 text-sm text-subtle print:rounded-none print:border-0 print:p-0">
          <header className="border-b border-line pb-4 text-center">
            <h2 className="text-lg font-bold text-ink">{branch?.name ?? current?.name}</h2>
            {branch?.address && <p>{branch.address}</p>}
            {branch?.phone && <p>{branch.phone}</p>}
          </header>

          <div className="flex flex-wrap justify-between gap-2 border-b border-line py-4">
            <div>
              <p className="text-base font-bold text-ink">Order receipt</p>
              <p>
                {bill.code} · {formatLongDay(bill.day)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[13px]">Patient</p>
              <p className="font-semibold text-ink">{bill.patient}</p>
            </div>
          </div>

          <table className="w-full border-b border-line">
            <caption className="sr-only">Items</caption>
            <thead>
              <tr className="text-left text-[13px]">
                <th className="py-2 font-medium">Item</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="text-ink">
              {bill.items.map((item, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-2">
                    {item.quantity > 1 && `${item.quantity} × `}
                    {item.name}
                  </td>
                  <td className="py-2 text-right tabular-nums">{formatPeso(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex flex-col gap-1 border-b border-line py-4">
            {bill.discount > 0 && (
              <>
                <Row label="Subtotal">{formatPeso(bill.subtotal)}</Row>
                <Row label="Discount">−{formatPeso(bill.discount)}</Row>
              </>
            )}
            <Row label="Total" strong>
              {formatPeso(bill.total)}
            </Row>
          </div>

          <div className="flex flex-col gap-1 border-b border-line py-4">
            {bill.payments.length === 0 && <p>No payment yet.</p>}
            {bill.payments.map((p) => (
              <Row
                key={p.id}
                label={`${formatShortDate(p.day)} · ${METHOD[p.method]}${p.reference ? ` ${p.reference}` : ''}`}
              >
                {formatPeso(p.amount)}
              </Row>
            ))}
            <Row label="Balance" strong>
              {formatPeso(bill.balance)}
            </Row>
          </div>

          {bill.notes && <p className="py-4 whitespace-pre-line">{bill.notes}</p>}

          <footer className="flex items-end justify-between gap-6 pt-10">
            <div className="w-48 border-t border-ink pt-1 text-center text-[13px]">Received by</div>
            <div className="text-right text-[13px]">
              <p>Thank you!</p>
              <p>This is not an official receipt.</p>
            </div>
          </footer>
        </article>
        <div className="flex justify-end print:hidden">
          <button type="button" onClick={() => window.print()} className={primaryButton}>
            Print or save PDF
          </button>
        </div>
      </div>
    </Modal>
  );
}
