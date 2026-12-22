import { Link } from 'react-router';
import { primaryButton } from '@/components/buttons';
import { PublicPage, TeamNote } from '@/features/home/PublicPage';

// The public landing page. Its welcome text and FAQs come from the clinic (never written here).
export function HomePage() {
  return (
    <PublicPage title="MRB Optical Clinic" description="Pasay and Taguig branches.">
      <Link to="/book" className={primaryButton}>
        Book an eye exam
      </Link>
      <TeamNote>Welcome text from the clinic coming soon.</TeamNote>
      <TeamNote>Frequently asked questions coming soon.</TeamNote>
    </PublicPage>
  );
}
