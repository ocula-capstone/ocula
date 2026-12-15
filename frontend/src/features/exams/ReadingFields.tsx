import type { Readings } from '@/api/exams';
import { formatPower, hasPlusCylinder, MAX_POWER } from '@/features/exams/rules';
import { cn } from '@/lib/utils';
import type { AddPair, Reading } from '@/types/clinic';

// The number boxes of an exam or a prescription, shared by Start exam and Final prescription.

const field =
  'h-11 w-full rounded-xl border border-field-border bg-surface px-3 text-sm text-ink tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-brand-link';

// One number box. With a `machine` value, a box the doctor changed gets a "Changed" mark, so the
// difference from the machine can be seen; a box filled by reading the slip says "From slip", for
// staff to check against the photo.
function Box({
  label,
  name,
  value,
  machine,
  error,
  fromSlip,
  format,
  onChange,
}: {
  label: string;
  fromSlip?: boolean;
  name: string;
  value: string;
  machine?: string;
  // Tidies the number once the box is left ("1" → "+1.00").
  format?: (typed: string) => string;
  // The server's reason this number was refused.
  error?: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-[13px] text-subtle">
      <span className="flex items-center justify-between">
        {name}
        {machine !== undefined && value !== machine ? (
          <span className="rounded-full bg-warning-soft px-1.5 text-[11px] font-semibold text-warning-ink">
            Changed
          </span>
        ) : (
          fromSlip && (
            <span className="rounded-full bg-action/10 px-1.5 text-[11px] font-semibold text-action-text">
              From slip
            </span>
          )
        )}
      </span>
      <input
        aria-label={`${label} ${name}`}
        value={value}
        inputMode="decimal"
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => format && format(value) !== value && onChange(format(value))}
        aria-invalid={Boolean(error)}
        className={cn(field, error && 'border-danger')}
      />
      {error && <span className="text-[12px] font-medium text-danger-ink">{error}</span>}
    </label>
  );
}

// Every box of an exam or prescription: each eye's sphere, cylinder, axis and add, then the PD.
export function ReadingFields({
  value,
  machine,
  errors,
  filled = [],
  onChange,
}: {
  value: Readings;
  machine?: Readings;
  // The boxes the slip reading filled, by the server's field name.
  filled?: string[];
  // The server's reasons, by its field name (odSphere, osAdd, pd, …).
  errors: Record<string, string>;
  onChange: (next: Readings) => void;
}) {
  const eyes = [
    { eye: 'od', label: 'Right eye (OD)', at: 0 },
    { eye: 'os', label: 'Left eye (OS)', at: 1 },
  ] as const;
  return (
    <>
      {eyes.map(({ eye, label, at }) => (
        <fieldset key={eye} className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold text-ink">{label}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(['Sphere', 'Cylinder', 'Axis'] as const).map((name, i) => (
              <Box
                key={name}
                label={label}
                name={name}
                value={value[eye][i]}
                machine={machine?.[eye][i]}
                error={errors[`${eye}${name}`]}
                fromSlip={filled.includes(`${eye}${name}`)}
                format={
                  name === 'Axis'
                    ? undefined
                    : (t) =>
                        formatPower(t, name === 'Sphere' ? MAX_POWER.sphere : MAX_POWER.cylinder)
                }
                onChange={(v) => {
                  const next = [...value[eye]] as Reading;
                  next[i] = v;
                  onChange({ ...value, [eye]: next });
                }}
              />
            ))}
            <Box
              label={label}
              name="Add"
              value={value.add[at]}
              machine={machine?.add[at]}
              error={errors[`${eye}Add`]}
              fromSlip={filled.includes(`${eye}Add`)}
              format={(t) => formatPower(t, MAX_POWER.add)}
              onChange={(v) => {
                const add = [...value.add] as AddPair;
                add[at] = v;
                onChange({ ...value, add });
              }}
            />
          </div>
        </fieldset>
      ))}
      <div className="w-1/2 sm:w-1/4">
        <Box
          label="Both eyes"
          name="PD (mm)"
          value={value.pd}
          machine={machine?.pd}
          error={errors.pd}
          fromSlip={filled.includes('pd')}
          onChange={(pd) => onChange({ ...value, pd })}
        />
      </div>
      {hasPlusCylinder(value) && (
        <p className="text-[13px] text-subtle">
          Plus cylinder is saved in minus form: the same lens, written the other way.
        </p>
      )}
    </>
  );
}
