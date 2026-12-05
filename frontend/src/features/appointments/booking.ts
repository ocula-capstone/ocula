import type { DayNote } from '@/components/CalendarPanel';
import type { PatientChoice } from '@/features/appointments/PatientPicker';
import type { GridTime } from '@/features/appointments/rules';
import { dayToDate } from '@/lib/dates';

// What a booking offers and how it is laid out: the services, the three steps, the shape of what a
// screen hands the modal to open it, where its times come from, and the long date in the review.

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
  // Staff: the doctor's server id, so the Doctor menu starts on them.
  doctorId?: string;
  day: string;
  time?: string;
  // Set when an existing visit is being moved.
  rescheduleId?: string;
}

// What the booking window has picked so far, handed to its source.
export interface BookingPick {
  today: string;
  day: string;
  // "9:30 AM", or '' while no time is picked.
  time: string;
  // The branch code.
  branch: string;
}

// Where a booking window's times come from and how it saves: the staff side (the server's free
// times) or a patient booking for themselves (in memory until task #12). Each is a hook the window
// calls with the visit it opened on and what is picked.
export interface BookingSource {
  times: GridTime[];
  // The picked time is no longer free.
  conflict: boolean;
  // Shown instead of the times while they load, or when there are none.
  notice?: string;
  dayNote?: (day: string) => DayNote | null;
  isDisabled: (day: string) => boolean;
  // Staff only: the Doctor menu (null is any doctor).
  doctors?: { id: string; name: string }[];
  doctorId?: string | null;
  onDoctor?: (id: string | null) => void;
  // The doctor shown in the review and once booked.
  who: string | null;
  saving: boolean;
  // Saves the visit; resolves to a message to show at the times, or null once saved.
  save: (patient: PatientChoice, service: string) => Promise<string | null>;
  // Clears what was saved, for "Book another".
  reset: () => void;
}
export type UseBookingSource = (start: BookingStart, pick: BookingPick) => BookingSource;

export const longDay = (day: string) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric' }).format(
    dayToDate(day),
  );
