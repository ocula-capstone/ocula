import type { DoctorChange } from '@/api/scheduleChanges';
import type { DoctorHours } from '@/api/schedules';
import { from24 } from '@/features/appointments/days';

type Doctor = DoctorHours['optometrist'];

export interface DoctorIn {
  // Who the weekly hours put at the branch that day, and when ("9:00 AM – 5:00 PM").
  scheduled: Doctor;
  hours: string;
  // Who is in instead, when a one-day change moved the scheduled doctor's visits.
  change: DoctorChange | null;
}

// The doctors in at a branch on one day: each doctor the weekly hours put there (a doctor with two
// spells, e.g. Pasay morning and evening, is one row), with any one-day change replacing them.
export function doctorsIn(hours: DoctorHours[], changes: DoctorChange[]): DoctorIn[] {
  const rows = new Map<string, { scheduled: Doctor; times: string[] }>();
  for (const h of hours) {
    const row = rows.get(h.optometrist.id) ?? { scheduled: h.optometrist, times: [] };
    row.times.push(`${from24(h.startTime)} – ${from24(h.endTime)}`);
    rows.set(h.optometrist.id, row);
  }
  return [...rows.values()].map(({ scheduled, times }) => ({
    scheduled,
    hours: times.join(', '),
    change: changes.find((c) => c.replaces.id === scheduled.id) ?? null,
  }));
}

// Every doctor with weekly hours anywhere, once each, by name: who can be in.
export const allDoctors = (hours: DoctorHours[]): Doctor[] =>
  [...new Map(hours.map((h) => [h.optometrist.id, h.optometrist])).values()].sort((a, b) =>
    a.fullName.localeCompare(b.fullName),
  );

// Who is away on a day: with two doctors, every change that day replaces the same one. null when
// both are in.
export const awayOn = (changes: DoctorChange[]): Doctor | null => changes[0]?.replaces ?? null;

// A branch's line for the day: each scheduled doctor and hours, or who is in instead.
export const doctorInWords = ({ scheduled, hours, change }: DoctorIn) =>
  change
    ? `${change.optometrist.fullName}, ${hours} (${scheduled.fullName} away)`
    : `${scheduled.fullName}, ${hours}`;
