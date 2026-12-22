import { Plus } from 'lucide-react';
import { useState } from 'react';
import { primaryButton, rowAction } from '@/components/buttons';
import { ErrorState, Loading, Panel, PanelEmpty } from '@/components/Panel';
import { MoreMenu, MoreMenuItem } from '@/components/MoreMenu';
import { PageHeader } from '@/components/PageHeader';
import { SearchBox } from '@/components/Filters';
import {
  CompanyNameDialog,
  CompanyPatientsDialog,
  MergeCompanyDialog,
  RemoveCompanyDialog,
} from '@/features/companies/CompanyDialogs';
import { useCompanies } from '@/features/companies/useCompanies';
import { formatShortDate, manilaDayKey } from '@/lib/dates';
import { plural } from '@/lib/format';
import { rowClick } from '@/lib/theme';
import type { Company } from '@/types/clinic';

// The admin's company list: patients per company (click a row to see them) and who added it. A
// company entered twice is merged into the one to keep; an unused one can be removed.
export function CompaniesPage() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<
    { kind: 'new' } | { kind: 'patients' | 'rename' | 'merge' | 'remove'; company: Company } | null
  >(null);
  const { companies, isLoading, error, retry } = useCompanies(query);
  const close = () => setOpen(null);

  return (
    <>
      <PageHeader
        title="Companies"
        description={
          isLoading
            ? 'Loading…'
            : error
              ? undefined
              : plural(companies.length, 'company', 'companies')
        }
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <SearchBox label="Search companies" value={query} onChange={setQuery} />
            <button
              type="button"
              onClick={() => setOpen({ kind: 'new' })}
              className={primaryButton}
            >
              <Plus aria-hidden className="size-4" />
              New company
            </button>
          </div>
        }
      />
      {error ? (
        <ErrorState error={error} onRetry={retry} />
      ) : (
        <Panel title="Companies" count={isLoading ? undefined : companies.length}>
          {isLoading && <Loading className="px-2 py-3">Loading companies…</Loading>}
          {!isLoading && companies.length === 0 && (
            <PanelEmpty>{query ? 'No companies match.' : 'No companies yet.'}</PanelEmpty>
          )}
          <ul className="divide-y divide-line">
            {companies.map((c) => (
              <li
                key={c.id}
                onClick={rowClick(() => setOpen({ kind: 'patients', company: c }))}
                className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 px-2 py-3 hover:bg-page"
              >
                <div className="min-w-0 flex-1 basis-56">
                  <button
                    type="button"
                    onClick={() => setOpen({ kind: 'patients', company: c })}
                    className="rounded text-left font-medium text-ink hover:text-brand-link hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
                  >
                    {c.name}
                  </button>
                  <p className="text-[13px] text-subtle">
                    {[
                      plural(c.patientCount, 'patient'),
                      c.createdBy && `Added by ${c.createdBy.fullName}`,
                      formatShortDate(manilaDayKey(c.createdAt)),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Rename ${c.name}`}
                    onClick={() => setOpen({ kind: 'rename', company: c })}
                    className={rowAction}
                  >
                    Rename
                  </button>
                  <MoreMenu label={`More for ${c.name}`}>
                    <MoreMenuItem onClick={() => setOpen({ kind: 'merge', company: c })}>
                      Merge into…
                    </MoreMenuItem>
                    <MoreMenuItem danger onClick={() => setOpen({ kind: 'remove', company: c })}>
                      Remove
                    </MoreMenuItem>
                  </MoreMenu>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {open?.kind === 'patients' && (
        <CompanyPatientsDialog company={open.company} onClose={close} />
      )}
      {open?.kind === 'new' && <CompanyNameDialog onClose={close} />}
      {open?.kind === 'rename' && <CompanyNameDialog editing={open.company} onClose={close} />}
      {open?.kind === 'merge' && <MergeCompanyDialog company={open.company} onClose={close} />}
      {open?.kind === 'remove' && <RemoveCompanyDialog company={open.company} onClose={close} />}
    </>
  );
}
