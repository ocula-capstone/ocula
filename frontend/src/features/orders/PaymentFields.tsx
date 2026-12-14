import type { Payment } from '@/api/orders';
import { FormField, FormSelect } from '@/components/FormField';
import { METHOD } from '@/features/orders/format';

// The payment as typed: the amount is still text (the payment hooks send it as a number).
export type PaymentDraft = Omit<Payment, 'amount'> & { amount: string };

// A payment as typed: the amount, how it was paid, and for GCash and card the reference number.
// `name` keeps the box ids apart when two forms are open.
export function PaymentFields({
  name,
  value,
  onChange,
  errors = {},
}: {
  name: string;
  value: PaymentDraft;
  onChange: (value: PaymentDraft) => void;
  errors?: Record<string, string>;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <FormField
        label="Amount (₱)"
        name={`${name}-amount`}
        inputMode="decimal"
        value={value.amount}
        error={errors.amount}
        onChange={(e) => onChange({ ...value, amount: e.target.value })}
      />
      <FormSelect
        label="Mode of payment"
        name={`${name}-method`}
        value={value.method}
        onChange={(e) => onChange({ ...value, method: e.target.value as Payment['method'] })}
      >
        {Object.entries(METHOD).map(([method, label]) => (
          <option key={method} value={method}>
            {label}
          </option>
        ))}
      </FormSelect>
      {value.method !== 'cash' && (
        <FormField
          label="Reference no."
          name={`${name}-reference`}
          value={value.reference}
          error={errors.reference}
          onChange={(e) => onChange({ ...value, reference: e.target.value })}
        />
      )}
    </div>
  );
}
