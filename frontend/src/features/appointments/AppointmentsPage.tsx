import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, Loading } from '@/components/Panel';
import { FilterField, FilterTabs, FilterSearch } from '@/components/Filters';
import { OptionMenu } from '@/components/OptionMenu';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import type { BookingStart } from '@/features/appointments/booking';
import { StaffBookingModal } from '@/features/appointments/BookingModal';
import { DateRangePicker, type DateChoice } from '@/features/appointments/DateRangePicker';
import { FieldWorkTab } from '@/features/appointments/FieldWorkTab';
import { VisitTable } from '@/features/appointments/VisitTable';
import {
  daysIn,
  formatRange,
  nextSevenDays,
  rangeFor,
  type Tab,
  isInactive,
  openStretches,
} from '@/features/appointments/rules';
import { useSlotTimes, useVisits } from '@/features/appointments/useAppointments';
import { useBranch } from '@/features/branches/branchContext';
import { formatWeekday, manilaToday } from '@/lib/dates';
import { plural, matchesSearch } from '@/lib/format';
import { cardValue, loaded } from '@/lib/useRefresh';
import type { VisitStatus } from '@/types/clinic';

const TABS: Tab[] = ['Day', 'Week', 'Month'];
// Field work: a company's queue on an eye-check day, checked in on site.
const VIEWS = ['Appointments', 'Field work'];
// Nothing picked in the Date filter: its button says "Select", and the list shows the next 7 days.
const NO_DATE: DateChoice = { custom: null, tab: null };
const STATUSES: VisitStatus[] = [
  'Pending',
  'Booked',
  'Waiting',
  'In exam',
  'Exam done',
  'Completed',
  'No-show',
  'Cancelled',
];
// "Dr. Ana" or "2 doctors" for a button that shows several picks; null while nothing is picked.
const summaryOf = (picked: string[], noun: string) =>
  picked.length === 0 ? null : picked.length <= 2 ? picked.join(', ') : `${picked.length} ${noun}`;

// The desk's schedule. It opens as a list of the next 7 days. Day, Week and Month are one-tap
// ranges, and the Date filter picks any range on the calendar. Doctor and Status narrow the list.
// Cancelled and missed visits are listed too, in their own group under the others.
export function AppointmentsPage() {
  const { current } = useBranch();
  const now = useNow();
  const today = manilaToday(new Date(now));
  const [date, setDate] = useState<DateChoice>(NO_DATE);
  const [doctor, setDoctor] = useState<string[]>([]);
  const [status, setStatus] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  // What the booking window opens with; null while it is closed.
  const [booking, setBooking] = useState<BookingStart | null>(null);
  const [view, setView] = useState(VIEWS[0]);

  // Nothing picked falls back to what the screen opens with: the next 7 days.
  const range = date.custom ?? nextSevenDays(today);
  const { visits, isLoading, error, retry } = useVisits(range);
  const failed = error && visits.length === 0;
  const days = daysIn(range);
  const single = days.length === 1;
  const inDates = (day: string) => day >= range.from && day <= range.to;
  const dateSummary = date.custom ? formatRange(date.custom) : null;
  const dateChanged = date.tab !== null || date.custom !== null;
  // The one day's free times for any doctor; nothing is asked while several days are listed.
  const { times } = useSlotTimes(single ? current?.id : undefined, days[0] ?? today, null, '');
  const booked = visits.filter((v) => v.day === days[0] && !isInactive(v)).map((v) => v.time);
  const openSlots = openStretches(times, booked, days[0] ?? today);

  // The doctors with visits in the loaded days (the server's schedules decide who works where).
  const doctorNames = [...new Set(visits.flatMap((v) => v.doctor ?? []))];
  const inRange = visits.filter((v) => inDates(v.day));
  const byDoctor = inRange.filter((v) => !doctor.length || (v.doctor && doctor.includes(v.doctor)));
  const shown = byDoctor
    .filter((v) => !status.length || status.includes(v.status))
    .filter((v) => matchesSearch(query, v.patient, v.service, v.doctor ?? ''));
  // A search, Doctor or Status narrows what is listed; a date only chooses which days.
  const narrowed = doctor.length > 0 || status.length > 0 || query !== '';
  const filtering = narrowed || dateChanged;

  // Day, Week and Month replace the Date filter with that one range, around the first day shown.
  const pickTab = (t: string) => {
    if (t === date.tab) {
      setDate(NO_DATE);
    } else {
      const first = days[0];
      setDate({
        custom: rangeFor(t as Tab, first && first >= today ? first : today),
        tab: t as Tab,
      });
    }
  };

  return (
    <>
      <PageHeader
        title="Appointments"
        description={
          (view === 'Field work' ? 'Company eye-check days' : 'Booked visits') +
          (current ? ` at ${current.name}` : '')
        }
        actions={
          view !== 'Field work' && (
            <PrimaryAction label="Book an appointment" onClick={() => setBooking({ day: today })} />
          )
        }
      />
      <FilterTabs label="View" options={VIEWS} value={view} onChange={setView} />
      {view === 'Field work' ? (
        <FieldWorkTab />
      ) : (
        <>
          <section
            aria-label="Find appointments"
            className="rounded-2xl border border-line bg-surface p-4 lg:p-5"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-4 lg:gap-x-4">
              <FilterSearch
                label="Search appointments"
                placeholder="Search appointments…"
                value={query}
                onChange={setQuery}
                className="basis-full lg:basis-104"
              />
              <div className="flex basis-full flex-wrap items-center gap-x-3 gap-y-2 lg:basis-auto lg:flex-nowrap">
                <FilterTabs
                  fill
                  label="Range"
                  options={TABS}
                  value={date.tab ?? ''}
                  onChange={pickTab}
                />
                {filtering && (
                  <button
                    type="button"
                    onClick={() => {
                      setDoctor([]);
                      setStatus([]);
                      setDate(NO_DATE);
                      setQuery('');
                    }}
                    className="min-h-11 rounded-lg px-3 text-sm font-medium text-brand-link underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-link lg:min-h-9"
                  >
                    Clear all
                  </button>
                )}
              </div>

              <div className="order-3 grid basis-full grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-3 lg:gap-x-4">
                <div className="col-span-2 lg:col-span-1">
                  <FilterField label="Date">
                    <DateRangePicker
                      choice={date}
                      summary={dateSummary}
                      today={today}
                      onChange={setDate}
                    />
                  </FilterField>
                </div>
                <FilterField label="Doctor">
                  <OptionMenu
                    field
                    multi
                    label="Doctor"
                    summary={summaryOf(doctor, 'doctors')}
                    active={doctor.length > 0}
                    selected={doctor}
                    onChange={setDoctor}
                    options={doctorNames.map((d) => ({
                      value: d,
                      label: d,
                      count: inRange.filter((v) => v.doctor === d).length,
                    }))}
                  />
                </FilterField>
                <FilterField label="Status">
                  <OptionMenu
                    field
                    multi
                    label="Status"
                    summary={summaryOf(status, 'statuses')}
                    active={status.length > 0}
                    selected={status}
                    onChange={setStatus}
                    options={STATUSES.map((s) => ({
                      value: s,
                      label: s,
                      count: byDoctor.filter((v) => v.status === s).length,
                    }))}
                  />
                </FilterField>
              </div>

              <div className="order-last flex basis-full items-center justify-between gap-3 border-t border-line pt-3 lg:order-2 lg:ml-auto lg:basis-auto lg:justify-end lg:border-0 lg:pt-0">
                <p className="text-[13px] text-subtle" aria-live="polite">
                  {'Showing '}
                  <b className="font-semibold text-ink">
                    {cardValue({ isLoading, error: failed }, () => String(shown.length))}
                  </b>
                  {loaded({ isLoading, error: failed }) && ` of ${plural(visits.length, 'visit')}`}
                  {!dateChanged && ' (next 7 days)'}
                </p>
              </div>
            </div>
          </section>

          {failed && <ErrorState error={error} onRetry={retry} />}
          {isLoading && <Loading>Loading visits…</Loading>}
          {!error && !isLoading && !single && shown.length === 0 && (
            <EmptyState
              title="No visits in this range"
              description={
                filtering ? 'Try clearing the filters.' : 'Pick other dates, or book a visit.'
              }
            />
          )}
          <div className="flex flex-col gap-4">
            {/* No day table (or its free times) until the visits are in, so a failed day never reads as empty. */}
            {!isLoading &&
              !failed &&
              days.map((d) => {
                const dayVisits = shown.filter((v) => v.day === d);
                if (!single && dayVisits.length === 0) return null;
                return (
                  <VisitTable
                    key={d}
                    day={d}
                    today={today}
                    now={now}
                    title={single ? undefined : formatWeekday(d) + (d === today ? ' · Today' : '')}
                    visits={dayVisits}
                    history={visits}
                    filtering={narrowed}
                    // Free times only make sense when one day is on screen, and not while a search or
                    // filter narrows the list.
                    slots={single && !narrowed ? openSlots : []}
                    onBook={(s) => setBooking({ day: s.day, time: s.time })}
                    onBookNew={() => setBooking({ day: today })}
                    // A new visit for the same patient, service and doctor, from today.
                    onRebook={(v) =>
                      setBooking({
                        day: today,
                        patient: v.patient,
                        patientId: v.patientId,
                        service: v.service,
                        doctorId: v.doctorId,
                      })
                    }
                    onReschedule={(v) =>
                      setBooking({
                        day: v.day,
                        patient: v.patient,
                        patientId: v.patientId,
                        service: v.service,
                        doctorId: v.doctorId,
                        rescheduleId: v.id,
                      })
                    }
                  />
                );
              })}
          </div>
        </>
      )}
      {booking && <StaffBookingModal start={booking} onClose={() => setBooking(null)} />}
    </>
  );
}

// The current time, refreshed every `everyMs`: Today moves at Manila midnight, and No-show appears
// in the menu once a visit is late.
function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}
