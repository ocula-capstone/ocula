import { Fragment, useRef } from 'react';
import { useSlideTo } from '@/lib/theme';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import { Search, X } from 'lucide-react';

// A row of tabs such as All / Pasay / Taguig. Scrolls sideways on narrow phones.
export function FilterTabs({
  label,
  options,
  value,
  onChange,
  soft,
  fill,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  // The small grey toggle (Upcoming / All) instead of the white tab bar with a navy selection.
  soft?: boolean;
  // On phones the tabs share the full width equally; from laptop width they fit their text.
  fill?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const slide = useSlideTo(ref, '[aria-pressed="true"]', [value, options.join()]);
  return (
    <div
      ref={ref}
      role="group"
      aria-label={label}
      className={cn(
        'relative flex max-w-full gap-1 overflow-x-auto p-1',
        soft ? 'rounded-lg bg-page p-0.5' : 'rounded-xl border border-line bg-surface',
        fill && 'w-full lg:w-auto',
      )}
    >
      {/* The selection: one highlight that slides to whichever tab is picked. */}
      {!soft && (
        <span
          aria-hidden
          style={slide.style}
          className={cn(
            'pointer-events-none absolute top-0 left-0 rounded-lg bg-action',
            slide.animate &&
              'transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none',
          )}
        />
      )}
      {options.map((option, i) => (
        <Fragment key={option}>
          <button
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option)}
            className={cn(
              'shrink-0 rounded-lg font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand-link',
              fill && 'flex-1 lg:flex-none',
              soft
                ? 'min-h-11 min-w-11 px-3 text-[13px] lg:min-h-8 lg:min-w-0'
                : 'relative z-10 min-h-11 px-4 text-sm transition-colors duration-200',
              option === value
                ? soft
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-white'
                : soft
                  ? 'text-subtle hover:text-ink'
                  : 'text-ink hover:text-brand-text',
            )}
          >
            {option}
          </button>
          {/* A thin line between tabs; it fades while either neighbour is the selected one. */}
          {!soft && i < options.length - 1 && (
            <span
              aria-hidden
              className={cn(
                'my-auto h-5 w-px shrink-0 bg-line transition-opacity duration-200 motion-reduce:transition-none',
                (option === value || options[i + 1] === value) && 'opacity-0',
              )}
            />
          )}
        </Fragment>
      ))}
    </div>
  );
}

// A filter with its name written above it, in small capitals: "BRANCH" over the field.
export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="mb-1.5 block text-xs font-semibold tracking-wider text-subtle uppercase">
        {label}
      </span>
      {children}
    </div>
  );
}

// A search field with a magnifier. The label is read by screen readers and shown as the hint.
// `className` replaces the width (a full-width box inside a form).
export function SearchBox({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <label className={cn('relative block w-full sm:w-72', className)}>
      <span className="sr-only">{label}</span>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-icon"
        strokeWidth={1.7}
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={label}
        className="min-h-11 w-full rounded-xl border border-field-border bg-surface pr-3 pl-10 text-base text-ink outline-none placeholder:text-placeholder focus-visible:ring-2 focus-visible:ring-brand-link"
      />
    </label>
  );
}

// The big search field at the top of a filter card: a magnifier, the text, and a clear button
// once something is typed. `className` sets its width in the card.
export function FilterSearch({
  label,
  placeholder,
  value,
  onChange,
  className,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <div className={cn('relative min-w-0', className)}>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-icon"
      />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full rounded-xl border border-line bg-page pr-12 pl-11 text-base text-ink outline-none placeholder:text-placeholder focus-visible:border-brand-link focus-visible:ring-2 focus-visible:ring-brand-link [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-1.5 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-subtle outline-none hover:bg-line/60 hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link"
        >
          <X aria-hidden className="size-4" />
        </button>
      )}
    </div>
  );
}
