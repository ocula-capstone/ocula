import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormCheck, FormError, FormField } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { discountWords, itemWords, paymentWords } from '@/features/orders/format';
import { needsLab } from '@/features/orders/rules';
import { PaymentFields, type PaymentDraft } from '@/features/orders/PaymentFields';
import { AmountRow, ReceiptPreview } from '@/features/orders/ReceiptPreview';
import {
  useCancelOrder,
  useConfirmOrder,
  useRecordPayment,
  useRefundOrder,
} from '@/features/orders/useBilling';
import { formatPeso } from '@/lib/money';
import type { Bill } from '@/types/clinic';

// The field errors of a refused request, for the boxes that show them.
const fieldsOf = (e: unknown) => (e instanceof ApiError ? (e.fields ?? {}) : {});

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
  const [payment, setPayment] = useState<PaymentDraft>({
    amount: String(bill.balance),
    method: 'cash',
    reference: '',
  });
  // The cancel or refund dialog open, its reason and money, and why it was refused.
  const [asking, setAsking] = useState<'cancel' | 'refund' | null>(null);
  const [reason, setReason] = useState('');
  const [giveBack, setGiveBack] = useState<PaymentDraft>({
    amount: String(bill.paid),
    method: 'cash',
    reference: '',
  });
  const [refused, setRefused] = useState<unknown>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const [jobOrder, setJobOrder] = useState(needsLab(bill));
  const pay = useRecordPayment();
  const confirm = useConfirmOrder();
  const cancel = useCancelOrder();
  const refund = useRefundOrder();
  const fields = fieldsOf(problem);
  const canPay = bill.status === 'Confirmed' && bill.balance > 0;
  // Money kept (paid less refunded) can go back while the order is confirmed; not at pickup.
  const canRefund = !handOver && bill.status === 'Confirmed' && bill.paid > 0;
  const canCancel = !handOver && ['Draft', 'Confirmed'].includes(bill.status);
  const ask = (what: 'cancel' | 'refund') => {
    setRefused(null);
    setReason('');
    setAsking(what);
  };
  // A refused cancel or refund keeps its dialog open with the reason, so nothing typed is lost.
  // A cancel closes the order; after a refund it stays open with the new totals.

  if (receipt) return <ReceiptPreview bill={bill} onClose={onClose} />;
  return (
    <Modal title={bill.code} description={`${bill.patient} · ${bill.status}`} onClose={onClose}>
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
          {bill.discount > 0 && (
            <>
              <AmountRow label="Subtotal">{formatPeso(bill.subtotal)}</AmountRow>
              <AmountRow label={discountWords(bill)}>−{formatPeso(bill.discount)}</AmountRow>
            </>
          )}
          <AmountRow label="Total" strong>
            {formatPeso(bill.total)}
          </AmountRow>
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
            label="Send glasses to the lab (job order)"
            checked={jobOrder}
            onChange={setJobOrder}
          />
        )}
        {canPay && (
          <section aria-label="Record payment">
            <PaymentFields name="pay" value={payment} onChange={setPayment} errors={fields} />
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
          <button type="button" onClick={() => ask('refund')} className={outlineButton}>
            Refund
          </button>
        )}
        {canCancel && (
          <button type="button" onClick={() => ask('cancel')} className={outlineButton}>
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
      {asking === 'cancel' && (
        <ConfirmDialog
          title={`Cancel ${bill.code}?`}
          description={
            bill.paid > 0
              ? `Its items go back to stock, and the ${formatPeso(bill.paid)} paid is refunded. This cannot be undone.`
              : 'Its items go back to stock. This cannot be undone.'
          }
          confirmLabel="Cancel order"
          disabled={reason.trim().length < 3 || cancel.isPending}
          onConfirm={() =>
            cancel.mutate(
              { bill, reason, ...(bill.paid > 0 && { refund: giveBack }) },
              { onSuccess: onClose, onError: setRefused },
            )
          }
          onClose={() => setAsking(null)}
        >
          <div className="flex flex-col gap-4">
            <FormError message={refused ? errorMessage(refused) : ''} />
            <FormField
              label="Reason"
              name="cancel-reason"
              value={reason}
              error={fieldsOf(refused).reason}
              onChange={(e) => setReason(e.target.value)}
            />
            {bill.paid > 0 && (
              <PaymentFields
                name="cancel-refund"
                withAmount={false}
                value={giveBack}
                onChange={setGiveBack}
                errors={{ reference: fieldsOf(refused).refundReference }}
              />
            )}
          </div>
        </ConfirmDialog>
      )}
      {asking === 'refund' && (
        <ConfirmDialog
          title={`Refund on ${bill.code}`}
          description={`Money given back to ${bill.patient}: up to ${formatPeso(bill.paid)}.`}
          confirmLabel="Refund"
          disabled={reason.trim().length < 3 || refund.isPending}
          onConfirm={() =>
            refund.mutate(
              { bill, refund: giveBack, reason },
              { onSuccess: () => setAsking(null), onError: setRefused },
            )
          }
          onClose={() => setAsking(null)}
        >
          <div className="flex flex-col gap-4">
            <FormError message={refused ? errorMessage(refused) : ''} />
            <PaymentFields
              name="refund"
              value={giveBack}
              onChange={setGiveBack}
              errors={fieldsOf(refused)}
            />
            <FormField
              label="Reason"
              name="refund-reason"
              value={reason}
              error={fieldsOf(refused).reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </ConfirmDialog>
      )}
    </Modal>
  );
}
