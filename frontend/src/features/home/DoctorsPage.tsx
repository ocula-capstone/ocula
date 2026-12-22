import { Link } from 'react-router';
import { primaryButton } from '@/components/buttons';
import { EmptyState } from '@/components/EmptyState';
import { PanelData } from '@/components/Panel';
import { PublicPage } from '@/features/home/PublicPage';
import { useDoctors } from '@/features/home/useCatalog';
import { branchPlace } from '@/lib/branchName';

// The clinic's optometrists and their branches: names only, as the server lists them (no bios,
// photos or hours until the clinic supplies them).
export function DoctorsPage() {
  const { doctors, ...load } = useDoctors();
  return (
    <PublicPage title="Doctors" description="Our optometrists and the branches they work at.">
      <Link to="/book" className={primaryButton}>
        Book an eye exam
      </Link>
      <PanelData {...load}>
        {doctors.length === 0 ? (
          <EmptyState title="No doctors listed yet" />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {doctors.map((d) => (
              <li
                key={d.id}
                aria-label={d.fullName}
                className="rounded-2xl border border-line bg-surface p-4"
              >
                <p className="font-semibold text-ink">{d.fullName}</p>
                <p className="mt-1 text-sm text-subtle">
                  {d.branches.map((b) => branchPlace(b.name)).join(' · ') || 'No branch yet'}
                </p>
              </li>
            ))}
          </ul>
        )}
      </PanelData>
    </PublicPage>
  );
}
