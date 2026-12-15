import { useMutation, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/api/client';
import { fieldCheckIn, getFieldQueue } from '@/api/fieldWork';
import { useBranch } from '@/features/branches/branchContext';
import { showUndo } from '@/lib/undoToast';
import { useRefresh } from '@/lib/useRefresh';

// A company's queue for today, kept under 'field-work'; nothing is asked until a company is picked.
// It reloads every 30 s: on site the doctor starts exams on another device.
export const useFieldQueue = (companyId: string) =>
  useQuery({
    queryKey: ['field-work', companyId],
    queryFn: () => getFieldQueue(companyId),
    enabled: companyId !== '',
    refetchInterval: 30_000,
  });

// Checks a patient in at the company, for the branch picked in the branch menu. The visit joins
// the day's appointments, and a walk-in gets the company on their file.
export function useFieldCheckIn(companyId: string) {
  const { current } = useBranch();
  const refresh = useRefresh('field-work', 'appointments', 'patients');
  return useMutation({
    mutationFn: ({ id }: { id: string; name: string }) =>
      fieldCheckIn({ companyId, patientId: id, branchId: current?.id ?? '' }),
    onSuccess: (_, { name }) => showUndo(`${name} checked in`),
    onError: (e) => showUndo(errorMessage(e)),
    onSettled: refresh,
  });
}
