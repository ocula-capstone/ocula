import type { Payment } from '@/api/orders';
import { FormField, FormSelect } from '@/components/FormField';
import { METHOD } from '@/features/orders/format';

// The payment as typed: the amount is still text (the payment hooks send it as a number).
export type PaymentDraft = Omit<Payment, 'amount'> & { amount: string };

// Money as typed, taken or given back: the amount (left out when it is fixed, as for a cancel that
// refunds everything), how, and for GCash and card the reference number, for salary deduction the
// company or employee number. `name` keeps the box ids apart when two forms are open.
export function PaymentFields({
  name,
  value,
  onChange,
  errors = {},
  withAmount = true,
}: {
  name: string;
  value: PaymentDraft;
  onChange: (value: PaymentDraft) => void;
  errors?: Record<string, string>;
  withAmount?: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {withAmount && (
        <FormField
          label="Amount (₱)"
          name={`${name}-amount`}
          inputMode="decimal"
          value={value.amount}
          error={errors.amount}
          onChange={(e) => onChange({ ...value, amount: e.target.value })}
        />
      )}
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
          label={value.method === 'salary_deduction' ? 'Company or employee no.' : 'Reference no.'}
          name={`${name}-reference`}
          value={value.reference}
          error={errors.reference}
          onChange={(e) => onChange({ ...value, reference: e.target.value })}
        />
      )}
    </div>
  );
}
