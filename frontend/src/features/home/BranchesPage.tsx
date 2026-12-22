import { Link } from 'react-router';
import { primaryButton } from '@/components/buttons';
import { EmptyState } from '@/components/EmptyState';
import { Panel, PanelData } from '@/components/Panel';
import { PublicPage, TeamNote } from '@/features/home/PublicPage';
import { useDoctors, useFrames } from '@/features/home/useCatalog';
import { mergeLoads } from '@/lib/load';

// The branches, as the public catalog names them (the branch list itself needs a sign-in), each
// with the doctors who work there. Address, hours and map wait on the clinic.
export function BranchesPage() {
  const { doctors, ...doctorLoad } = useDoctors();
  const { frames, ...frameLoad } = useFrames();
  const branches = [
    ...new Map(
      [...frames.flatMap((f) => f.branches), ...doctors.flatMap((d) => d.branches)].map((b) => [
        b.id,
        b.name,
      ]),
    ),
  ].sort(([, a], [, b]) => a.localeCompare(b));

  return (
    <PublicPage title="Branches" description="Where to find us, and who sees patients there.">
      <Link to="/book" className={primaryButton}>
        Book an eye exam
      </Link>
      <PanelData {...mergeLoads(doctorLoad, frameLoad)}>
        {branches.length === 0 ? (
          <EmptyState title="No branches listed yet" />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {branches.map(([id, name]) => {
              const here = doctors.filter((d) => d.branches.some((b) => b.id === id));
              return (
                <Panel key={id} title={name}>
                  <p className="text-sm text-subtle">
                    {here.length
                      ? `Doctors: ${here.map((d) => d.fullName).join(', ')}`
                      : 'No doctors listed yet'}
                  </p>
                  <div className="mt-3">
                    <TeamNote>Address and hours coming soon.</TeamNote>
                  </div>
                </Panel>
              );
            })}
          </div>
        )}
      </PanelData>
    </PublicPage>
  );
}
