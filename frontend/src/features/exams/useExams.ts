import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  addOutsidePrescription,
  attachSlipPhoto,
  correctExam,
  correctPrescription,
  countFinalExams,
  deleteDraftExam,
  startExam,
  saveExamReadings,
  listExams,
  listMyExams,
  listMyPrescriptions,
  readSlip,
  saveFinalPrescription,
  slipPhotoUrl,
  type Readings,
  type RxTerms,
} from '@/api/exams';
import { ApiError, errorMessage, fieldErrors } from '@/api/client';
import { branchQuery, useBranch } from '@/features/branches/branchContext';
import { fillFromSlip, readingsOf, slipMarks, slipNote } from '@/features/exams/rules';
import { manilaToday, weekOf } from '@/lib/dates';
import { loadOf, mergeLoads, useRefresh } from '@/lib/useRefresh';
import { showError, showUndo } from '@/lib/undoToast';
import type { Prescription, Scan } from '@/types/clinic';

// The exams at the branch being worked in (GET /exams), and the changes that move a visit on:
// starting the exam, saving its readings (the slip photo or the numbers) and the final prescription
// (Exam done). Each refreshes the exams and the visit lists.

// Today's exams, plus any exam still under review from an earlier day (one left unfinished at
// closing), so its visit can still reach Exam done. Newest first.
export function useExams() {
  const { current } = useBranch();
  const today = manilaToday();
  const [day, drafts] = useQueries({
    queries: [
      {
        ...branchQuery('exams', current?.id, today),
        queryFn: () => listExams(current?.id, { day: today }),
      },
      {
        ...branchQuery('exams', current?.id, 'drafts'),
        queryFn: () => listExams(current?.id, { status: 'draft' }),
      },
    ],
  });
  const earlier = (drafts.data ?? []).filter((e) => e.day !== today);
  return {
    exams: [...(day.data ?? []), ...earlier],
    ...mergeLoads(loadOf(day), loadOf(drafts)),
  };
}

// The signed-in patient's final exams, and apart from them their prescriptions (so one failing
// leaves the other on screen), newest first.
export function useMyExams() {
  const q = useQuery({ queryKey: ['exams', 'mine'], queryFn: listMyExams });
  return { exams: q.data ?? [], ...loadOf(q) };
}

export function useMyPrescriptions() {
  const q = useQuery({ queryKey: ['prescriptions', 'mine'], queryFn: listMyPrescriptions });
  return { prescriptions: q.data ?? [], ...loadOf(q) };
}

// What to show when the server refused a save: the field messages for numbers out of range (422),
// otherwise its own message.
export const examError = (e: unknown) =>
  e instanceof ApiError && e.fields ? Object.values(e.fields).join(' ') : errorMessage(e);

// What a form shows when the server refuses: each refused number's reason under its box, and a line
// above the buttons (pointing at the boxes, or the server's reason for anything else).
export function useRefusal() {
  const [error, setError] = useState('');
  const [boxes, setBoxes] = useState<Record<string, string>>({});
  const refused = (e: unknown) => {
    const fields = fieldErrors(e);
    setBoxes(fields);
    setError(Object.keys(fields).length ? 'Check the boxes marked in red.' : examError(e));
  };
  return { error, setError, boxes, refused };
}

// How many final exams a doctor did this week (Sunday to today, Manila), under 'exams' so a
// finalized exam refreshes it.
export function useExamsThisWeek(optometristId: string) {
  const today = manilaToday();
  return useQuery({
    queryKey: ['exams', 'count', optometristId, today],
    queryFn: () => countFinalExams(optometristId, weekOf(today)[0], today),
    enabled: optometristId !== '',
  });
}

// Starts an empty exam for a checked-in visit (or reopens its draft); the window then takes its
// readings.
export function useStartExam() {
  const refresh = useRefresh('exam');
  return useMutation({ mutationFn: startExam, onSettled: refresh });
}

// Saves the numbers typed (or read from the slip) to the draft exam.
export function useSaveReadings() {
  const refresh = useRefresh('exam');
  return useMutation({
    mutationFn: ({ scan, readings }: { scan: Scan; readings: Readings }) =>
      saveExamReadings(scan.id, readings),
    onSuccess: (_, { scan }) => showUndo(`Readings saved for ${scan.patient}`),
    onSettled: refresh,
  });
}

// The slip photo's link, asked only while it is shown.
export function useSlipPhoto(scan: Scan) {
  return useQuery({
    queryKey: ['exams', scan.id, 'photo'],
    queryFn: () => slipPhotoUrl(scan.id),
    enabled: Boolean(scan.hasPhoto),
    // The link lasts 5 minutes; a fresh one is asked after 4.
    staleTime: 4 * 60 * 1000,
  }).data;
}

// Google is busy (or the request ran out of time): the same advice either way.
const SLIP_BUSY = 'Google is busy. Try again later, or type the numbers.';
const slipError = (e: unknown) =>
  e instanceof ApiError && (e.code === 'ocr_busy' || e.status === 504)
    ? SLIP_BUSY
    : errorMessage(e);

// Reads the exam's slip photo; the exams list then shows the filled numbers.
function useReadSlip() {
  const refresh = useRefresh('exam');
  return useMutation({ mutationFn: readSlip, onSettled: refresh });
}

// The numbers of a draft exam and its slip reading: the exam's own numbers (to compare with), the
// boxes as typed, and the boxes the slip filled ("From slip"), with the note under the photo.
// `idleNote` is the note before any reading.
export function useSlipBoxes(scan: Scan, idleNote: string) {
  const [exam, setExam] = useState<Readings>(() => readingsOf(scan));
  const [readings, setReadings] = useState<Readings>(exam);
  const [filled, setFilled] = useState<string[] | null>(null);
  const read = useReadSlip();
  const marks = filled && slipMarks(readings, exam, filled);
  // How many boxes took the slip's numbers, counted once when a reading lands, so the note stays
  // true while staff go on editing.
  const [landed, setLanded] = useState<number | null>(null);
  const [counted, setCounted] = useState(filled);
  if (filled !== counted) {
    setCounted(filled);
    setLanded(marks ? marks.length : null);
  }
  const readSlip = () =>
    read.mutate(scan.id, {
      onSuccess: (res) => {
        const next = readingsOf(res.scan);
        // From the boxes as they are now: a number typed while it read stays.
        setReadings((boxes) => fillFromSlip(boxes, next, res.filled));
        setExam(next);
        setFilled(res.filled);
      },
    });
  return {
    exam,
    readings,
    setReadings,
    marks: marks ?? [],
    readSlip,
    reading: read.isPending,
    error: read.error ? slipError(read.error) : '',
    note: slipNote({ pending: read.isPending, failed: Boolean(read.error), landed, idleNote }),
  };
}

export function useFinishExam() {
  const refresh = useRefresh('exam');
  return useMutation({
    mutationFn: ({
      scan,
      readings,
      doctorId,
    }: {
      scan: Scan;
      readings: Readings;
      doctorId: string;
    }) => saveFinalPrescription(scan.id, readings, doctorId),
    onSuccess: (_, { scan }) => showUndo(`Final prescription saved for ${scan.patient}`),
    onSettled: refresh,
  });
}

export function useAddOutsidePrescription() {
  const refresh = useRefresh('exam');
  return useMutation({
    mutationFn: addOutsidePrescription,
    onSuccess: () => showUndo('Outside prescription added'),
    onSettled: refresh,
  });
}

// What the Edit window corrects: a final exam or a prescription.
export type Correction = { exam: Scan } | { prescription: Prescription };

export function useCorrection() {
  const refresh = useRefresh('correction');
  return useMutation({
    mutationFn: ({
      correction,
      before,
      after,
    }: {
      correction: Correction;
      before: Readings & RxTerms;
      after: Readings & RxTerms;
    }) =>
      'exam' in correction
        ? correctExam(correction.exam.id, before, after)
        : correctPrescription(correction.prescription.id, before, after),
    onSuccess: (_, { correction }) =>
      showUndo('exam' in correction ? 'Exam corrected' : 'Prescription corrected'),
    onSettled: refresh,
  });
}

// Deletes a draft exam started by mistake; the exams list drops it and its visit is Waiting again.
export function useDeleteDraft() {
  const refresh = useRefresh('exam');
  return useMutation({
    mutationFn: (scan: Scan) => deleteDraftExam(scan.id),
    onSuccess: (_, scan) => showUndo(`Draft exam deleted for ${scan.patient}`),
    onError: (e) => showError(examError(e)),
    onSettled: refresh,
  });
}

// Attaches or replaces the slip photo of an exam still under review.
export function useAttachPhoto() {
  const refresh = useRefresh('exam');
  return useMutation({
    mutationFn: ({ scan, photo }: { scan: Scan; photo: File }) => attachSlipPhoto(scan.id, photo),
    onSuccess: (_, { scan }) => showUndo(`Slip photo saved for ${scan.patient}`),
    onError: (e) => showError(examError(e)),
    onSettled: refresh,
  });
}
