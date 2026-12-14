import { useState } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { FormError, FormField } from '@/components/FormField';
import { ConfirmDialog } from '@/components/Modal';
import { PaymentFields, type PaymentDraft } from '@/features/orders/PaymentFields';
import { useCancelOrder, useRefundOrder } from '@/features/orders/useBilling';
import { formatPeso } from '@/lib/money';
import type { Bill } from '@/types/clinic';

const fieldsOf = (e: unknown) => (e instanceof ApiError ? (e.fields ?? {}) : {});

// Money going back on an order, with the reason: a refund of part or all that was kept, or a cancel
// that refunds all of it (its items go back to stock). It starts from the order as it is when
// opened, so mount it only while open. A refusal keeps it open with what was typed; `onDone` runs
// once the server agrees.
export function GiveBackDialog({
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
  const fields = fieldsOf(refused);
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
