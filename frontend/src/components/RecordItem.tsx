import type { ReactNode } from 'react';

// One item of a patient record section (Prescriptions and the record page): a title line with badges
// (and an action at the right), a detail line, then anything under it.
export function RecordItem({
  title,
  detail,
  badges,
  action,
  children,
}: {
  title: string;
  detail?: string;
  badges?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="border-t border-line py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-ink">{title}</p>
        {badges}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {detail && <p className="mt-0.5 text-[13px] text-subtle">{detail}</p>}
      {children}
    </li>
  );
}
