import { useSyncExternalStore } from 'react';
import { formatManilaTime } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import { sampleReading, scans as seeded } from '@/mocks/samples';
import type { Appointment, Scan } from '@/types/clinic';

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

const timeNow = () => formatManilaTime(new Date().toISOString());

// Adds a reading for a waiting visit. On the real server, saving the first reading of an exam moves
// the visit to In exam by itself; this demo only lists the scan (real exams come with the Exams API).
export function addSampleReading(visit: Appointment) {
  set([
    {
      id: `SC-demo-${Date.now()}`,
      visitId: visit.id,
      patient: visit.patient,
      branch: visit.branch,
      time: timeNow(),
      ...sampleReading,
      status: 'Needs review',
    },
    ...scans,
  ]);
  showUndo(`Sample reading added for ${visit.patient}`);
}

// Saves the final prescription for a scan: its numbers become the ones the doctor settled on and the
// scan becomes Exam done. (The real server moves the visit to Exam done when the exam is finalized.)
export function saveFinalPrescription(scan: Scan, doctor: string) {
  set(
    scans.map((s) =>
      s.id === scan.id ? { ...s, od: scan.od, os: scan.os, status: 'Exam done' } : s,
    ),
  );
  showUndo(`Final prescription saved for ${scan.patient}, prescribed by ${doctor}`);
}
