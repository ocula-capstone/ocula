import type { GridTime } from '@/features/appointments/rules';
import { to24 } from '@/features/appointments/days';
import { cn } from '@/lib/utils';

// The chosen day's times, several to a row. Free times are plain and one tap; the picked one is
// tinted blue; a taken one is muted and crossed out (not colour alone) and only says "Booked", never
// who has it; a passed one is greyed out. `value` is "HH:MM".
export function TimeGrid({
  times,
  value,
  onChange,
}: {
  times: GridTime[];
  value: string;
  onChange: (value: string) => void;
}) {
  const cell =
    'grid min-h-11 w-full place-items-center rounded-lg border px-0.5 text-[13px] whitespace-nowrap tabular-nums lg:min-h-9';
  return (
    <ul aria-label="Times" className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2.5">
      {times.map(({ time, taken, past }) => {
        const on = to24(time) === value;
        return (
          <li key={time}>
            {taken && !past ? (
              <p
                title="Booked"
                aria-label={`${time}, booked`}
                className={cn(cell, 'border-transparent bg-page text-subtle line-through')}
              >
                {time}
              </p>
            ) : (
              <button
                type="button"
                disabled={past}
                aria-pressed={on}
                onClick={() => onChange(to24(time))}
                className={cn(
                  cell,
                  'outline-none disabled:pointer-events-none disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:ring-offset-1',
                  on
                    ? 'border-brand-link/40 bg-brand-link/10 font-semibold text-brand-text'
                    : 'border-line bg-surface font-medium text-ink hover:border-brand/50 hover:bg-page',
                )}
              >
                {time}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
