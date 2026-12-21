import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import {
  addOutsidePrescription,
  attachSlipPhoto,
  countFinalExams,
  startExam,
  saveExamReadings,
  listExams,
  listMyExams,
  listMyPrescriptions,
  readSlip,
  saveFinalPrescription,
  slipPhotoUrl,
  type Readings,
} from '@/api/exams';
import { ApiError, errorMessage } from '@/api/client';
import { useBranch } from '@/features/branches/branchContext';
import { manilaToday, weekOf } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';
import type { Scan } from '@/types/clinic';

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
        queryKey: ['exams', current?.id ?? 'all', today],
        queryFn: () => listExams(current?.id, { day: today }),
      },
      {
        queryKey: ['exams', current?.id ?? 'all', 'drafts'],
        queryFn: () => listExams(current?.id, { status: 'draft' }),
      },
    ],
  });
  const earlier = (drafts.data ?? []).filter((e) => e.day !== today);
  return {
    exams: [...(day.data ?? []), ...earlier],
    isLoading: day.isPending || drafts.isPending,
    error: day.error ?? drafts.error,
    retry: () => {
      void day.refetch();
      void drafts.refetch();
    },
  };
}

// The signed-in patient's final exams and prescriptions, newest first.
export function useMyRecords() {
  const [exams, prescriptions] = useQueries({
    queries: [
      { queryKey: ['exams', 'mine'], queryFn: listMyExams },
      { queryKey: ['prescriptions', 'mine'], queryFn: listMyPrescriptions },
    ],
  });
  return {
    exams: exams.data ?? [],
    prescriptions: prescriptions.data ?? [],
    isLoading: exams.isPending || prescriptions.isPending,
    error: exams.error ?? prescriptions.error,
    retry: () => {
      void exams.refetch();
      void prescriptions.refetch();
    },
  };
}

// What to show when the server refused a save: the field messages for numbers out of range (422),
// otherwise its own message.
export const examError = (e: unknown) =>
  e instanceof ApiError && e.fields ? Object.values(e.fields).join(' ') : errorMessage(e);

// The server's reason for each refused box (odSphere, pd, …), shown under that box.
export const boxErrors = (e: unknown): Record<string, string> =>
  e instanceof ApiError && e.fields ? e.fields : {};

// An exam moves its visit (In exam, Exam done): the visit lists, the patient's record and the
// field-work queue follow.
const useExamRefresh = () => useRefresh('exams', 'appointments', 'patients', 'field-work');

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
  const refresh = useExamRefresh();
  return useMutation({ mutationFn: startExam, onSettled: refresh });
}

// Saves the numbers typed (or read from the slip) to the draft exam.
export function useSaveReadings() {
  const refresh = useExamRefresh();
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
export const slipError = (e: unknown) =>
  e instanceof ApiError && (e.code === 'ocr_busy' || e.status === 504)
    ? SLIP_BUSY
    : errorMessage(e);

// Reads the exam's slip photo; the exams list then shows the filled numbers.
export function useReadSlip() {
  const refresh = useExamRefresh();
  return useMutation({ mutationFn: readSlip, onSettled: refresh });
}

export function useFinishExam() {
  const refresh = useExamRefresh();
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
  const refresh = useExamRefresh();
  return useMutation({
    mutationFn: addOutsidePrescription,
    onSuccess: () => showUndo('Outside prescription added'),
    onSettled: refresh,
  });
}

// Attaches or replaces the slip photo of an exam still under review.
export function useAttachPhoto() {
  const refresh = useExamRefresh();
  return useMutation({
    mutationFn: ({ scan, photo }: { scan: Scan; photo: File }) => attachSlipPhoto(scan.id, photo),
    onSuccess: (_, { scan }) => showUndo(`Slip photo saved for ${scan.patient}`),
    onError: (e) => showUndo(examError(e)),
    onSettled: refresh,
  });
}
