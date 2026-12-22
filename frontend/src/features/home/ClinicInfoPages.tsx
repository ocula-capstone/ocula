import { Link } from 'react-router';
import { primaryButton, textLink } from '@/components/buttons';
import { PublicPage, TeamNote } from '@/features/home/PublicPage';

// About us and Contact: the clinic writes both (never written here), so each is marked until then.

export function AboutPage() {
  return (
    <PublicPage title="About us" description="MRB Optical Clinic, Pasay and Taguig.">
      <Link to="/book" className={primaryButton}>
        Book an eye exam
      </Link>
      <TeamNote>The clinic's story and team coming soon.</TeamNote>
    </PublicPage>
  );
}

export function ContactPage() {
  return (
    <PublicPage title="Contact us" description="Reach either branch, or book online.">
      <Link to="/book" className={primaryButton}>
        Book an eye exam
      </Link>
      <TeamNote>Phone, email and address coming soon.</TeamNote>
      <p className="text-sm text-subtle">
        See{' '}
        <Link to="/branches" className={textLink}>
          our branches
        </Link>{' '}
        for who sees patients where.
      </p>
    </PublicPage>
  );
}
