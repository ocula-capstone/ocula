import { Phone } from 'lucide-react';
import { iconOutlineButton, outlineButton, textLink } from '@/components/buttons';
import { cn } from '@/lib/utils';

// Dials the number on a phone. The text button says "Call"; the icon button is a square with a
// phone, for tight rows. Either way the person's name is part of the accessible name.
export function CallLink({
  phone,
  name,
  icon,
  link,
}: {
  phone: string;
  name: string;
  icon?: boolean;
  // A text link with a phone, "Call patient" (the job board).
  link?: boolean;
}) {
  if (link) {
    return (
      <a
        href={`tel:${phone}`}
        aria-label={`Call ${name}`}
        className={cn(textLink, 'gap-1.5 text-ink')}
      >
        <Phone aria-hidden className="size-4" strokeWidth={1.8} />
        Call patient
      </a>
    );
  }
  if (icon) {
    return (
      <a href={`tel:${phone}`} aria-label={`Call ${name}`} className={iconOutlineButton}>
        <Phone aria-hidden className="size-[18px]" strokeWidth={1.8} />
      </a>
    );
  }
  return (
    <a href={`tel:${phone}`} className={outlineButton}>
      Call<span className="sr-only"> {name}</span>
    </a>
  );
}
