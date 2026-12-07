import { MoreHorizontal } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

// The "⋯" button at the end of a row and its menu of what else can be done. `label` names it for
// screen readers ("More actions for Ana Reyes"). Risky items go last, under a MoreMenuSeparator, as
// MoreMenuItem danger.
export function MoreMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className="grid size-11 place-items-center rounded-[10px] text-subtle outline-none hover:bg-page hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link"
      >
        <MoreHorizontal aria-hidden className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52 p-1.5">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MoreMenuItem({
  danger,
  className,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuItem>, 'variant'> & { danger?: boolean }) {
  return (
    <DropdownMenuItem
      className={cn('min-h-11 px-3 text-sm', className)}
      variant={danger ? 'destructive' : 'default'}
      {...props}
    />
  );
}

export const MoreMenuSeparator = DropdownMenuSeparator;
