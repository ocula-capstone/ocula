import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getMyPatient,
  getPatientHistory,
  resetPatientPassword,
  updateMyDetails,
  type MyDetails,
} from '@/api/patients';
import { loadOf } from '@/lib/useRefresh';

// One patient's record. Under ['patients'], so every save that touches a patient (an edit, a
// booking, a recall, a final exam) refreshes it along with the patient list.
export const usePatientProfile = (id: string) =>
  useQuery({
    queryKey: ['patients', id, 'history'],
    queryFn: () => getPatientHistory(id),
    // Nothing is asked while no patient is chosen (a new order before its patient).
    enabled: id !== '',
  });

// The signed-in patient's own file (number and details), shared by the dashboard and Settings.
export function useMyPatient() {
  const result = useQuery({ queryKey: ['patients', 'mine'], queryFn: getMyPatient });
  return { patient: result.data, ...loadOf(result) };
}

// Saves the patient's own address and occupation (PATCH /me/patient), writing the saved file back
// where useMyPatient reads it.
export function useSaveMyDetails() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: MyDetails) => updateMyDetails(changes),
    onSuccess: (saved) => queryClient.setQueryData(['patients', 'mine'], saved),
  });
}

// A new one-time password for the patient's login (the patient is signed out). `data` holds it once
// made, to show the desk.
export const useResetPassword = (id: string) =>
  useMutation({ mutationFn: () => resetPatientPassword(id) });
