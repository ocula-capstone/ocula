import type { ReactNode } from 'react';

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
