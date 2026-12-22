import type { ComponentProps, ReactNode } from 'react';
import { Link } from 'react-router';
import { CircleAlert, type LucideIcon, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

// The two looks of an auth field: a laptop's compact one, and a phone's 54px box with 16px text (no
// iOS zoom). Same tokens and message line in both.
const LOOK = {
  desktop: {
    wrap: 'gap-[7px]',
    label: 'text-[13px] font-medium text-ink',
    box: 'h-11 rounded-xl border px-3.5 transition-shadow focus-within:ring-[3px]',
    prefix: '-ml-3.5 gap-1.5 rounded-l-[11px] border-r pr-3 pl-3.5 text-[13px]',
    prefixIcon: 'size-4',
    prefixStroke: 1.8,
    icon: 'size-[18px] text-field-border',
    iconStroke: 1.7,
    input:
      'h-full rounded-none border-0 p-0 text-sm text-ink shadow-none placeholder:text-placeholder focus-visible:border-0 focus-visible:ring-0 aria-invalid:border-0 aria-invalid:ring-0 md:text-sm dark:bg-transparent',
    message: 'text-xs',
    error: 'text-danger-ink',
  },
  phone: {
    wrap: 'gap-1.5',
    label: 'text-sm font-semibold text-ink',
    box: 'h-[54px] rounded-2xl border-[1.5px] px-4 text-field-border transition focus-within:ring-4',
    prefix: '-ml-4 gap-2 rounded-l-[14px] border-r-[1.5px] pr-3.5 pl-4 text-sm',
    prefixIcon: 'size-[18px]',
    prefixStroke: 1.9,
    icon: 'size-5',
    iconStroke: 1.8,
    input: 'text-base font-medium text-ink outline-none',
    message: 'text-[13px]',
    error: 'font-semibold text-danger-ink',
  },
};

interface AuthFieldProps extends ComponentProps<'input'> {
  label: string;
  icon: LucideIcon;
  // The phone look (LOOK.phone).
  phone?: boolean;
  iconClassName?: string;
  error?: string;
  helper?: string; // shown in the message line until there is an error
  prefix?: string; // fixed text chip (e.g. "+63") shown in place of the plain icon
  trailing?: ReactNode; // e.g. a Show/Hide button, inside the box on the right
}

export function AuthField({
  label,
  icon: Icon,
  phone,
  iconClassName,
  error,
  helper,
  prefix,
  trailing,
  name,
  className,
  ...props
}: AuthFieldProps) {
  const look = LOOK[phone ? 'phone' : 'desktop'];
  const messageId = error ? `${name}-error` : helper ? `${name}-hint` : undefined;
  // The laptop look uses the shadcn label and input (the input stripped bare); the phone plain ones.
  const LabelTag = phone ? 'label' : Label;
  const InputTag = phone ? 'input' : Input;

  return (
    <div className={cn('flex min-w-0 flex-col', look.wrap)}>
      <LabelTag htmlFor={name} className={look.label}>
        {label}
      </LabelTag>
      {/* The box owns the border and focus ring. */}
      <div
        className={cn(
          'flex items-center gap-3 bg-surface',
          look.box,
          error
            ? 'border-danger focus-within:ring-danger/15'
            : 'border-field-border focus-within:border-brand-link focus-within:ring-brand-link/15',
        )}
      >
        {prefix ? (
          <span
            className={cn(
              'flex items-center self-stretch border-field-border bg-page font-semibold text-ink',
              look.prefix,
            )}
          >
            <Icon
              aria-hidden
              strokeWidth={look.prefixStroke}
              className={cn('text-brand-text', look.prefixIcon)}
            />
            {prefix}
          </span>
        ) : (
          <Icon
            aria-hidden
            strokeWidth={look.iconStroke}
            className={cn('shrink-0', look.icon, iconClassName)}
          />
        )}
        <InputTag
          id={name}
          name={name}
          aria-invalid={!!error}
          aria-describedby={messageId}
          className={cn('min-w-0 flex-1 bg-transparent', look.input, className)}
          {...props}
        />
        {trailing}
      </div>
      {/* One line is always reserved, so an error or hint never changes the form's height. */}
      <p
        id={messageId}
        className={cn(
          '-mt-1 flex min-h-4 items-start gap-1 leading-4',
          look.message,
          error ? look.error : 'text-subtle',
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

// Show or hide a password, in the laptop or the phone look. collapse (laptop): from 1280px (two-up
// fields) show only the eye icon; the aria-label keeps the full name.
export function ShowToggle({
  shown,
  label,
  onToggle,
  phone,
  collapse,
}: {
  shown: boolean;
  label: string;
  onToggle: () => void;
  phone?: boolean;
  collapse?: boolean;
}) {
  const Icon = shown ? EyeOff : Eye;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`${shown ? 'Hide' : 'Show'} ${label}`}
      className={cn(
        'flex items-center gap-1.5 text-subtle hover:text-brand-link focus-visible:ring-2 focus-visible:ring-brand-link focus-visible:outline-none',
        phone
          ? '-m-2 min-h-11 rounded-lg p-2 text-sm font-semibold'
          : 'min-h-8 shrink-0 rounded-md px-1 text-[13px] font-medium transition-colors',
        !phone && collapse && 'xl:-mr-1.5 xl:size-8 xl:justify-center',
      )}
    >
      <Icon className="size-[18px]" strokeWidth={phone ? 1.8 : 2} aria-hidden />
      <span className={cn(!phone && collapse && 'xl:hidden')}>{shown ? 'Hide' : 'Show'}</span>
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
