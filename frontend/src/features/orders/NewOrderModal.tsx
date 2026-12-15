import { ReceiptText, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { ApiError, errorMessage } from '@/api/client';
import { outlineButton, primaryButton } from '@/components/buttons';
import { FormCheck, FormError, FormField, FormSelect } from '@/components/FormField';
import { Modal } from '@/components/Modal';
import { StepWindow } from '@/components/StepWindow';
import { SummaryCard } from '@/components/SummaryCard';
import { PatientPicker, type PatientChoice } from '@/features/patients/PatientPicker';
import { useBranch } from '@/features/branches/branchContext';
import { DISCOUNT, LENS_OPTION, ORDER_STEPS } from '@/features/orders/format';
import { PaymentFields, type PaymentDraft } from '@/features/orders/PaymentFields';
import { PickedProduct, ProductSelect } from '@/features/orders/ProductPicker';
import { isRepair, jobPlace, lawDiscount, orderTotals } from '@/features/orders/rules';
import { useSaveOrder } from '@/features/orders/useBilling';
import { usePatientProfile } from '@/features/patients/usePatientProfile';
import { formatShortDate } from '@/lib/dates';
import { formatPeso, isAmount } from '@/lib/money';
import { randomId } from '@/lib/randomId';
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
  const ok = what.trim().length >= 3 && isAmount(amount) && Number(amount) > 0;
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
  const fields = problem instanceof ApiError ? (problem.fields ?? {}) : {};
  const bought = ownFrame ? null : frame;
  const items = [bought, shades, lens, ...extras].filter((p): p is ProductChoice => p !== null);
  const prices = items.map((p) => p.price);
  const { subtotal } = orderTotals(prices, '');
  // Seniors and PWDs get the 20% the law gives, until the desk types another amount.
  const lawful = discountType === 'senior' || discountType === 'pwd';
  const discount = typedDiscount ?? (lawful ? lawDiscount(subtotal) : '');
  const { discount: off, total } = orderTotals(prices, discount);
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
      ['Shades', shades?.name],
      ['Lenses', lens ? [lens.name, ...lensOptions.map((o) => LENS_OPTION[o])].join(', ') : 'None'],
      ['Prescription', lens && rx && `${formatShortDate(rx.day)} · ${rx.doctor ?? 'Outside'}`],
      ['Other items', extras.map((p) => p.name).join(', ')],
      [
        discountType &&
          `Discount (${[DISCOUNT[discountType], discountReference.trim()].filter(Boolean).join(' · ')})`,
        discountType && `−${formatPeso(off)}`,
      ],
    ] as [string, string | null | undefined][]
  ).filter((row): row is [string, string] => Boolean(row[1]));

  const finish = () => {
    if (!patient?.id || !current) return;
    setProblem(null);
    save.mutate(
      {
        order: {
          patientId: patient.id,
          branchId: current.id,
          prescriptionId: lens && rxId ? rxId : null,
          items: items.map((p) =>
            p.typed
              ? { description: p.name, unitPrice: p.price, quantity: 1 }
              : {
                  productId: p.id,
                  quantity: 1,
                  ...(p === lens && lensOptions.length > 0 && { lensOptions }),
                },
          ),
          discount: discountType ? off : 0,
          discountType: discountType || null,
          discountReference: (discountType && discountReference.trim()) || null,
          // The one thing the server has no field for.
          notes: ownFrame ? 'Own frame (patient brought it)' : null,
        },
        // A frame (the lab cuts the lenses to fit it) or lenses, which also makes graded shades;
        // or a repair, which goes to the repair shop. Plain shades and other items are handed
        // over at once.
        job: Boolean(bought || lens || items.some(isRepair)),
        lab: jobPlace(items),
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
                    error={fields.discount}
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
