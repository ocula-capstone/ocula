import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand';

// A status chip: a quiet tinted fill (no border), a small dot of the tone's colour and dark ink,
// all from the status tokens in index.css. Brand is the navy tint for what is closed and done.
const TONES: Record<StatusTone, string> = {
  neutral: 'bg-neutral-soft text-ink',
  info: 'bg-info-soft text-info-ink',
  success: 'bg-success-soft text-success-ink',
  warning: 'bg-warning-soft text-warning-ink',
  danger: 'bg-danger-soft text-danger-ink',
  brand: 'bg-brand/10 text-ink',
};

// A coloured label for a status such as "Confirmed" or "Paid": 30px tall, 13px text.
export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-[30px] shrink-0 items-center gap-2 rounded-lg px-3 text-[13px] font-medium whitespace-nowrap',
        TONES[tone],
      )}
    >
      <span aria-hidden className={cn('size-2 rounded-full', DOT[tone])} />
      {children}
    </span>
  );
}

// A state written out plainly, with a small dot of its colour: no border, no pill. The word carries
// the meaning and the dot only backs it up, so it still reads without colour. Text colours are dark
// enough to read on white (and light enough on the dark theme).
const DOT: Record<StatusTone, string> = {
  neutral: 'bg-icon',
  info: 'bg-info',
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  brand: 'bg-brand',
};
const TEXT: Record<StatusTone, string> = {
  neutral: 'text-subtle',
  info: 'text-info-ink',
  success: 'text-success-ink',
  warning: 'text-warning-ink',
  danger: 'text-danger-ink',
  brand: 'text-ink',
};

export function StatusLabel({
  tone,
  children,
  className,
}: {
  tone: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 text-sm leading-none font-medium whitespace-nowrap',
        TEXT[tone],
        className,
      )}
    >
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', DOT[tone])} />
      {children}
    </span>
  );
}
