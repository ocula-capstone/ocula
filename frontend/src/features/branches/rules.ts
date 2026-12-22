import type { DoctorChange } from '@/api/scheduleChanges';
import type { Doctor, DoctorHours } from '@/api/schedules';
import { from24 } from '@/features/appointments/days';
import type { Role } from '@/types/auth';

interface DoctorIn {
  // Who the weekly hours put at the branch that day, and when ("9:00 AM – 5:00 PM").
  scheduled: Doctor;
  hours: string;
  // Who is in instead, when a one-day change moved the scheduled doctor's visits.
  change: DoctorChange | null;
}

// The doctors in at a branch on one day: each doctor the weekly hours put there (a doctor with two
// spells, e.g. Pasay morning and evening, is one row), with any one-day change replacing them.
export function branchDoctorsIn(
  branchId: string,
  hours: DoctorHours[],
  changes: DoctorChange[],
): DoctorIn[] {
  const rows = new Map<string, { scheduled: Doctor; times: string[] }>();
  for (const h of hours.filter((x) => x.branch.id === branchId)) {
    const row = rows.get(h.optometrist.id) ?? { scheduled: h.optometrist, times: [] };
    row.times.push(`${from24(h.startTime)} – ${from24(h.endTime)}`);
    rows.set(h.optometrist.id, row);
  }
  return [...rows.values()].map(({ scheduled, times }) => ({
    scheduled,
    hours: times.join(', '),
    change: changes.find((c) => c.branch.id === branchId && c.replaces.id === scheduled.id) ?? null,
  }));
}

// A branch's line for the day: each scheduled doctor and hours, or who is in instead.
export const doctorInWords = ({ scheduled, hours, change }: DoctorIn) =>
  change
    ? `${change.optometrist.fullName}, ${hours} (${scheduled.fullName} away)`
    : `${scheduled.fullName}, ${hours}`;

// The branches where a doctor has hours that day (where their visits would move from).
export const branchesOf = (doctor: Doctor, hours: DoctorHours[]) => [
  ...new Map(
    hours.filter((h) => h.optometrist.id === doctor.id).map((h) => [h.branch.id, h.branch]),
  ).values(),
];

// Every doctor with weekly hours anywhere, once each, by name: who can be in.
export const allDoctors = (hours: DoctorHours[]): Doctor[] =>
  [...new Map(hours.map((h) => [h.optometrist.id, h.optometrist])).values()].sort((a, b) =>
    a.fullName.localeCompare(b.fullName),
  );

// Staff and doctors work inside a branch; the admin sees every branch and patients pick per visit.
export const worksInBranch = (role: Role) => role === 'staff' || role === 'optometrist';
