import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand';

// Every tone is a soft fill, a border of its own line colour and dark ink (light on the dark theme),
// all from the status tokens in index.css. Brand is the navy tint for what is closed and done.
const TONES: Record<StatusTone, string> = {
  neutral: 'border-neutral-line bg-neutral-soft text-ink',
  info: 'border-info-line bg-info-soft text-info-ink',
  success: 'border-success-line bg-success-soft text-success-ink',
  warning: 'border-warning-line bg-warning-soft text-warning-ink',
  danger: 'border-danger-line bg-danger-soft text-danger-ink',
  brand: 'border-brand/20 bg-brand/10 text-ink',
};

// A small coloured label for a status such as "pending" or "paid".
export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return (
    <Badge variant="outline" className={TONES[tone]}>
      {children}
    </Badge>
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
