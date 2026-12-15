import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import {
  addOutsidePrescription,
  attachSlipPhoto,
  countFinalExams,
  createExam,
  listExams,
  readSlip,
  saveFinalPrescription,
  slipPhotoUrl,
  type NewExam,
  type Readings,
} from '@/api/exams';
import { ApiError, errorMessage } from '@/api/client';
import { useBranch } from '@/features/branches/branchContext';
import { manilaToday, weekOf } from '@/lib/dates';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';
import type { Scan } from '@/types/clinic';

// The exams at the branch being worked in (GET /exams), and the two saves that move a visit on:
// starting the exam with its readings (the visit becomes In exam) and the final prescription (Exam
// done). Both refresh the exams and the visit lists.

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

// What to show when the server refused a save: the field messages for numbers out of range (422),
// otherwise its own message.
export const examError = (e: unknown) =>
  e instanceof ApiError && e.fields ? Object.values(e.fields).join(' ') : errorMessage(e);

// The server's reason for each refused box (odSphere, pd, …), shown under that box.
export const boxErrors = (e: unknown): Record<string, string> =>
  e instanceof ApiError && e.fields ? e.fields : {};

// The patient's record lists the exam and its prescription.
const useExamRefresh = () => useRefresh('exams', 'appointments', 'patients');

// How many final exams a doctor did this week (Sunday to today, Manila), under 'exams' so a
// finalized exam refreshes it.
export function useExamsThisWeek(optometristId: string) {
  const today = manilaToday();
  const { data } = useQuery({
    queryKey: ['exams', 'count', optometristId, today],
    queryFn: () => countFinalExams(optometristId, weekOf(today)[0], today),
    enabled: optometristId !== '',
  });
  return data;
}

// Starts the exam, then attaches the slip photo when one was taken. A photo that fails to save does
// not undo the exam: the toast says so, and the numbers typed are kept.
export function useStartExam() {
  const refresh = useExamRefresh();
  return useMutation({
    mutationFn: async ({ photo, ...input }: NewExam & { patient: string; photo: File | null }) => {
      const exam = await createExam(input);
      if (!photo) return null;
      try {
        await attachSlipPhoto(exam.id, photo);
        return null;
      } catch (e) {
        return examError(e);
      }
    },
    onSuccess: (photoError, { patient }) =>
      showUndo(
        photoError
          ? `Exam started for ${patient}, but the photo was not saved: ${photoError}`
          : `Exam started for ${patient}`,
      ),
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
