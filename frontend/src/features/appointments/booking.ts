import { dayToDate } from '@/lib/dates';

// What a booking offers and how it is laid out: the services, the three steps, the shape of what a
// screen hands the modal to open it, and the long date used in the review.

export const SERVICES = [
  'Eye exam',
  'Annual eye exam',
  'Contact lens fitting',
  'Contact lens follow-up',
  'Frame fitting',
  'Glasses pickup',
];

export const STEPS = [
  { title: 'Patient and service', hint: 'Who is coming, and what for.' },
  { title: 'Date and time', hint: 'Pick a day, then an open time.' },
  { title: 'Review and confirm', hint: 'Check the details, then book.' },
];

export interface BookingStart {
  patient?: string;
  patientId?: string;
  // The branch code; defaults to the branch being worked in.
  branch?: string;
  service?: string;
  doctor?: string | null;
  day: string;
  time?: string;
  // Set when an existing visit is being moved.
  rescheduleId?: string;
}

export const longDay = (day: string) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).format(
    dayToDate(day),
  );
