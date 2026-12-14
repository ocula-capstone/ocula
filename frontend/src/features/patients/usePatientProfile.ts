import { useMutation, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { getPatientHistory, recordConsent, resetPatientPassword } from '@/api/patients';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// One patient's record. Under ['patients'], so every save that touches a patient (an edit, a
// booking, a recall, a final exam) refreshes it along with the patient list.
export const usePatientProfile = (id: string) =>
  useQuery({
    queryKey: ['patients', id, 'history'],
    queryFn: () => getPatientHistory(id),
    // Nothing is asked while no patient is chosen (a new order before its patient).
    enabled: id !== '',
  });

// A new one-time password for the patient's login (the patient is signed out). `data` holds it once
// made, to show the desk.
export const useResetPassword = (id: string) =>
  useMutation({ mutationFn: () => resetPatientPassword(id) });

// Records that the patient signed the Data Privacy form (staff), then refreshes the record.
export function useRecordConsent(id: string, name: string) {
  const refresh = useRefresh('patients');
  return useMutation({
    mutationFn: () => recordConsent(id),
    onSuccess: () => showUndo(`${name}'s privacy consent recorded`),
    onError: (e) => showUndo(errorMessage(e)),
    onSettled: refresh,
  });
}
