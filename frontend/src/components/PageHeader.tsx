import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { actionButton } from '@/components/buttons';
import { cn } from '@/lib/utils';

// The title and one line of context at the top of a screen, with the screen's main action at the
// right of the title (a "+ New ..." button), on phones too. A grid, not a wrap: the title and the
// button share the first row, and the line of context runs the full width under both, so a long
// line can never push the button down.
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
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 lg:items-start">
      <h1 className="text-2xl font-bold tracking-tight text-ink lg:text-[28px]">{title}</h1>
      {actions && <div className="col-start-2 row-start-1 flex justify-end">{actions}</div>}
      {description && <p className="col-span-2 text-sm text-subtle">{description}</p>}
    </header>
  );
}

// The one "create" action of a screen. It goes in PageHeader's `actions`: at the right of the page
// title on every screen size, so the eye finds it first and it costs no height on a phone. It
// never floats: a button over the content hides the last rows and the patient bottom bar. It is
// 44px tall (a comfortable tap) and as wide as its label. If a very narrow phone cannot fit it
// beside the title it drops under the title, still at the right.
export function PrimaryAction({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn(actionButton, 'ml-auto gap-2 px-4')}>
      <Plus aria-hidden className="size-5" strokeWidth={2} />
      {label}
    </button>
  );
}

// A screen that is not built yet: just its title.
export function Placeholder({ title }: { title: string }) {
  return <h1 className="p-6 text-2xl font-semibold">{title}</h1>;
}
