import { Search } from 'lucide-react';
import { useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { textLink } from '@/components/buttons';
import { usePatientSearch } from '@/features/patients/usePatientList';
import { formatPhone } from '@/lib/format';

// Who the visit is for: a saved patient record.
export interface PatientChoice {
  // The record's id, sent to the server when booking.
  id?: string;
  // "P-001284", shown under the name.
  code?: string;
  name: string;
  phone?: string;
}

const field =
  'min-h-12 w-full rounded-xl border border-field-border bg-surface px-3.5 text-sm text-ink outline-none placeholder:text-placeholder focus-visible:ring-2 focus-visible:ring-brand-link';

// The patient step of booking. Search asks the server for records by name, phone or P-number; the
// picked one becomes a card with "Change". A patient booking for themselves, or a visit being
// moved, keeps its patient (`locked`) and never sees the search.
// shortcut: no "New patient" here yet; staff open the file from Patients (New patient, #20), then
// book it. Add it here if the desk often books someone not yet on file.
export function PatientPicker({
  value,
  onChange,
  locked,
}: {
  value: PatientChoice | null;
  onChange: (value: PatientChoice | null) => void;
  locked?: boolean;
}) {
  const [query, setQuery] = useState('');
  const { matches, searching, error } = usePatientSearch(locked ? '' : query);
  // Picking someone clears the search, so "Change" starts from an empty box.
  const pick = (choice: PatientChoice) => {
    setQuery('');
    onChange(choice);
  };

  if (value) {
    const meta = [value.code, value.phone].filter(Boolean).join(' · ');
    return (
      <div className="flex items-center gap-3 rounded-xl border border-line px-4 py-3">
        <Avatar name={value.name} className="size-10" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">{value.name}</p>
          {meta && <p className="truncate text-[13px] text-subtle">{meta}</p>}
        </div>
        {!locked && (
          <button type="button" className={textLink} onClick={() => onChange(null)}>
            Change
          </button>
        )}
      </div>
    );
  }

  return (
    <span className="relative block min-w-0">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-subtle"
      />
      <input
        className={`${field} pl-10`}
        aria-label="Search patients"
        placeholder="Name, phone or P-number"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        autoComplete="off"
      />
      {query.trim() && (
        // Floats over what is below, so the fields under the patient never move.
        <div
          aria-live="polite"
          className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-line bg-surface shadow-lg"
        >
          {matches.length > 0 && !searching ? (
            <ul className="divide-y divide-line">
              {matches.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() =>
                      pick({
                        id: p.id,
                        code: p.code,
                        name: p.name,
                        phone: p.phone ? formatPhone(p.phone) : undefined,
                      })
                    }
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-page focus-visible:bg-page focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:ring-inset"
                  >
                    <Avatar name={p.name} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink">
                        {p.name}
                      </span>
                      <span className="block text-[13px] whitespace-nowrap text-subtle">
                        {[p.code, p.phone && formatPhone(p.phone)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-3 text-sm text-subtle">
              {searching
                ? 'Searching…'
                : error
                  ? 'Could not search patients. Check the connection and try again.'
                  : 'No patient found.'}
            </p>
          )}
        </div>
      )}
    </span>
  );
}
