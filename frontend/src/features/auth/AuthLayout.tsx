import { Bell, Calendar, FileText, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

// The Ocula logo: the same image as the browser-tab icon.
const LOGO_SRC = '/favicon.png';

const features: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: FileText,
    title: 'Access Your Records',
    text: 'View your exam history and prescriptions anytime.',
  },
  {
    icon: Calendar,
    title: 'Schedule Appointments',
    text: 'Book appointments at Pasay or Taguig branches.',
  },
  {
    icon: Bell,
    title: 'Get Reminders',
    text: 'Hear from us before your visit and when your glasses are ready.',
  },
];

const REGISTER_TEXT =
  'Create a patient account to access your records and stay connected with MRB Optical Clinic.';

// Stays fixed to the screen height while the form scrolls: logo top, content middle, copyright
// bottom. The patient features are left out on the clinic sign-in.
export function BrandPanel({
  description = REGISTER_TEXT,
  forPatients = true,
}: {
  description?: string;
  forPatients?: boolean;
}) {
  return (
    <aside className="relative hidden w-[48%] shrink-0 flex-col justify-between self-start overflow-hidden bg-navy-900 px-[38px] py-10 lg:sticky lg:top-0 lg:flex lg:h-screen">
      <div
        aria-hidden
        className="absolute top-[-163px] left-[223px] size-[420px] rounded-full bg-navy-800"
      />
      <div
        aria-hidden
        className="absolute top-[420px] left-[-213px] size-[520px] rounded-full bg-navy-700"
      />
      <div className="relative flex items-center gap-[14px]">
        <img src={LOGO_SRC} alt="" className="h-[56px] w-[58px] object-contain" />
        <div>
          <p className="text-[28px] leading-none font-bold text-white">Ocula</p>
          <p className="mt-1.5 text-[10px] font-normal tracking-[0.22em] text-navy-dim uppercase">
            Optical Clinic Management
          </p>
        </div>
      </div>
      <div className="relative">
        <h2 className="text-[40px] leading-[1.18] font-bold text-balance text-white">
          Your vision,
          <br />
          <span className="text-brand-on-dark">our priority.</span>
        </h2>
        <p className="mt-3.5 max-w-[420px] text-[13px] leading-[1.7] text-navy-muted">
          {description}
        </p>
        <ul className="mt-7 flex flex-col gap-[22px]">
          {(forPatients ? features : []).map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-center gap-[14px]">
              <span className="grid size-[38px] shrink-0 place-items-center rounded-[10px] bg-white/10">
                <Icon className="size-5 text-white" strokeWidth={1.6} aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">{title}</p>
                <p className="mt-0.5 text-xs text-navy-muted">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="relative text-xs text-navy-dim">
        © 2026 MRB Optical Clinic. All rights reserved.
      </p>
    </aside>
  );
}

// Phone-width frame shared by login and register: a navy header and a white sheet with rounded top
// corners. Under 640px it fills the screen; from 640px up it is a centered 475px card.
export function AuthMobileShell({
  lead,
  title,
  subtitle,
  children,
}: {
  lead: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh items-stretch justify-center bg-navy-900 font-sans sm:items-center sm:bg-page sm:px-6 sm:py-12">
      <div className="relative flex w-full flex-col overflow-hidden bg-navy-900 sm:max-w-[475px] sm:rounded-[32px] sm:shadow-auth-panel">
        {/* decorative circles */}
        <div
          aria-hidden
          className="absolute top-[-190px] right-[-170px] size-[400px] rounded-full bg-navy-800"
        />
        <div
          aria-hidden
          className="absolute top-[-210px] right-[-200px] size-[360px] rounded-full bg-navy-700"
        />

        <header className="relative flex flex-col gap-5 px-6 pt-6 pb-5 sm:px-9">
          <div className="flex items-center gap-[13px]">
            <img src={LOGO_SRC} alt="" className="size-[40px] object-contain" />
            <div className="flex flex-col gap-[5px]">
              <span className="text-[18px] leading-none font-bold tracking-[-0.01em] text-white">
                Ocula
              </span>
              <span className="text-[10px] font-medium tracking-[0.18em] text-navy-muted uppercase">
                Optical Clinic Management
              </span>
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {/* a <p>, not a heading: the page's single <h1> is the title in the white sheet */}
            <p className="text-[26px] leading-[1.15] font-bold tracking-[-0.01em] text-balance text-white">
              Your vision, <span className="text-brand-on-dark">our priority.</span>
            </p>
            <p className="text-sm leading-relaxed text-navy-muted">{lead}</p>
          </div>
        </header>

        <main className="relative flex flex-1 flex-col gap-6 rounded-t-[32px] bg-surface px-6 pt-9 pb-[calc(2rem+env(safe-area-inset-bottom))] sm:px-9">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[28px] leading-[1.15] font-bold tracking-[-0.01em] text-balance text-ink">
              {title}
            </h1>
            <p className="text-[15px] leading-normal text-subtle">{subtitle}</p>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}

// A sign-in or sign-up page: the brand panel and a card on wide screens, the navy shell on phones.
export function AuthFrame({
  desktop,
  forPatients = true,
  wide = false,
  brand,
  lead,
  title,
  subtitle,
  children,
}: {
  desktop: boolean;
  forPatients?: boolean;
  // The sign-up card is wider than the sign-in one.
  wide?: boolean;
  brand?: string;
  lead: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  if (!desktop)
    return (
      <AuthMobileShell lead={lead} title={title} subtitle={subtitle}>
        {children}
      </AuthMobileShell>
    );
  return (
    <div className="flex min-h-screen font-sans">
      <BrandPanel description={brand} forPatients={forPatients} />
      <main className="flex flex-1 flex-col justify-center bg-page px-10 py-8">
        <div
          className={`mx-auto w-full ${wide ? 'max-w-[640px]' : 'max-w-[480px]'} rounded-2xl border border-line bg-surface p-8 shadow-auth-card`}
        >
          <header className="mb-6">
            <h1 className="text-[28px] leading-[1.2] font-bold text-balance text-ink">{title}</h1>
            <p className="mt-1 text-sm text-subtle">{subtitle}</p>
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}

// The error, or else a notice, above a form.
export function AuthMessages({ error, notice }: { error: string; notice?: string | false }) {
  if (error)
    return (
      <p
        role="alert"
        className="rounded-xl border border-danger-line bg-danger-soft p-3.5 text-sm text-danger-ink"
      >
        {error}
      </p>
    );
  return notice ? (
    <p role="status" className="rounded-xl border border-line bg-page p-3.5 text-sm text-ink">
      {notice}
    </p>
  ) : null;
}

// The links under a sign-in or sign-up form (give them textLink). The phone shell spaces its own
// parts; the desktop card needs the gap.
export function AuthFooter({ desktop, children }: { desktop: boolean; children: ReactNode }) {
  return (
    <div className={cn('text-center text-sm text-subtle [&_a]:px-1', desktop && 'mt-3')}>
      {children}
    </div>
  );
}
