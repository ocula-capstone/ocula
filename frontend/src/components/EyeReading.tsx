import type { AddPair, Reading } from '@/types/clinic';

// One eye's prescription: sphere, cylinder and axis.
export function EyeReading({ label, reading }: { label: string; reading: Reading }) {
  const [sphere, cylinder, axis] = reading;
  return (
    <div className="rounded-xl bg-page p-4">
      <h3 className="text-sm font-semibold text-ink">{label}</h3>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        {[
          ['Sphere', sphere],
          ['Cylinder', cylinder],
          ['Axis', axis],
        ].map(([name, value]) => (
          <div key={name}>
            <dt className="text-sm text-subtle">{name}</dt>
            <dd className="mt-0.5 text-lg font-bold tracking-tight text-ink tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// The reading add and PD under the eyes, when they were measured.
export function AddAndPd({ add, pd }: { add?: AddPair; pd?: string }) {
  const [od, os] = add ?? ['', ''];
  const parts = [
    (od || os) && `Add ${od || '—'} (OD) · ${os || '—'} (OS)`,
    pd && `PD ${pd} mm`,
  ].filter(Boolean);
  return parts.length > 0 ? (
    <p className="mt-3 text-sm text-subtle tabular-nums">{parts.join(' · ')}</p>
  ) : null;
}

// Both eyes, then the add and PD.
export function Readings({
  od,
  os,
  add,
  pd,
}: {
  od: Reading;
  os: Reading;
  add?: AddPair;
  pd?: string;
}) {
  return (
    <div className="mt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <EyeReading label="OD" reading={od} />
        <EyeReading label="OS" reading={os} />
      </div>
      <AddAndPd add={add} pd={pd} />
    </div>
  );
}
