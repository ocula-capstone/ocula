import { useState } from 'react';
import { CallLink } from '@/components/CallLink';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { ListRow } from '@/components/ListRow';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { SearchBox } from '@/components/SearchBox';
import type { BookingStart } from '@/features/appointments/booking';
import { StaffBookingModal } from '@/features/appointments/StaffBookingModal';
import { dueWords, reachedWords, RECALL_GROUPS, recallGroup } from '@/features/recalls/format';
import { RecallActions } from '@/features/recalls/RecallActions';
import { useRecalls } from '@/features/recalls/useRecalls';

// The call list (GET /recalls): patients due for their yearly checkup, most urgent first. Staff call,
// mark them contacted, book their visit (the server then marks the recall booked) or dismiss it.
export function RecallsPage() {
  const [query, setQuery] = useState('');
  const { recalls, isLoading, error, retry } = useRecalls(query);
  const [booking, setBooking] = useState<BookingStart | null>(null);

  return (
    <>
      <PageHeader title="Recalls & follow-up" description="Patients due for their checkup" />
      <SearchBox label="Search name or phone" value={query} onChange={setQuery} />
      {error && recalls.length === 0 && <ErrorState error={error} onRetry={retry} />}
      {!error && !isLoading && recalls.length === 0 && (
        <EmptyState
          title={query ? 'No one matches' : 'No one to call'}
          description={
            query
              ? 'Try another name or phone number.'
              : 'Patients appear here when their checkup is due.'
          }
        />
      )}
      {recalls.length > 0 &&
        RECALL_GROUPS.map((group) => {
          const rows = recalls.filter((r) => recallGroup(r) === group);
          return (
            <Panel key={group} title={group} count={rows.length}>
              {rows.length === 0 ? (
                <PanelEmpty>No one in this group.</PanelEmpty>
              ) : (
                <ul>
                  {rows.map((r) => (
                    <ListRow
                      key={r.id}
                      name={r.patient}
                      detail={`${r.reason} · ${dueWords(r)}`}
                      meta={reachedWords(r)}
                      action={
                        <div className="flex items-center gap-2">
                          {r.phone && <CallLink icon phone={r.phone} name={r.patient} />}
                          <RecallActions recall={r} onBook={setBooking} />
                        </div>
                      }
                    />
                  ))}
                </ul>
              )}
            </Panel>
          );
        })}
      {booking && <StaffBookingModal start={booking} onClose={() => setBooking(null)} />}
    </>
  );
}
