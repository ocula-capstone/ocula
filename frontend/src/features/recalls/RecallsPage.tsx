import { useState } from 'react';
import { useLocation } from 'react-router';
import { outlineButton } from '@/components/buttons';
import { CallLink } from '@/components/CallLink';
import { EmptyState, ErrorState } from '@/components/EmptyState';
import { FilterTabs } from '@/components/FilterTabs';
import { ListRow } from '@/components/ListRow';
import { PageHeader } from '@/components/PageHeader';
import { Panel, PanelEmpty } from '@/components/Panel';
import { SearchBox } from '@/components/SearchBox';
import type { BookingStart } from '@/features/appointments/booking';
import { StaffBookingModal } from '@/features/appointments/StaffBookingModal';
import { useTomorrowVisits, useVisitActions } from '@/features/appointments/useVisits';
import { useMarkJobCalled, useReadyJobOrders } from '@/features/orders/useJobOrders';
import {
  callWords,
  dueWords,
  reachedWords,
  RECALL_GROUPS,
  recallGroup,
} from '@/features/recalls/format';
import { RecallActions } from '@/features/recalls/RecallActions';
import { useRecalls } from '@/features/recalls/useRecalls';
import { owedWords } from '@/lib/format';

// The staff's one call list, a tab per reason to phone: checkups due (GET /recalls), tomorrow's
// visits and glasses ready for pickup. Patients with a login are told by the app; "Mark called" is
// saved on the server for every computer.
const TABS = ['Checkups due', "Tomorrow's visits", 'Glasses ready'];

export function RecallsPage() {
  // A link can open a tab (the staff dashboard's "View ready orders").
  const opened = (useLocation().state as { tab?: string } | null)?.tab;
  const [tab, setTab] = useState(opened && TABS.includes(opened) ? opened : TABS[0]);
  return (
    <>
      <PageHeader title="Recalls & follow-up" description="Patients to call" />
      <FilterTabs label="Call list" options={TABS} value={tab} onChange={setTab} />
      {tab === TABS[0] && <CheckupsDue />}
      {tab === TABS[1] && <TomorrowsVisits />}
      {tab === TABS[2] && <GlassesReady />}
    </>
  );
}

// Patients due for their yearly checkup, most urgent first: call, mark called, book their visit
// (saving it closes the recall as booked) or dismiss it.
function CheckupsDue() {
  const [query, setQuery] = useState('');
  const { recalls, isLoading, error, retry } = useRecalls(query);
  const [booking, setBooking] = useState<BookingStart | null>(null);
  return (
    <>
      <SearchBox label="Search name or phone" value={query} onChange={setQuery} />
      {error && recalls.length === 0 && <ErrorState error={error} onRetry={retry} />}
      {isLoading && <p className="text-sm text-subtle">Loading the call list…</p>}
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
                          {r.phone && <CallLink variant="icon" phone={r.phone} name={r.patient} />}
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

// Tomorrow's open visits at this branch, in time order. Patients with a login get the app's
// reminder at night; the rest are the ones to phone.
function TomorrowsVisits() {
  const { visits, isLoading, error, retry } = useTomorrowVisits();
  const { markCalled, isCalling } = useVisitActions();
  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (isLoading) return <p className="text-sm text-subtle">Loading tomorrow’s visits…</p>;
  if (visits.length === 0)
    return <EmptyState title="No visits tomorrow" description="Nothing is booked for tomorrow." />;
  return (
    <Panel title="Tomorrow" count={visits.length}>
      <ul>
        {visits.map((v) => (
          <ListRow
            key={v.id}
            name={v.patient}
            time={v.time}
            status={v.status}
            detail={`${v.service} · ${v.doctor ?? 'Any doctor'}`}
            meta={callWords(v, 'Gets an app reminder')}
            action={
              <div className="flex items-center gap-2">
                {v.phone && <CallLink variant="icon" phone={v.phone} name={v.patient} />}
                <MarkCalled name={v.patient} disabled={isCalling} onClick={() => markCalled(v)} />
              </div>
            }
          />
        ))}
      </ul>
    </Panel>
  );
}

// Glasses ready at this branch, with what is still owed at pickup. The server told patients with a
// login when the job went Ready.
function GlassesReady() {
  const { jobOrders, isLoading, error, retry } = useReadyJobOrders();
  const { markCalled, isCalling } = useMarkJobCalled();
  if (error) return <ErrorState error={error} onRetry={retry} />;
  if (isLoading) return <p className="text-sm text-subtle">Loading ready orders…</p>;
  if (jobOrders.length === 0)
    return (
      <EmptyState title="No glasses waiting" description="No job order is ready for pickup." />
    );
  return (
    <Panel title="Ready for pickup" count={jobOrders.length}>
      <ul>
        {jobOrders.map((j) => (
          <ListRow
            key={j.id}
            name={j.patient}
            detail={`${j.item} · ${owedWords(j.balance)}`}
            meta={callWords(j, 'Notified in the app')}
            action={
              <div className="flex items-center gap-2">
                {j.phone && <CallLink variant="icon" phone={j.phone} name={j.patient} />}
                <MarkCalled name={j.patient} disabled={isCalling} onClick={() => markCalled(j)} />
              </div>
            }
          />
        ))}
      </ul>
    </Panel>
  );
}

function MarkCalled({
  name,
  disabled,
  onClick,
}: {
  name: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Mark called, ${name}`}
      disabled={disabled}
      onClick={onClick}
      className={outlineButton}
    >
      Mark called
    </button>
  );
}
