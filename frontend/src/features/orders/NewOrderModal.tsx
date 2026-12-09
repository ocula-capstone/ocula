import { ReceiptText, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormError, FormField, FormSelect } from '@/components/FormField';
import { Modal } from '@/components/Modal';
import { StepWindow } from '@/components/StepWindow';
import { SummaryCard } from '@/components/SummaryCard';
import { PatientPicker, type PatientChoice } from '@/features/appointments/PatientPicker';
import { useBranch } from '@/features/branches/branchContext';
import { ORDER_STEPS } from '@/features/orders/format';
import { PaymentFields, type PaymentDraft } from '@/features/orders/PaymentFields';
import { PickedProduct, ProductSearch, ProductSelect } from '@/features/orders/ProductPicker';
import {
  DISCOUNT_TYPES,
  LENS_OPTIONS,
  lawDiscount,
  orderNotes,
  orderTotals,
  type DiscountType,
} from '@/features/orders/rules';
import { useSaveOrder } from '@/features/orders/useBilling';
import { usePatientProfile } from '@/features/patients/usePatientProfile';
import { formatShortDate } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { ProductChoice } from '@/types/clinic';

// A titled group inside a step.
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex w-full flex-col gap-3">
      <h4 className="text-sm font-semibold text-ink">{title}</h4>
      {children}
    </section>
  );
}

// A tick box with its label.
function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-brand"
      />
      {label}
    </label>
  );
}

// A new order at this branch, in the booking window's steps: the patient; the frame (or their own)
// and the lenses with their options and prescription; other items (shades, contact lenses,
// solution) and the discount; then a review with an optional down payment. One of each item: a
// second pair is another item. Lenses make a job order for the lab. Saving confirms the order, which
// takes the stock. Mount it only while open.
export function NewOrderModal({ onClose }: { onClose: () => void }) {
  const { current } = useBranch();
  const [step, setStep] = useState(0);
  const [patient, setPatient] = useState<PatientChoice | null>(null);
  const [frame, setFrame] = useState<ProductChoice | null>(null);
  const [ownFrame, setOwnFrame] = useState(false);
  const [lens, setLens] = useState<ProductChoice | null>(null);
  const [lensOptions, setLensOptions] = useState<string[]>([]);
  const [prescriptionId, setPrescriptionId] = useState<string | null>(null);
  const [promisedDate, setPromisedDate] = useState('');
  const [extras, setExtras] = useState<ProductChoice[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType | ''>('');
  const [discount, setDiscount] = useState('');
  const [payNow, setPayNow] = useState<PaymentDraft>({ amount: '', method: 'cash', reference: '' });
  const [problem, setProblem] = useState<unknown>(null);
  const profile = usePatientProfile(patient?.id ?? '').data;
  const save = useSaveOrder();
  const prescriptions = profile?.prescriptions ?? [];
  // The current prescription until the desk picks another (or None).
  const rxId = prescriptionId ?? profile?.summary.currentPrescriptionId ?? '';
  const rx = prescriptions.find((p) => p.id === rxId);
  const fields = problem instanceof ApiError ? (problem.fields ?? {}) : {};
  const bought = ownFrame ? null : frame;
  const items = [...(bought ? [bought] : []), ...(lens ? [lens] : []), ...extras];
  const { subtotal, total } = orderTotals(
    items.map((p) => p.price),
    discount,
  );
  const canGo = [Boolean(patient), true, items.length > 0, !save.isPending][step];
  const hint =
    step === 0 && !patient
      ? 'Choose a patient to continue.'
      : step === 2 && items.length === 0
        ? 'Add the frame, the lenses or another item.'
        : '';
  // The review's rows; a row with nothing to say is left out.
  const reviewRows = (
    [
      ['Patient', patient?.name],
      ['Frame', ownFrame ? 'Own frame' : (frame?.name ?? 'None')],
      ['Lenses', lens ? [lens.name, ...lensOptions].join(', ') : 'None'],
      ['Prescription', lens && rx && `${formatShortDate(rx.day)} · ${rx.doctor ?? 'Outside'}`],
      ['Other items', extras.map((p) => p.name).join(', ')],
      [`Discount (${discountType})`, discountType && `−${formatPeso(Number(discount) || 0)}`],
    ] as [string, string | null | undefined][]
  ).filter((row): row is [string, string] => Boolean(row[1]));

  // Seniors and PWDs get the 20% the law gives, filled in for the desk to check.
  const pickDiscount = (type: DiscountType | '') => {
    setDiscountType(type);
    setDiscount(type === 'Senior' || type === 'PWD' ? lawDiscount(subtotal) : '');
  };

  const finish = () => {
    if (!patient?.id || !current) return;
    setProblem(null);
    const notes = orderNotes({ ownFrame, lensOptions: lens ? lensOptions : [], discountType });
    save.mutate(
      {
        order: {
          patientId: patient.id,
          branchId: current.id,
          prescriptionId: lens && rxId ? rxId : null,
          items: items.map((p) => ({ productId: p.id, quantity: 1 })),
          discount: Number(discount || 0),
          notes,
        },
        job: lens ? { promisedDate, notes } : null,
        downPayment: payNow.amount.trim() ? { ...payNow, amount: Number(payNow.amount) } : null,
      },
      {
        onSuccess: onClose,
        onError: (e) => {
          setProblem(e);
          // Not enough stock: back to the frame and lenses to pick another.
          if (e instanceof ApiError && e.code === 'insufficient_stock') setStep(1);
        },
      },
    );
  };

  return (
    <Modal
      flush
      onClose={onClose}
      title="New order"
      description={current?.name}
      className="max-w-272"
    >
      <StepWindow
        label="Order steps"
        steps={ORDER_STEPS}
        step={step}
        onStep={setStep}
        summaries={[
          patient?.name ?? '',
          [ownFrame ? 'Own frame' : frame?.name, lens?.name].filter(Boolean).join(' · '),
          formatPeso(total),
          '',
        ]}
        canGo={canGo}
        hint={hint}
        onCancel={onClose}
        onFinish={finish}
      >
        <FormError message={problem ? errorMessage(problem) : ''} />

        {step === 0 && (
          <PatientPicker
            value={patient}
            onChange={(p) => {
              setPatient(p);
              setPrescriptionId(null);
            }}
          />
        )}

        {step === 1 && (
          <>
            <Group title="Frame">
              <Check
                label="Patient brought their own frame"
                checked={ownFrame}
                onChange={setOwnFrame}
              />
              {!ownFrame && (
                <ProductSelect
                  label="Frame model"
                  none="Choose a frame"
                  category="frame"
                  value={frame}
                  onChange={setFrame}
                />
              )}
            </Group>
            <Group title="Lenses">
              <ProductSelect
                label="Lens type"
                none="No lenses"
                category="lens"
                value={lens}
                onChange={setLens}
              />
              {lens && (
                <>
                  <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
                    <legend className="mb-2 text-sm text-subtle">Lens options</legend>
                    {LENS_OPTIONS.map((option) => (
                      <Check
                        key={option}
                        label={option}
                        checked={lensOptions.includes(option)}
                        onChange={(on) =>
                          setLensOptions((os) =>
                            on ? [...os, option] : os.filter((o) => o !== option),
                          )
                        }
                      />
                    ))}
                  </fieldset>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormSelect
                      label="Prescription"
                      name="order-prescription"
                      value={rxId}
                      onChange={(e) => setPrescriptionId(e.target.value)}
                    >
                      <option value="">None</option>
                      {prescriptions.map((p) => (
                        <option key={p.id} value={p.id}>
                          {formatShortDate(p.day)} · {p.doctor ?? 'Outside prescription'}
                          {p.isExpired ? ' (expired)' : ''}
                        </option>
                      ))}
                    </FormSelect>
                    <FormField
                      label="Promised pickup (optional)"
                      name="order-promised"
                      type="date"
                      value={promisedDate}
                      error={fields.promisedDate}
                      onChange={(e) => setPromisedDate(e.target.value)}
                    />
                  </div>
                </>
              )}
            </Group>
          </>
        )}

        {step === 2 && (
          <>
            <Group title="Other items">
              {extras.map((p, i) => (
                <PickedProduct
                  key={`${p.id}-${i}`}
                  product={p}
                  action={
                    <button
                      type="button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => setExtras((xs) => xs.filter((_, j) => j !== i))}
                      className="grid size-9 place-items-center rounded-lg text-subtle hover:bg-page"
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  }
                />
              ))}
              <ProductSearch
                label="Add shades, contact lenses, solution…"
                onPick={(p) => setExtras((xs) => [...xs, p])}
              />
            </Group>
            <Group title="Discount">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect
                  label="Type"
                  name="order-discount-type"
                  value={discountType}
                  onChange={(e) => pickDiscount(e.target.value as DiscountType | '')}
                >
                  <option value="">No discount</option>
                  {DISCOUNT_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </FormSelect>
                {discountType && (
                  <FormField
                    label="Discount (₱)"
                    name="order-discount"
                    inputMode="decimal"
                    value={discount}
                    error={fields.discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                )}
              </div>
              <div className="rounded-xl bg-page px-5 py-3 text-right text-sm text-subtle">
                <p>Subtotal {formatPeso(subtotal)}</p>
                <p className="text-base font-semibold text-ink">Total {formatPeso(total)}</p>
              </div>
            </Group>
          </>
        )}

        {step === 3 && (
          <SummaryCard
            icon={<ReceiptText aria-hidden className="size-7" strokeWidth={2} />}
            title="Review and pay"
            subtitle={`Total ${formatPeso(total)}`}
            rows={reviewRows}
          >
            <Group title="Down payment (optional)">
              <PaymentFields name="order-pay" value={payNow} onChange={setPayNow} />
            </Group>
            <div className="grid w-full grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className={cn(outlineButton, 'w-full')}
              >
                Back
              </button>
              <button
                type="submit"
                disabled={save.isPending}
                className={cn(
                  primaryButton,
                  'w-full disabled:pointer-events-none disabled:opacity-50',
                )}
              >
                {save.isPending ? 'Saving…' : 'Save order'}
              </button>
            </div>
          </SummaryCard>
        )}
      </StepWindow>
    </Modal>
  );
}
