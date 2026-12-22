import type { ComponentProps, ReactNode } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// Form boxes with their label above and their error below, tied together for screen readers. Spread
// react-hook-form's register() into them: it supplies the name, which is also the box's id.

// The plain box look for a select or a text area, matching the input.
const BOX =
  'w-full rounded-lg border border-field-border bg-surface px-3 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand-link aria-invalid:border-destructive';

interface FieldProps {
  label: string;
  error?: string;
  name?: string;
}

function Shell({ label, error, name, children }: FieldProps & { children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      {children}
      {error && (
        <p id={`${name}-error`} className="text-sm text-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}

const described = (name: string | undefined, error: string | undefined) => ({
  id: name,
  name,
  'aria-invalid': !!error,
  'aria-describedby': error ? `${name}-error` : undefined,
});

export function FormField({ label, error, name, ...props }: FieldProps & ComponentProps<'input'>) {
  return (
    <Shell label={label} error={error} name={name}>
      {/* The same focus ring as the selects and search boxes beside it, not shadcn's faint one. */}
      <Input
        className="focus-visible:ring-2 focus-visible:ring-brand-link"
        {...described(name, error)}
        {...props}
      />
    </Shell>
  );
}

export function FormSelect({
  label,
  error,
  name,
  children,
  ...props
}: FieldProps & ComponentProps<'select'>) {
  return (
    <Shell label={label} error={error} name={name}>
      <select {...described(name, error)} className={`${BOX} h-9`} {...props}>
        {children}
      </select>
    </Shell>
  );
}

export function FormTextArea({
  label,
  error,
  name,
  ...props
}: FieldProps & ComponentProps<'textarea'>) {
  return (
    <Shell label={label} error={error} name={name}>
      <textarea {...described(name, error)} rows={3} className={`${BOX} py-2`} {...props} />
    </Shell>
  );
}

// A tick box with its label beside it.
export function FormCheck({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-brand"
      />
      {label}
    </label>
  );
}

// The message at the top of a form for an error that belongs to no single box.
export function FormError({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger-ink">
      {message}
    </p>
  ) : null;
}
