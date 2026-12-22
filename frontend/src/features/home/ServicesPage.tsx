import { Link } from 'react-router';
import { tableAction } from '@/components/buttons';
import { SERVICES } from '@/features/appointments/booking';
import { PublicPage, TeamNote } from '@/features/home/PublicPage';
import { cn } from '@/lib/utils';

// The services a visit can be booked for (the booking window's list). Booking starts signed out at
// /book, which cannot carry the service yet, so every link is plain /book.
export function ServicesPage() {
  return (
    <PublicPage title="Services" description="What you can book a visit for.">
      <TeamNote>Descriptions and prices of each service coming soon.</TeamNote>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {SERVICES.map((s) => (
          <li
            key={s}
            className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4"
          >
            <p className="font-semibold text-ink">{s}</p>
            <Link to="/book" aria-label={`Book: ${s}`} className={cn(tableAction, 'w-auto px-4')}>
              Book
            </Link>
          </li>
        ))}
      </ul>
    </PublicPage>
  );
}
