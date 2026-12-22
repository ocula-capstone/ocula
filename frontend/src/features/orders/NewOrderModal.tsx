import { ReceiptText, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ApiError, errorMessage, fieldErrors } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormCheck, FormError, FormField, FormSelect } from '@/components/FormField';
import { Modal } from '@/components/Modal';
import { StepWindow, SummaryCard } from '@/components/StepWindow';
import { PatientPicker, type PatientChoice } from '@/features/patients/PatientPicker';
import { useBranch } from '@/features/branches/branchContext';
import {
  DISCOUNT,
  LENS_OPTION,
  ORDER_STEPS,
  reviewRows,
  buildOrder,
  orderMoney,
  type OrderDraft,
} from '@/features/orders/rules';
import { PaymentFields, type PaymentDraft } from '@/features/orders/PaymentFields';
import { PickedProduct, ProductSelect } from '@/features/orders/ProductPicker';
import { useSaveOrder } from '@/features/orders/useOrders';
import { usePatientProfile } from '@/features/patients/usePatientList';
import { formatShortDate } from '@/lib/dates';
import { amountError, formatPeso, isAmount } from '@/lib/money';
import { randomId } from '@/lib/storage';
import { cn } from '@/lib/utils';
import type { DiscountType, LensOption, ProductChoice } from '@/types/clinic';

// A titled group inside a step.
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex w-full flex-col gap-3">
      <h4 className="text-sm font-semibold text-ink">{title}</h4>
      {children}
    </section>
  );
}

// Other items, one dropdown per kind; each pick adds one (pick again for a second).
const OTHER_KINDS = [
  ['contact_lens', 'Contact lenses'],
  ['solution', 'Solutions'],
  ['accessory', 'Accessories'],
  ['service', 'Services'],
] as const;

// Others: something not on the price list (e.g. "Frame repair: broken temple"), what was done and
// its amount as typed. A typed repair goes to the repair shop like the Frame repair service.
function OthersField({ onAdd }: { onAdd: (p: ProductChoice) => void }) {
  const [what, setWhat] = useState('');
  const [amount, setAmount] = useState('');
  const problem = amountError(amount);
  const ok = what.trim().length >= 3 && isAmount(amount) && Number(amount) > 0 && !problem;
  return (
    <Group title="Others">
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        <FormField
          label="What was done"
          name="order-other-what"
          value={what}
          onChange={(e) => setWhat(e.target.value)}
        />
        <FormField
          label="Amount (₱)"
          name="order-other-amount"
          inputMode="decimal"
          value={amount}
          error={problem}
          onChange={(e) => setAmount(e.target.value)}
        />
        <button
          type="button"
          disabled={!ok}
          onClick={() => {
            onAdd({
              id: `typed-${randomId()}`,
              name: what.trim(),
              category: 'service',
              price: Number(amount),
              inStock: null,
              typed: true,
            });
            setWhat('');
            setAmount('');
          }}
          className={outlineButton}
        >
          Add
        </button>
      </div>
    </Group>
  );
}

// A new order at this branch, in the booking window's steps: the patient; the frame (or their own)
// shades, and the lenses with their options and prescription; other items (contact lenses,
// solution) and the discount; then a review with an optional down payment. One of each item: a
// second pair is another item. Lenses make a job order for the lab. Saving confirms the order,
// which takes the stock. Opened from a patient's record, it starts with that patient. Mount it only
// while open.
export function NewOrderModal({
  forPatient,
  onClose,
}: {
  forPatient?: PatientChoice;
  onClose: () => void;
}) {
  const { current } = useBranch();
  const [step, setStep] = useState(forPatient ? 1 : 0);
  const [patient, setPatient] = useState<PatientChoice | null>(forPatient ?? null);
  const [frame, setFrame] = useState<ProductChoice | null>(null);
  const [ownFrame, setOwnFrame] = useState(false);
  const [shades, setShades] = useState<ProductChoice | null>(null);
  const [lens, setLens] = useState<ProductChoice | null>(null);
  const [lensOptions, setLensOptions] = useState<LensOption[]>([]);
  const [prescriptionId, setPrescriptionId] = useState<string | null>(null);
  const [extras, setExtras] = useState<ProductChoice[]>([]);
  const [discountType, setDiscountType] = useState<DiscountType | ''>('');
  const [discountReference, setDiscountReference] = useState('');
  // What the desk typed; null keeps the senior/PWD 20% following the items.
  const [typedDiscount, setTypedDiscount] = useState<string | null>(null);
  const [payNow, setPayNow] = useState<PaymentDraft>({ amount: '', method: 'cash', reference: '' });
  const [problem, setProblem] = useState<unknown>(null);
  const profile = usePatientProfile(patient?.id ?? '').data;
  const save = useSaveOrder();
  const prescriptions = profile?.prescriptions ?? [];
  // The current prescription until the desk picks another (or None).
  const rxId = prescriptionId ?? profile?.summary.currentPrescriptionId ?? '';
  const rx = prescriptions.find((p) => p.id === rxId);
  const fields = fieldErrors(problem);
  const draft: OrderDraft = {
    patient,
    branchId: current?.id ?? '',
    frame,
    ownFrame,
    shades,
    lens,
    lensOptions,
    extras,
    discountType,
    discountReference,
    typedDiscount,
    rxId,
    rx,
  };
  const { items, discount, subtotal, total, discountError } = orderMoney(draft);
  const payError = amountError(payNow.amount);
  const canGo = [
    Boolean(patient),
    true,
    items.length > 0 && !discountError,
    !save.isPending && !discountError && !payError,
  ][step];
  // A refused field this step does not show (an item, or the discount from the review) is said at the top.
  const unseen = Object.entries(fields)
    .filter(([k]) => step !== 2 || !k.startsWith('discount'))
    .map(([, m]) => m);
  const hint =
    step === 0 && !patient
      ? 'Choose a patient to continue.'
      : step === 2 && items.length === 0
        ? 'Add the frame, the lenses or another item.'
        : '';

  const finish = () => {
    if (!patient?.id || !current) return;
    setProblem(null);
    const { order, job, lab } = buildOrder(draft);
    save.mutate(
      {
        order,
        job,
        lab,
        downPayment: payNow.amount.trim() ? payNow : null,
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
          [ownFrame ? 'Own frame' : frame?.name, shades?.name, lens?.name]
            .filter(Boolean)
            .join(' · '),
          formatPeso(total),
          '',
        ]}
        canGo={canGo}
        hint={hint}
        onCancel={onClose}
        onFinish={finish}
      >
        <FormError
          message={!problem ? '' : unseen.length ? unseen.join(' ') : errorMessage(problem)}
        />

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
              <FormCheck
                label="Patient brought their own frame"
                checked={ownFrame}
                onChange={setOwnFrame}
              />
              {!ownFrame && (
                <ProductSelect
                  label="Frame model"
                  none="Choose a frame"
                  kind="frame"
                  value={frame}
                  onChange={setFrame}
                />
              )}
            </Group>
            <Group title="Shades">
              <ProductSelect
                label="Shades model"
                none="No shades"
                kind="shades"
                value={shades}
                onChange={setShades}
              />
              <p className="text-[13px] text-subtle">
                With a grade, also pick the lenses: they go to the lab.
              </p>
            </Group>
            <Group title="Lenses">
              <ProductSelect
                label="Lens type"
                none="No lenses"
                kind="lens"
                value={lens}
                onChange={setLens}
              />
              {lens && (
                <>
                  <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
                    <legend className="mb-2 text-sm text-subtle">Lens type and options</legend>
                    {(Object.keys(LENS_OPTION) as LensOption[]).map((option) => (
                      <FormCheck
                        key={option}
                        label={LENS_OPTION[option]}
                        checked={lensOptions.includes(option)}
                        onChange={(on) =>
                          setLensOptions((os) =>
                            on ? [...os, option] : os.filter((o) => o !== option),
                          )
                        }
                      />
                    ))}
                  </fieldset>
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
                      className="grid size-9 place-items-center rounded-lg text-subtle outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-brand-link"
                    >
                      <X aria-hidden className="size-4" />
                    </button>
                  }
                />
              ))}
              <div className="grid gap-4 sm:grid-cols-2">
                {OTHER_KINDS.map(([kind, label]) => (
                  <ProductSelect
                    key={kind}
                    label={label}
                    none={`Add ${label.toLowerCase()}`}
                    kind={kind}
                    value={null}
                    onChange={(p) => p && setExtras((xs) => [...xs, p])}
                  />
                ))}
              </div>
            </Group>
            <OthersField onAdd={(p) => setExtras((xs) => [...xs, p])} />
            <Group title="Discount">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect
                  label="Type"
                  name="order-discount-type"
                  value={discountType}
                  onChange={(e) => {
                    setDiscountType(e.target.value as DiscountType | '');
                    setTypedDiscount(null);
                  }}
                >
                  <option value="">No discount</option>
                  {(Object.keys(DISCOUNT) as DiscountType[]).map((t) => (
                    <option key={t} value={t}>
                      {DISCOUNT[t]}
                    </option>
                  ))}
                </FormSelect>
                {discountType && (
                  <FormField
                    label="Discount (₱)"
                    name="order-discount"
                    inputMode="decimal"
                    value={discount}
                    error={discountError || fields.discount}
                    onChange={(e) => setTypedDiscount(e.target.value)}
                  />
                )}
                {discountType && (
                  <FormField
                    label={
                      discountType === 'promo' ? 'Promo code (optional)' : 'ID number (optional)'
                    }
                    name="order-discount-reference"
                    value={discountReference}
                    error={fields.discountReference}
                    onChange={(e) => setDiscountReference(e.target.value)}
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
            rows={reviewRows(draft)}
          >
            <Group title="Down payment (optional)">
              <PaymentFields
                name="order-pay"
                value={payNow}
                errors={{ amount: payError }}
                onChange={setPayNow}
              />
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
                className={cn(primaryButton, 'w-full')}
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
