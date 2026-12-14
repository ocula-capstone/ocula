import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormCheck, FormError, FormField } from '@/components/FormField';
import { ConfirmDialog, Modal, ModalFooter } from '@/components/Modal';
import { itemWords, paymentWords } from '@/features/orders/format';
import { needsLab } from '@/features/orders/rules';
import { PaymentFields, type PaymentDraft } from '@/features/orders/PaymentFields';
import { AmountRow, ReceiptPreview } from '@/features/orders/ReceiptPreview';
import { useCancelOrder, useConfirmOrder, useRecordPayment } from '@/features/orders/useBilling';
import { formatPeso } from '@/lib/money';
import type { Bill } from '@/types/clinic';

// One order: what was bought, the totals, every payment, and what is still owed. A confirmed order
// with a balance takes a payment (cash, or GCash and card with their reference); an order with no
// payment yet can be cancelled with a reason (not at pickup); a confirmed one has a Print receipt
// button, and a payment that clears the balance turns the window into the receipt (in place of
// it: two windows would both print). A draft left over (stock was short) is confirmed once the
// stock is in. Mount it only while open, with the order kept fresh (useOpenBill) so it stays open
// once paid.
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
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<unknown>(null);
  const [jobOrder, setJobOrder] = useState(needsLab(bill));
  const pay = useRecordPayment();
  const confirm = useConfirmOrder();
  const cancel = useCancelOrder();
  const fields = problem instanceof ApiError ? (problem.fields ?? {}) : {};
  const canPay = bill.status === 'Confirmed' && bill.balance > 0;
  const canCancel =
    !handOver && ['Draft', 'Confirmed'].includes(bill.status) && bill.payments.length === 0;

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
              <AmountRow label="Discount">−{formatPeso(bill.discount)}</AmountRow>
            </>
          )}
          <AmountRow label="Total" strong>
            {formatPeso(bill.total)}
          </AmountRow>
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
        {canCancel && (
          <button type="button" onClick={() => setCancelling(true)} className={outlineButton}>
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
      {cancelling && (
        <ConfirmDialog
          title={`Cancel ${bill.code}?`}
          description="Its items go back to stock. This cannot be undone."
          confirmLabel="Cancel order"
          disabled={reason.trim().length < 3 || cancel.isPending}
          onConfirm={() =>
            cancel.mutate(
              { bill, reason },
              {
                onSuccess: onClose,
                onError: (e) => {
                  setProblem(e);
                  setCancelling(false);
                },
              },
            )
          }
          onClose={() => setCancelling(false)}
        >
          <FormField
            label="Reason"
            name="cancel-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </ConfirmDialog>
      )}
    </Modal>
  );
}
