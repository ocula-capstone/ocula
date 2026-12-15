import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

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
