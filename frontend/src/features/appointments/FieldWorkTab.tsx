import { useState } from 'react';
import { primaryButton, rowAction } from '@/components/buttons';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { FormSelect } from '@/components/FormField';
import { Panel, PanelEmpty } from '@/components/Panel';
import { StatusBadge } from '@/components/Status';
import { QUEUE_TONE, queueWords } from '@/features/appointments/format';
import { useFieldCheckIn, useFieldQueue } from '@/features/appointments/useFieldWork';
import { useCompanies } from '@/features/companies/useCompanies';
import { NewPatientDialog } from '@/features/patients/PatientDialogs';
import { formatPhone } from '@/lib/phone';

// The Field work tab on Appointments: pick the company being visited to see today's queue
// (registered, waiting, in exam, done) and check people in. Someone without a file is registered
// on site and checked in at once.
export function FieldWorkTab() {
  const [companyId, setCompanyId] = useState('');
  const [registering, setRegistering] = useState(false);
  const { companies } = useCompanies('');
  const company = companies.find((c) => c.id === companyId);
  const queue = useFieldQueue(companyId);
  const checkIn = useFieldCheckIn(companyId);

  return (
    <>
      <section
        aria-label="Field work"
        className="flex flex-wrap items-end gap-4 rounded-2xl border border-line bg-surface p-4 lg:p-5"
      >
        <div className="w-full sm:w-72">
          <FormSelect
            label="Company"
            name="field-company"
            value={companyId}
            onChange={(e) => setCompanyId(e.target.value)}
          >
            <option value="">Choose a company</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </FormSelect>
        </div>
        {queue.data && (
          <p className="text-[13px] text-subtle" aria-live="polite">
            {queueWords(queue.data.counts)}
          </p>
        )}
        <button
          type="button"
          disabled={!company}
          onClick={() => setRegistering(true)}
          className={`${primaryButton} ml-auto`}
        >
          Register patient
        </button>
      </section>

      {!company ? (
        <EmptyState title="Choose a company to see today’s queue." />
      ) : queue.error ? (
        <ErrorState error={queue.error} onRetry={() => void queue.refetch()} />
      ) : (
        <Panel title={`Today at ${company.name}`} count={queue.data?.items.length}>
          {queue.isPending && <PanelEmpty>Loading the queue…</PanelEmpty>}
          {queue.data?.items.length === 0 && (
            <PanelEmpty>No patients at this company yet. Register one on site.</PanelEmpty>
          )}
          <ul className="divide-y divide-line">
            {queue.data?.items.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">{p.name}</p>
                  <p className="text-[13px] text-subtle">
                    {[
                      p.code,
                      p.phone && formatPhone(p.phone),
                      p.checkedInAt && `In at ${p.checkedInAt}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <StatusBadge tone={QUEUE_TONE[p.status]}>{p.status}</StatusBadge>
                {p.status === 'Registered' && (
                  <button
                    type="button"
                    aria-label={`Check in ${p.name}`}
                    disabled={checkIn.isPending}
                    onClick={() => checkIn.mutate(p)}
                    className={rowAction}
                  >
                    Check in
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {registering && (
        <NewPatientDialog
          onCreated={(id, name) => {
            setRegistering(false);
            checkIn.mutate({ id, name });
          }}
          onClose={() => setRegistering(false)}
        />
      )}
    </>
  );
}
