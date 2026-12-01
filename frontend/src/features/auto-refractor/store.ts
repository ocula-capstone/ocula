import { useSyncExternalStore } from 'react';
import { finishExam, startExam } from '@/features/appointments/store';
import { showUndo } from '@/lib/undoToast';
import { scans as seeded } from '@/mocks/data/samples';
import type { Appointment, Reading, Scan } from '@/types/clinic';

// Demo only: stands in for the slip photo, OCR and the final prescription until the real
// Auto-refractor and prescription screens exist. The scans live in memory, like the visits.
let scans: Scan[] = [...seeded];
const listeners = new Set<() => void>();
const set = (next: Scan[]) => {
  scans = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useScans = (): Scan[] => useSyncExternalStore(subscribe, () => scans);

// A made-up machine reading, as if read from the slip.
const SAMPLE: { od: Reading; os: Reading } = {
  od: ['-1.75', '-0.50', '180'],
  os: ['-2.00', '-0.75', '175'],
};

const timeNow = () =>
  new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Manila',
  }).format(new Date());

// Adds the first reading to a visit. That moves the visit from Waiting to In exam (and only from
// Waiting: a visit already further along stays where it is).
export function addSampleReading(visit: Appointment) {
  set([
    {
      id: `SC-demo-${Date.now()}`,
      visitId: visit.id,
      patient: visit.patient,
      time: timeNow(),
      ...SAMPLE,
      status: 'Needs review',
    },
    ...scans,
  ]);
  startExam(visit.id);
  showUndo(`Sample reading added for ${visit.patient}`);
}

// Saves the final prescription for a scan. The scan becomes Exam done, and its visit moves from
// In exam to Exam done.
export function saveFinalPrescription(scan: Scan, doctor: string) {
  set(scans.map((s) => (s.id === scan.id ? { ...s, status: 'Exam done' } : s)));
  if (scan.visitId) finishExam(scan.visitId);
  showUndo(`Final prescription saved for ${scan.patient}, prescribed by ${doctor}`);
}
