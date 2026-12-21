import type { ComponentProps, ReactNode } from 'react';
import { Link } from 'react-router';
import { CircleAlert, type LucideIcon, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface IconFieldProps extends ComponentProps<'input'> {
  label: string;
  icon: LucideIcon;
  iconClassName?: string;
  error?: string;
  helper?: string; // shown in the message line until there is an error
  prefix?: string; // fixed text chip (e.g. "+63") shown in place of the plain icon
  trailing?: ReactNode; // e.g. a Show/Hide button, inside the box on the right
}

export function IconField({
  label,
  icon: Icon,
  iconClassName,
  error,
  helper,
  prefix,
  trailing,
  name,
  className,
  ...props
}: IconFieldProps) {
  const messageId = error ? `${name}-error` : helper ? `${name}-hint` : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-[7px]">
      <Label htmlFor={name} className="text-[13px] font-medium text-ink">
        {label}
      </Label>
      {/* The box owns the border and focus ring; the shadcn Input inside is stripped bare. */}
      <div
        className={cn(
          'flex h-11 items-center gap-3 rounded-xl border bg-surface px-3.5 transition-shadow focus-within:ring-[3px]',
          error
            ? 'border-danger focus-within:ring-danger/15'
            : 'border-field-border focus-within:border-brand-link focus-within:ring-brand-link/15',
        )}
      >
        {prefix ? (
          <span className="-ml-3.5 flex items-center gap-1.5 self-stretch rounded-l-[11px] border-r border-field-border bg-page pr-3 pl-3.5 text-[13px] font-semibold text-ink">
            <Icon aria-hidden strokeWidth={1.8} className="size-4 text-brand-text" />
            {prefix}
          </span>
        ) : (
          <Icon
            aria-hidden
            strokeWidth={1.7}
            className={cn('size-[18px] shrink-0 text-field-border', iconClassName)}
          />
        )}
        <Input
          id={name}
          name={name}
          aria-invalid={!!error}
          aria-describedby={messageId}
          className={cn(
            'h-full min-w-0 flex-1 rounded-none border-0 bg-transparent p-0 text-sm text-ink shadow-none placeholder:text-placeholder focus-visible:border-0 focus-visible:ring-0 aria-invalid:border-0 aria-invalid:ring-0 md:text-sm dark:bg-transparent',
            className,
          )}
          {...props}
        />
        {trailing}
      </div>
      {/* One line is always reserved, so an error or hint never changes the form's height. */}
      <p
        id={messageId}
        className={cn(
          '-mt-1 flex min-h-4 items-start gap-1 text-xs leading-4',
          error ? 'text-danger-ink' : 'text-subtle',
        )}
      >
        {error ? (
          <>
            <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
            {error}
          </>
        ) : (
          helper
        )}
      </p>
    </div>
  );
}

// The Data Privacy consent a patient must give to register (required by the server). The notice
// opens in a new tab so the form keeps what was typed. A 20px box in a 44px tap row; the error sits
// under it and is read out with the box.
export function ConsentCheck({
  error,
  name = 'privacyConsent',
  ...props
}: ComponentProps<'input'> & { error?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 items-center gap-3">
        <input
          id={name}
          name={name}
          type="checkbox"
          aria-invalid={!!error}
          aria-describedby={error ? `${name}-error` : undefined}
          className="size-5 shrink-0 accent-brand"
          {...props}
        />
        <label htmlFor={name} className="text-sm text-ink">
          I have read and agree to the{' '}
          <Link
            to="/privacy"
            target="_blank"
            className="rounded font-semibold text-brand-link underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
          >
            Data Privacy Notice
          </Link>
          .
        </label>
      </div>
      {error && (
        <p
          id={`${name}-error`}
          role="alert"
          className="flex items-start gap-1 text-xs leading-4 text-danger-ink"
        >
          <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

// collapse: from 1280px (two-up fields) show only the eye icon; the aria-label keeps the full name.
export function ShowToggle({
  shown,
  label,
  onToggle,
  collapse,
}: {
  shown: boolean;
  label: string;
  onToggle: () => void;
  collapse?: boolean;
}) {
  const Icon = shown ? EyeOff : Eye;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`${shown ? 'Hide' : 'Show'} ${label}`}
      className={cn(
        'flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-1 text-[13px] font-medium text-subtle transition-colors hover:text-brand-link focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none',
        collapse && 'xl:-mr-1.5 xl:size-8 xl:justify-center',
      )}
    >
      <Icon className="size-[18px]" aria-hidden />
      <span className={cn(collapse && 'xl:hidden')}>{shown ? 'Hide' : 'Show'}</span>
    </button>
  );
}

interface MobileFieldProps extends ComponentProps<'input'> {
  label: string;
  icon: LucideIcon;
  iconClassName?: string;
  error?: string;
  helper?: string; // shown in the message line until there is an error
  prefix?: string; // fixed text chip (e.g. "+63") shown in place of the plain icon
  trailing?: ReactNode;
}

// Phone-width field: 54px box, 16px text (no iOS zoom). Same tokens and message line as IconField.
export function MobileField({
  label,
  icon: Icon,
  iconClassName,
  error,
  helper,
  prefix,
  trailing,
  name,
  ...props
}: MobileFieldProps) {
  const messageId = error ? `${name}-error` : helper ? `${name}-hint` : undefined;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-semibold text-ink">
        {label}
      </label>
      <div
        className={cn(
          'flex h-[54px] items-center gap-3 rounded-2xl border-[1.5px] bg-surface px-4 text-field-border transition focus-within:ring-4',
          error
            ? 'border-danger focus-within:ring-danger/15'
            : 'border-field-border focus-within:border-brand-link focus-within:ring-brand-link/15',
        )}
      >
        {prefix ? (
          <span className="-ml-4 flex items-center gap-2 self-stretch rounded-l-[14px] border-r-[1.5px] border-field-border bg-page pr-3.5 pl-4 text-sm font-semibold text-ink">
            <Icon size={18} strokeWidth={1.9} className="text-brand-text" aria-hidden />
            {prefix}
          </span>
        ) : (
          <Icon size={20} strokeWidth={1.8} aria-hidden className={cn('shrink-0', iconClassName)} />
        )}
        <input
          id={name}
          name={name}
          aria-invalid={!!error}
          aria-describedby={messageId}
          className="min-w-0 flex-1 bg-transparent text-base font-medium text-ink outline-none"
          {...props}
        />
        {trailing}
      </div>
      {/* One line is always reserved, so an error or hint never changes the form's height. */}
      <p
        id={messageId}
        className={cn(
          '-mt-1 flex min-h-4 items-start gap-1 text-[13px] leading-4',
          error ? 'font-semibold text-danger-ink' : 'text-subtle',
        )}
      >
        {error ? (
          <>
            <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
            {error}
          </>
        ) : (
          helper
        )}
      </p>
    </div>
  );
}

export function MobileShowToggle({
  shown,
  noun,
  onToggle,
}: {
  shown: boolean;
  noun: string;
  onToggle: () => void;
}) {
  const Icon = shown ? EyeOff : Eye;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`${shown ? 'Hide' : 'Show'} ${noun}`}
      className="-m-2 flex min-h-11 items-center gap-1.5 rounded-lg p-2 text-sm font-semibold text-subtle hover:text-brand-link focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none"
    >
      <Icon size={18} strokeWidth={1.8} aria-hidden />
      {shown ? 'Hide' : 'Show'}
    </button>
  );
}

export function MobileSubmitButton({
  pending,
  label,
  pendingLabel,
}: {
  pending: boolean;
  label: string;
  pendingLabel: string;
}) {
  return (
    <button
      type="submit"
      disabled={pending}
      className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-action text-base font-semibold text-white shadow-[0_2px_8px_-2px_color-mix(in_oklab,var(--color-action)_35%,transparent)] transition hover:bg-action-hover focus-visible:ring-4 focus-visible:ring-action/30 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-70"
    >
      {pending && <LoaderCircle className="size-5 animate-spin" aria-hidden />}
      {pending ? pendingLabel : label}
    </button>
  );
}
