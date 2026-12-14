import { cn } from '@/lib/utils';

// The four button looks used across the signed-in pages. All are at least 44px tall, and at half
// strength while disabled.
const base =
  'inline-flex min-h-11 items-center justify-center rounded-xl text-sm font-semibold outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50';

// The main button, also a screen's "create" action (Book an appointment, New patient, ...): blue,
// like every button.
export const primaryButton = `${base} bg-action px-5 text-white hover:bg-action-hover focus-visible:ring-action focus-visible:ring-offset-2`;
export const outlineButton = `${base} border border-field-border px-4 text-ink hover:bg-page focus-visible:ring-brand-link`;
// The job board's other steps: white, outlined in light grey.
export const cardButton = `${base} border border-neutral-line bg-surface px-4 text-ink hover:bg-page focus-visible:ring-brand-link`;
// The confirm button of a destructive question (cancel, mark as no-show).
export const dangerButton = `${base} bg-danger px-5 text-white hover:bg-danger-hover focus-visible:ring-danger focus-visible:ring-offset-2`;
// The buttons on a row of a list (Check in, Complete, Open records): small, to sit beside the small
// status badges, and one size so a column of them lines up. Every action is the same width. Two
// looks only: solid for the step that is waiting on you (Complete), and a soft blue tint for the
// rest. The "more" menu is a quiet grey square, like the filter fields. They look small but are
// easy to tap: an invisible strip above and below adds to the hit area.
const rowBase =
  'relative inline-flex h-8 items-center justify-center rounded-lg text-[13px] font-semibold outline-none after:absolute after:inset-x-0 after:-inset-y-1.5 focus-visible:ring-2 focus-visible:ring-brand-link';
export const rowAction = `${rowBase} w-28 shrink-0 gap-1.5 bg-action/10 text-action-text hover:bg-action/15`;
export const rowActionSolid = `${rowBase} w-28 shrink-0 gap-1.5 bg-action text-white hover:bg-action-hover focus-visible:ring-offset-2`;

// The main action of an appointment table row (Confirm, Check in, Open records, Rebook): as wide as
// its cell, 44px tall. Solid for the step waiting on you, outlined in blue for the rest, grey to
// open.
const tableBase =
  'inline-flex h-11 w-full items-center justify-center rounded-[10px] text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-action focus-visible:ring-offset-2';
export const tableActionSolid = `${tableBase} bg-action text-white hover:bg-action-hover`;
export const tableAction = `${tableBase} border border-action bg-surface text-action-text hover:bg-action/5`;
export const tableActionQuiet = `${tableBase} border border-field-border bg-surface text-ink hover:bg-page`;

// A square outline button holding one icon (call, book a visit): 44px on phones, 40px on desktop.
export const iconOutlineButton = cn(
  outlineButton,
  'size-11 shrink-0 px-0 text-action-text lg:size-10',
);
export const textLink =
  'inline-flex min-h-11 items-center rounded text-sm font-semibold text-brand-link underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-brand-link';

// A filter shown as a soft grey field with its name written above it (see FilterField): just the
// value and an arrow inside. Light blue while something is picked.
export const fieldTrigger = (active?: boolean) =>
  cn(
    'flex h-12 w-full items-center justify-between gap-2 rounded-xl px-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-brand-link',
    active ? 'bg-brand/10 hover:bg-brand/15' : 'bg-page hover:bg-line/60',
  );

export const filterTrigger = (active?: boolean) =>
  cn(
    'flex min-h-11 items-center gap-2 rounded-lg px-3 text-left outline-none hover:bg-page focus-visible:ring-2 focus-visible:ring-brand-link lg:min-h-12',
    active && 'bg-brand/10 hover:bg-brand/10',
  );

// The link at the foot of a stat card, with a tall tap area that does not push the card taller.
export const statLink = '-my-3.5 inline-block py-3.5 font-medium text-brand-link hover:underline';
