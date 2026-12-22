import { useState } from 'react';
import { errorMessage, fieldErrors } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormCheck, FormError, FormField } from '@/components/FormField';
import { Modal, ModalFooter, ConfirmDialog } from '@/components/Modal';
import { itemWords, paymentWords, jobPlace, needsLab } from '@/features/orders/rules';
import { PaymentFields, type PaymentDraft } from '@/features/orders/PaymentFields';
import { AmountRow, ReceiptPreview, Totals } from '@/features/orders/ReceiptPreview';
import {
  useConfirmOrder,
  useRecordPayment,
  useCancelOrder,
  useRefundOrder,
} from '@/features/orders/useOrders';
import { formatShortDate } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import type { Bill } from '@/types/clinic';

// One order: what was bought, the totals, every payment and refund, and what is still owed. A
// confirmed order with a balance takes a payment (cash, GCash, card or salary deduction, with its
// reference); one with money kept can give some back (a refund, with the reason); a draft or
// confirmed order can be cancelled with a reason, refunding all that was kept in the same step (not
// at pickup). A confirmed one has a Print receipt button, and a payment that clears the balance
// turns the window into the receipt (in place of it: two windows would both print). A draft left
// over (stock was short) is confirmed once the stock is in. Mount it only while open, with the
// order kept fresh (useOpenBill) so it stays open once paid.
export function BillModal({
  bill,
  handOver,
  onClose,
}: {
  bill: Bill;
  // Given at pickup (the job-order board), where the order cannot be cancelled: the glasses are
  // handed over after a payment that clears the balance; the receipt shows once that succeeds, and
  // the window closes if it fails (its toast says why).
  handOver?: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [receipt, setReceipt] = useState(false);
  // The payment as typed; until the desk types, it is the balance as it is now (it changes after a
  // refund).
  const [typed, setTyped] = useState<PaymentDraft | null>(null);
  const payment = typed ?? { amount: String(bill.balance), method: 'cash', reference: '' };
  // The refund or cancel dialog open over the order.
  const [giving, setGiving] = useState<'refund' | 'cancel' | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const [jobOrder, setJobOrder] = useState(needsLab(bill));
  const pay = useRecordPayment();
  const confirm = useConfirmOrder();
  const fields = fieldErrors(problem);
  const canPay = bill.status === 'Confirmed' && bill.balance > 0;
  // Money kept (paid less refunded) can go back while the order is confirmed; not at pickup.
  const canRefund = !handOver && bill.status === 'Confirmed' && bill.paid > 0;
  const canCancel = !handOver && ['Draft', 'Confirmed'].includes(bill.status);

  if (receipt) return <ReceiptPreview bill={bill} onClose={onClose} />;
  return (
    <Modal
      title={bill.code}
      description={[
        bill.patient,
        bill.status,
        bill.cancelledOn && formatShortDate(bill.cancelledOn),
      ]
        .filter(Boolean)
        .join(' · ')}
      onClose={onClose}
    >
      <div className="flex flex-col gap-5">
        <FormError message={problem ? errorMessage(problem) : ''} />
        <ul className="divide-y divide-line text-sm">
          {bill.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-4 py-2">
              <span>{itemWords(item)}</span>
              <span className="tabular-nums">{formatPeso(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-1 text-sm text-subtle">
          <Totals bill={bill} />
          {bill.refunded > 0 && (
            <AmountRow label="Refunded">−{formatPeso(bill.refunded)}</AmountRow>
          )}
          <AmountRow label="Paid">{formatPeso(bill.paid)}</AmountRow>
          <AmountRow label="Balance" strong>
            {formatPeso(bill.balance)}
          </AmountRow>
        </div>
        {bill.payments.length > 0 && (
          <section aria-label="Payments">
            <h3 className="text-sm font-semibold text-ink">Payments</h3>
            <ul className="mt-1 text-sm text-subtle">
              {bill.payments.map((p) => (
                <li key={p.id} className="flex justify-between gap-4 py-1">
                  <span>
                    {paymentWords(p)}
                    {p.by && ` · ${p.by}`}
                  </span>
                  <span className="tabular-nums">{formatPeso(p.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {bill.refunds.length > 0 && (
          <section aria-label="Refunds">
            <h3 className="text-sm font-semibold text-ink">Refunds</h3>
            <ul className="mt-1 text-sm text-subtle">
              {bill.refunds.map((r) => (
                <li key={r.id} className="flex justify-between gap-4 py-1">
                  <span>
                    {paymentWords(r)} · {r.reason}
                    {r.by && ` · ${r.by}`}
                  </span>
                  <span className="tabular-nums">−{formatPeso(r.amount)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {bill.status === 'Draft' && (
          <FormCheck
            label={
              jobPlace(bill.items)
                ? 'Send to the repair shop (job order)'
                : 'Send glasses to the lab (job order)'
            }
            checked={jobOrder}
            onChange={setJobOrder}
          />
        )}
        {canPay && (
          <section aria-label="Record payment">
            <PaymentFields name="pay" value={payment} onChange={setTyped} errors={fields} />
          </section>
        )}
      </div>
      <ModalFooter>
        {['Confirmed', 'Completed'].includes(bill.status) && (
          <button type="button" onClick={() => setReceipt(true)} className={outlineButton}>
            Print receipt
          </button>
        )}
        {canRefund && (
          <button type="button" onClick={() => setGiving('refund')} className={outlineButton}>
            Refund
          </button>
        )}
        {canCancel && (
          <button type="button" onClick={() => setGiving('cancel')} className={outlineButton}>
            Cancel order
          </button>
        )}
        {bill.status === 'Draft' && (
          <button
            type="button"
            disabled={confirm.isPending}
            onClick={() => {
              setProblem(null);
              confirm.mutate({ bill, job: jobOrder }, { onError: setProblem });
            }}
            className={primaryButton}
          >
            {confirm.isPending ? 'Confirming…' : 'Confirm order'}
          </button>
        )}
        {canPay && (
          <button
            type="button"
            disabled={pay.isPending}
            onClick={() => {
              setProblem(null);
              pay.mutate(
                { bill, payment },
                {
                  onSuccess: (paid) => {
                    if (paid.balance > 0) return onClose();
                    (handOver?.() ?? Promise.resolve()).then(() => setReceipt(true), onClose);
                  },
                  onError: setProblem,
                },
              );
            }}
            className={primaryButton}
          >
            {pay.isPending ? 'Saving…' : 'Record payment'}
          </button>
        )}
      </ModalFooter>
      {giving && (
        <GiveBackDialog
          bill={bill}
          cancel={giving === 'cancel'}
          // A cancel closes the order; after a refund it stays open with the new totals.
          onDone={giving === 'cancel' ? onClose : () => setGiving(null)}
          onClose={() => setGiving(null)}
        />
      )}
    </Modal>
  );
}

// Money going back on an order, with the reason: a refund of part or all that was kept, or a cancel
// that refunds all of it (its items go back to stock). It starts from the order as it is when
// opened, so mount it only while open. A refusal keeps it open with what was typed; `onDone` runs
// once the server agrees.
function GiveBackDialog({
  bill,
  cancel,
  onDone,
  onClose,
}: {
  bill: Bill;
  // A cancel; otherwise a refund.
  cancel?: boolean;
  onDone: () => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [money, setMoney] = useState<PaymentDraft>({
    amount: String(bill.paid),
    method: 'cash',
    reference: '',
  });
  const [refused, setRefused] = useState<unknown>(null);
  const cancelOrder = useCancelOrder();
  const refundOrder = useRefundOrder();
  const fields = fieldErrors(refused);
  const kept = bill.paid > 0;
  const answer = { onSuccess: onDone, onError: setRefused };

  return (
    <ConfirmDialog
      title={cancel ? `Cancel ${bill.code}?` : `Refund on ${bill.code}`}
      description={
        cancel
          ? `Its items go back to stock${kept ? `, and the ${formatPeso(bill.paid)} paid is refunded` : ''}. This cannot be undone.`
          : `Money given back to ${bill.patient}: up to ${formatPeso(bill.paid)}.`
      }
      confirmLabel={cancel ? 'Cancel order' : 'Refund'}
      disabled={reason.trim().length < 3 || cancelOrder.isPending || refundOrder.isPending}
      onConfirm={() =>
        cancel
          ? cancelOrder.mutate({ bill, reason, ...(kept && { refund: money }) }, answer)
          : refundOrder.mutate({ bill, refund: money, reason }, answer)
      }
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <FormError message={refused ? errorMessage(refused) : ''} />
        {(kept || !cancel) && (
          <PaymentFields
            name={cancel ? 'cancel-refund' : 'refund'}
            withAmount={!cancel}
            value={money}
            onChange={setMoney}
            errors={cancel ? { reference: fields.refundReference } : fields}
          />
        )}
        <FormField
          label="Reason"
          name={cancel ? 'cancel-reason' : 'refund-reason'}
          value={reason}
          error={fields.reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
    </ConfirmDialog>
  );
}
