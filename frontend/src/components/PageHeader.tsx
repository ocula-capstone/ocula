import type { ReactNode } from 'react';
import { primaryButton } from '@/components/buttons';
import { cn } from '@/lib/utils';

// The title and one line of context at the top of a screen, with the screen's main action at the
// right, centred against the two lines. When both do not fit on one row (a phone, a long title),
// the action drops below the text instead of squeezing the title onto several lines.
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-ink lg:text-[28px]">{title}</h1>
        {description && <p className="mt-1 text-sm text-subtle">{description}</p>}
      </div>
      {actions && <div className="flex max-w-full shrink-0 items-center">{actions}</div>}
    </header>
  );
}

// The one "create" action of a screen. It goes in PageHeader's `actions`: at the right of the page
// title on every screen size, so the eye finds it first and it costs no height on a phone. It
// never floats: a button over the content hides the last rows and the patient bottom bar. It is
// 44px tall (a comfortable tap) and as wide as its label. If a very narrow phone cannot fit it
// beside the title it drops under the title. A word, no icon: "New bill", not "+ New bill".
export function PrimaryAction({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn(primaryButton, 'ml-auto px-4')}>
      {label}
    </button>
  );
}

// A screen that is not built yet: just its title.
export function Placeholder({ title }: { title: string }) {
  return <h1 className="p-6 text-2xl font-semibold">{title}</h1>;
}
