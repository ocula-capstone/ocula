import { Popover } from '@base-ui/react/popover';
import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { fieldTrigger, filterTrigger, textLink } from '@/components/buttons';
import { CalendarPanel } from '@/components/CalendarPanel';
import { FieldTriggerFace, FilterTriggerFace } from '@/components/OptionMenu';
import { rangeFor, type Range, type Tab } from '@/features/appointments/days';

export interface DateChoice {
  // The calendar range, if one was picked.
  custom: Range | null;
  // Day, Week or Month when the choice came from those tabs; null for everything picked here.
  tab: Tab | null;
}

// The Date filter: a range picked on the calendar. Today, this week and this month are the Day,
// Week and Month tabs beside it, so there are no quick choices here. A pick applies at once;
// Escape or a click outside closes it. `summary` is the button's text, null while nothing is picked.
export function DateRangePicker({
  choice,
  summary,
  today,
  onChange,
  field,
}: {
  choice: DateChoice;
  summary: string | null;
  today: string;
  onChange: (next: DateChoice) => void;
  // A soft grey field with just the value in it; the caller writes the name above (FilterField).
  field?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const active = choice.custom !== null;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={field ? `Date ${summary ?? 'Select'}` : undefined}
        className={field ? fieldTrigger(active) : filterTrigger(active)}
      >
        {field ? (
          <FieldTriggerFace summary={summary} active={active} />
        ) : (
          <FilterTriggerFace
            label="Date"
            summary={summary}
            active={active}
            icon={<CalendarDays aria-hidden className="size-4 text-subtle" />}
          />
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          // As wide as the Date field and lined up with it.
          align="center"
          collisionPadding={16}
          sideOffset={6}
          className="isolate z-50"
        >
          <Popover.Popup
            aria-label="Pick dates"
            className="max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-surface p-3 shadow-lg outline-none max-h-(--available-height) overflow-y-auto max-lg:w-[min(calc(100vw-2rem),26rem)] lg:w-(--anchor-width)"
          >
            <div>
              <div className="w-full">
                <CalendarPanel
                  fill
                  mode="range"
                  future
                  today={today}
                  focus={choice.custom?.from ?? today}
                  from={choice.custom?.from ?? ''}
                  to={choice.custom?.to ?? ''}
                  // Applies at once: one click is one day, a second click ends the range, and
                  // clicking the picked day again takes the range off.
                  onRange={(from, to) =>
                    onChange({ tab: null, custom: from ? { from, to: to || from } : null })
                  }
                />
                <p className="mt-2 border-t border-line pt-1 max-lg:hidden">
                  <button
                    type="button"
                    className={textLink}
                    onClick={() => {
                      onChange({ custom: rangeFor('Day', today), tab: 'Day' });
                      setOpen(false);
                    }}
                  >
                    Go to today
                  </button>
                </p>
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
