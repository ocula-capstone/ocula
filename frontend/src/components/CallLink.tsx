import { Phone } from 'lucide-react';
import { iconOutlineButton, outlineButton, textLink } from '@/components/buttons';
import { cn } from '@/lib/utils';

// Dials the number on a phone: a "Call" button, a square phone icon for tight rows, or a
// "Call patient" text link (the job board). The person's name is always in the accessible name.
export function CallLink({
  phone,
  name,
  variant = 'button',
}: {
  phone: string;
  name: string;
  variant?: 'button' | 'icon' | 'link';
}) {
  const href = `tel:${phone}`;
  if (variant === 'link')
    return (
      <a href={href} aria-label={`Call ${name}`} className={cn(textLink, 'gap-1.5 text-ink')}>
        <Phone aria-hidden className="size-4" strokeWidth={1.8} />
        Call patient
      </a>
    );
  if (variant === 'icon')
    return (
      <a href={href} aria-label={`Call ${name}`} className={iconOutlineButton}>
        <Phone aria-hidden className="size-[18px]" strokeWidth={1.8} />
      </a>
    );
  return (
    <a href={href} className={outlineButton}>
      Call<span className="sr-only"> {name}</span>
    </a>
  );
}
