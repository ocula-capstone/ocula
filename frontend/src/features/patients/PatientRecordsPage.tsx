import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { FilterField } from '@/components/FilterField';
import { FilterSearch } from '@/components/SearchBox';
import { FilterTabs } from '@/components/FilterTabs';
import { OptionMenu } from '@/components/OptionMenu';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { useAuth } from '@/features/auth/auth-context';
import { PatientCards, PatientTable } from '@/features/patients/PatientList';
import { PAGE_SIZES, usePatientCount, usePatientList } from '@/features/patients/usePatientList';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { manilaToday } from '@/lib/dates';
import { plural } from '@/lib/format';

const VIEWS = ['Table', 'Cards'];

// Everyone registered, newest visit first. One card holds the search (name, ID or phone), the four
// filters and the count; the list below it is a table or cards. A link with ?q= opens it already
// searched. The server does the searching, filtering and paging (see usePatientList). Phones
// always get cards.
export function PatientRecordsPage() {
  const { user } = useAuth();
  const isStaff = user?.role === 'staff';
  const today = manilaToday();
  const isWide = useMediaQuery('(min-width: 768px)');
  const [view, setView] = useState('Table');
  const asCards = !isWide || view === 'Cards';

  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  // The box keeps its own text, so typing never waits on the address; the address follows it.
  const [text, setText] = useState(q);
  const [seen, setSeen] = useState(q);
  if (q !== seen) {
    // The address changed from outside (a link, Clear all): show it.
    setSeen(q);
    setText(q);
  }
  const search = (value: string) => {
    setText(value);
    setParams(value ? { q: value } : {}, { replace: true });
  };
  const list = usePatientList(q);
  const count = usePatientCount();
  const filtering = list.filtering || q !== '';

  const footer = list.total > 0 && (
    <Pagination
      page={list.page}
      pageCount={list.pageCount}
      pageSize={list.pageSize}
      pageSizes={PAGE_SIZES}
      total={list.total}
      shown={list.shown.length}
      noun="patients"
      onPage={list.setPage}
      onPageSize={list.setPageSize}
    />
  );
  const none = count === 0;
  const emptyTitle = none ? 'No patients yet' : 'No patient matches';
  const emptyDescription = none
    ? 'Registered patients appear here.'
    : 'Try another filter or search.';

  return (
    <>
      <PageHeader
        title="Patient records"
        description={
          count === undefined
            ? 'Patients from Pasay and Taguig'
            : none
              ? 'Patients from Pasay and Taguig will appear here'
              : `${plural(count, 'patient')} across Pasay and Taguig`
        }
        actions={isStaff && <PrimaryAction label="New patient" />}
      />

      <section
        data-filter-bar
        aria-label="Find patients"
        className="rounded-2xl border border-line bg-surface p-4 lg:p-5"
      >
        <div className="flex items-center gap-3">
          <FilterSearch
            label="Search patients"
            placeholder="Search by name, ID or phone…"
            value={text}
            onChange={search}
            className="flex-1"
          />
          {isWide && <FilterTabs label="View" options={VIEWS} value={view} onChange={setView} />}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-4 lg:gap-x-4">
          <FilterField label="Branch">
            <OptionMenu field multi label="Branch" {...list.branch} />
          </FilterField>
          <FilterField label="Status">
            <OptionMenu field multi label="Status" {...list.status} />
          </FilterField>
          <FilterField label="Last visit">
            <OptionMenu field label="Last visit" {...list.visit} />
          </FilterField>
          <FilterField label="Sort by">
            <OptionMenu field label="Sort by" align="end" {...list.sort} />
          </FilterField>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
          <p className="text-[13px] text-subtle">
            {'Showing '}
            <b className="font-semibold text-ink">{list.total}</b>
            {count !== undefined && ` of ${plural(count, 'patient')}`}
          </p>
          {filtering && (
            <button
              type="button"
              onClick={() => {
                list.clearAll();
                search('');
              }}
              className="min-h-11 rounded-lg px-3 text-sm font-medium text-brand-link underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-link lg:min-h-9"
            >
              Clear all
            </button>
          )}
        </div>
      </section>

      {asCards ? (
        list.isLoading ? (
          <p className="px-1 text-sm text-subtle">Loading patients…</p>
        ) : list.error && list.shown.length === 0 ? (
          <ErrorState error={list.error} onRetry={list.retry} />
        ) : list.shown.length === 0 ? (
          <EmptyState title={emptyTitle} description={emptyDescription} />
        ) : (
          <>
            <PatientCards patients={list.shown} today={today} isStaff={isStaff} />
            {footer && <div className="rounded-2xl border border-line bg-surface">{footer}</div>}
          </>
        )
      ) : (
        <PatientTable
          patients={list.shown}
          today={today}
          isStaff={isStaff}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={list.retry}
          footer={footer}
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
        />
      )}
    </>
  );
}
