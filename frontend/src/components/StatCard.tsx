import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// A dashboard figure: a label with its icon, a big number with a small note beside it, and a line
// underneath (usually a link to the screen that deals with it). `warm` is the amber card, used
// while something is overdue.
export function StatCard({
  label,
  icon: Icon,
  value,
  inlineNote,
  footer,
  warm,
}: {
  label: string;
  // The same icon as the card's menu item, so the eye links the two.
  icon: LucideIcon;
  value: string;
  // Small text beside the number, e.g. "5 done · 3 left".
  inlineNote?: string;
  footer?: ReactNode;
  warm?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'rounded-2xl border p-3.5 lg:p-5',
        warm ? 'border-warning-line bg-warning-soft' : 'border-line bg-surface',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={cn('text-[13px] font-medium', warm ? 'text-warning-ink' : 'text-subtle')}>
          {label}
        </p>
        {/* Phones leave the icon out: in a half-width card it squeezed the label onto two lines. */}
        <span
          aria-hidden
          className="-mt-1 hidden size-9 shrink-0 place-items-center rounded-xl bg-neutral-soft text-ink sm:grid"
        >
          <Icon className="size-[18px]" strokeWidth={1.8} />
        </span>
      </div>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span className="text-3xl leading-none font-bold tracking-tight text-ink tabular-nums">
          {value}
        </span>
        {inlineNote && (
          <span className={cn('text-[13px]', warm ? 'text-warning-ink' : 'text-subtle')}>
            {inlineNote}
          </span>
        )}
      </p>
      {footer && <div className="mt-3 text-[13px]">{footer}</div>}
    </div>
  );
}
