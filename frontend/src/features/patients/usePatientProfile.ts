import { useMutation, useQuery } from '@tanstack/react-query';
import { getMyPatient, getPatientHistory, resetPatientPassword } from '@/api/patients';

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
export const useMyPatient = () => useQuery({ queryKey: ['patients', 'me'], queryFn: getMyPatient });

// A new one-time password for the patient's login (the patient is signed out). `data` holds it once
// made, to show the desk.
export const useResetPassword = (id: string) =>
  useMutation({ mutationFn: () => resetPatientPassword(id) });
