import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { outlineButton, primaryButton } from '@/components/buttons';
import { cn } from '@/lib/utils';

interface WindowStep {
  title: string;
  hint: string;
}

// The steps down the left, each with what was chosen under it once it is done. A finished step can
// be tapped to go back; the steps ahead cannot be jumped to.
function StepRail({
  label,
  steps,
  step,
  summaries,
  onStep,
}: {
  label: string;
  steps: WindowStep[];
  step: number;
  summaries: string[];
  onStep: (i: number) => void;
}) {
  return (
    <ol aria-label={label} className="flex flex-col">
      {steps.map((s, i) => {
        const done = i < step;
        const here = i === step;
        const text = (
          <>
            <span className={cn('block text-sm font-semibold', here ? 'text-ink' : 'text-subtle')}>
              {s.title}
            </span>
            {done && summaries[i] && (
              <span className="mt-0.5 block text-[13px] leading-snug text-subtle">
                {summaries[i]}
              </span>
            )}
          </>
        );
        return (
          <li key={s.title} aria-current={here ? 'step' : undefined} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold',
                  here && 'bg-brand text-white',
                  done && 'bg-brand-link text-white',
                  !here && !done && 'border border-field-border bg-surface text-subtle',
                )}
              >
                {done ? <Check aria-hidden strokeWidth={3} className="size-3.5" /> : i + 1}
              </span>
              {i < steps.length - 1 && (
                <span
                  aria-hidden
                  className={cn('my-1.5 w-px flex-1', done ? 'bg-brand-link' : 'bg-line')}
                />
              )}
            </div>
            <div className={cn('min-w-0 pt-[3px]', i < steps.length - 1 && 'pb-6')}>
              {done ? (
                <button
                  type="button"
                  onClick={() => onStep(i)}
                  className="-m-1 rounded-md p-1 text-left outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-brand-link"
                >
                  {text}
                  <span className="sr-only">: go back to this step</span>
                </button>
              ) : (
                text
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// A task done in steps inside a flush Modal (booking, a new order): the step rail on the left from
// tablet width (a progress bar on phones), the step's title and hint, its content, and Back / Next.
// The last step brings its own buttons (a review card with the save); its submit calls `onFinish`.
// `canGo` holds Next until the step is complete, with `hint` saying why.
export function StepWindow({
  label,
  steps,
  step,
  onStep,
  summaries,
  canGo,
  hint,
  onCancel,
  onFinish,
  children,
}: {
  label: string;
  steps: WindowStep[];
  step: number;
  onStep: (i: number) => void;
  summaries: string[];
  canGo: boolean;
  hint?: string;
  onCancel: () => void;
  onFinish: () => void;
  children: ReactNode;
}) {
  const last = steps.length - 1;
  return (
    <div className="grid max-md:flex-1 md:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden border-r border-line bg-page p-6 md:block">
        <StepRail label={label} steps={steps} step={step} summaries={summaries} onStep={onStep} />
      </aside>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!canGo) return;
          if (step < last) onStep(step + 1);
          else onFinish();
        }}
        className="flex min-h-128 min-w-0 flex-col gap-6 p-4 md:p-8"
      >
        <div className="flex gap-1.5 md:hidden" aria-hidden>
          {steps.map((s, i) => (
            <span
              key={s.title}
              className={cn('h-1 flex-1 rounded-full', i <= step ? 'bg-brand' : 'bg-line')}
            />
          ))}
        </div>
        {step < last && (
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-xl font-bold text-ink">{steps[step].title}</h3>
              <span className="text-[13px] text-subtle md:hidden">
                {step + 1} of {steps.length}
              </span>
            </div>
            <p className="mt-1 text-sm text-subtle">{steps[step].hint}</p>
          </div>
        )}
        {children}
        {step < last && (
          // On phones Back and Next stay pinned to the bottom of the screen while the step scrolls.
          <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-5 max-md:sticky max-md:bottom-0 max-md:-mx-4 max-md:-mb-4 max-md:bg-surface max-md:px-4 max-md:pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => (step === 0 ? onCancel() : onStep(step - 1))}
              className={outlineButton}
            >
              {step === 0 ? 'Cancel' : 'Back'}
            </button>
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-3">
              {hint && (
                <p className="min-w-0 flex-1 basis-28 text-right text-[13px] text-subtle">{hint}</p>
              )}
              <button type="submit" disabled={!canGo} className={cn(primaryButton, 'shrink-0')}>
                Next
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

// The centred card that reviews a task before saving and confirms it after (a booking, an order):
// an icon, a heading, the key line (when, or the total), the details as rows, then the buttons.
export function SummaryCard({
  icon,
  title,
  subtitle,
  rows,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle: string;
  rows: [string, string][];
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-brand-link/10 text-brand-link">
          {icon}
        </span>
        <h3 className="mt-1 text-2xl font-bold text-ink">{title}</h3>
        <p className="text-base font-semibold text-brand-text">{subtitle}</p>
      </div>
      <dl className="w-full divide-y divide-line rounded-xl bg-page px-5">
        {rows.map(([name, value]) => (
          <div key={name} className="flex items-baseline justify-between gap-6 py-3 text-sm">
            <dt className="shrink-0 text-subtle">{name}</dt>
            <dd className="text-right font-semibold wrap-break-word text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </div>
  );
}
