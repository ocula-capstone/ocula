import { useEffect, useState } from 'react';
import { primaryButton, dangerButton, outlineButton } from '@/components/buttons';
import { GRID, ROW } from '@/features/appointments/grid';
import { VisitRow } from '@/features/appointments/VisitRow';
import { addMinutes, minutesOf } from '@/features/appointments/days';
import { dayWords, summaryLine } from '@/features/appointments/format';
import {
  countNoShows,
  countThatDidNot,
  countThatHappened,
  groupVisits,
  type VisitGroup,
} from '@/features/appointments/rules';
import { useVisitActions } from '@/features/appointments/useVisits';
import { cn } from '@/lib/utils';
import type { Appointment, OpenSlot } from '@/types/clinic';
import { Modal } from '@/components/Modal';

const BAR =
  'flex items-center justify-between border-y border-line bg-page px-4 py-2.5 text-xs font-semibold tracking-[0.04em] text-subtle uppercase md:px-6';

type Entry = { kind: 'visit'; v: Appointment } | { kind: 'slot'; s: OpenSlot };

// One day's visits as a table in groups (see groupVisits). `title` puts the day above it when several days are
// listed. `slots` are the free times, shown among "later" so a gap can be booked from its place.
export function VisitTable({
  day,
  today,
  title,
  visits,
  history,
  slots,
  filtering,
  onBook,
  onBookNew,
  onReschedule,
  onRebook,
}: {
  day: string;
  today: string;
  title?: string;
  visits: Appointment[];
  // Every visit loaded for the range, for counting a patient's earlier no-shows.
  history: Appointment[];
  slots: OpenSlot[];
  // Narrowed by a search or filter: an empty day then says "no match", not "no visits".
  filtering?: boolean;
  onBook: (slot: OpenSlot) => void;
  onBookNew: () => void;
  onReschedule: (v: Appointment) => void;
  onRebook: (v: Appointment) => void;
}) {
  const now = useNow();
  const [showDone, setShowDone] = useState(false);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [noShowing, setNoShowing] = useState<Appointment | null>(null);
  const groups = groupVisits(visits, day, today, slots.length > 0);
  const empty = visits.length === 0 && slots.length === 0;
  const when = dayWords(day, today);

  const entries = (g: VisitGroup): Entry[] =>
    [
      ...g.visits.map((v): Entry => ({ kind: 'visit', v })),
      ...(g.key === 'later' ? slots.map((s): Entry => ({ kind: 'slot', s })) : []),
    ].sort(
      (a, b) =>
        minutesOf(a.kind === 'visit' ? a.v.time : a.s.time) -
        minutesOf(b.kind === 'visit' ? b.v.time : b.s.time),
    );

  return (
    <section aria-label={title ?? 'Appointments'} className="flex flex-col gap-3">
      {title && <h2 className="px-1 text-base font-semibold text-ink">{title}</h2>}
      <div className="overflow-hidden rounded-[14px] border border-line bg-surface">
        <div className="overflow-x-auto">
          <div role="table" aria-label={title ?? 'Appointments'} className="md:min-w-[900px]">
            <div role="rowgroup">
              <div
                role="row"
                className={cn(
                  'hidden border-b border-line py-3 text-xs font-semibold tracking-[0.04em] text-subtle uppercase',
                  GRID,
                )}
              >
                <div role="columnheader">Time</div>
                <div role="columnheader">Patient</div>
                <div role="columnheader">Doctor</div>
                <div role="columnheader">Status</div>
                <div role="columnheader" className="sr-only">
                  Main action
                </div>
                <div role="columnheader" className="sr-only">
                  More actions
                </div>
              </div>
            </div>

            {empty && (
              <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                <p className="text-base font-semibold text-ink">
                  {filtering ? 'No visits match' : `No visits ${when}`}
                </p>
                {!filtering && (
                  <button type="button" onClick={onBookNew} className={cn(primaryButton, 'h-11')}>
                    Book an appointment
                  </button>
                )}
              </div>
            )}

            {groups.map((g) => {
              const open = g.key !== 'done' || showDone;
              return (
                <div role="rowgroup" key={g.key} aria-label={g.title}>
                  <div role="row" className={BAR}>
                    <div role="cell">{`${g.title} · ${entries(g).length}`}</div>
                    {g.key === 'done' && (
                      <div role="cell">
                        <button
                          type="button"
                          aria-expanded={showDone}
                          onClick={() => setShowDone((s) => !s)}
                          className="min-h-11 rounded-md px-1 text-[13px] font-semibold tracking-normal text-brand-link normal-case underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                        >
                          {showDone ? 'Hide' : 'Show'}
                        </button>
                      </div>
                    )}
                  </div>
                  {open &&
                    entries(g).map((e) =>
                      e.kind === 'slot' ? (
                        <div key={e.s.id} role="row" className={ROW}>
                          <div role="cell" className="text-sm font-semibold text-ink tabular-nums">
                            {e.s.time}
                          </div>
                          <div
                            role="cell"
                            className="min-w-0 flex-1 basis-full rounded-[10px] border border-dashed border-brand/50 px-4 py-2 text-[13px] text-subtle md:col-span-2 md:basis-auto"
                          >
                            Free until {addMinutes(e.s.time, e.s.minutes)}
                          </div>
                          <div role="cell" aria-hidden className="hidden md:block" />
                          <div role="cell" className="md:w-full">
                            <button
                              type="button"
                              onClick={() => onBook(e.s)}
                              className="inline-flex h-11 w-full min-w-28 items-center justify-center rounded-[10px] border border-brand bg-surface px-4 text-sm font-semibold text-brand-text outline-none hover:bg-brand/5 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                            >
                              Book <span className="sr-only">{e.s.time}</span>
                            </button>
                          </div>
                          <div role="cell" aria-hidden className="hidden md:block" />
                        </div>
                      ) : (
                        <VisitRow
                          key={e.v.id}
                          v={e.v}
                          now={now}
                          noShows={countNoShows(history, e.v)}
                          onReschedule={onReschedule}
                          onRebook={onRebook}
                          onCancel={setCancelling}
                          onNoShow={setNoShowing}
                        />
                      ),
                    )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {!empty && (
        <p className="px-1 text-[13px] text-subtle">
          {summaryLine(countThatHappened(visits), countThatDidNot(visits), when)}
        </p>
      )}
      {cancelling && <CancelVisitDialog visit={cancelling} onClose={() => setCancelling(null)} />}
      {noShowing && <NoShowDialog visit={noShowing} onClose={() => setNoShowing(null)} />}
    </section>
  );
}

const REASONS = [
  { label: 'Patient asked', by: 'patient' },
  { label: 'Clinic had to', by: 'clinic' },
  { label: 'Other', by: 'other' },
] as const;

// "Cancel this visit?": pick why (patient asked, clinic had to, other), then one confirm. Mount it
// only for the visit being cancelled, so each opening starts with nothing picked.
function CancelVisitDialog({ visit, onClose }: { visit: Appointment; onClose: () => void }) {
  const [by, setBy] = useState<(typeof REASONS)[number]['by'] | null>(null);
  const { cancel } = useVisitActions();
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Cancel this visit?"
      description={`${visit.patient}, ${visit.time}. Its time becomes free to book again.`}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-ink">Why is it cancelled?</legend>
        {REASONS.map((r) => (
          <label
            key={r.by}
            className={cn(
              'flex min-h-11 cursor-pointer items-center gap-3 rounded-[10px] border px-4 text-sm font-medium text-ink',
              by === r.by ? 'border-brand bg-brand/5' : 'border-line hover:bg-page',
            )}
          >
            <input
              type="radio"
              name="cancel-reason"
              checked={by === r.by}
              onChange={() => setBy(r.by)}
              className="size-4 accent-brand"
            />
            {r.label}
          </label>
        ))}
      </fieldset>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={outlineButton}>
          Keep visit
        </button>
        <button
          type="button"
          disabled={!by}
          onClick={() => {
            if (!by) return;
            cancel(visit, by);
            onClose();
          }}
          className={dangerButton}
        >
          Cancel visit
        </button>
      </div>
    </Modal>
  );
}

// "Mark as no-show?": one confirm, because a no-show cannot be taken back. Mount it only for the
// visit being marked.
function NoShowDialog({ visit, onClose }: { visit: Appointment; onClose: () => void }) {
  const { noShow } = useVisitActions();
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Mark as no-show?"
      description={`${visit.patient}, ${visit.time}. This cannot be undone.`}
    >
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={outlineButton}>
          Keep visit
        </button>
        <button
          type="button"
          onClick={() => {
            noShow(visit);
            onClose();
          }}
          className={dangerButton}
        >
          Mark as no-show
        </button>
      </div>
    </Modal>
  );
}

// The current time, refreshed every `everyMs` so live wait times keep counting.
function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}
