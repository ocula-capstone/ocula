import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { cancelOrder, listBills, recordPayment } from '@/api/orders';
import { useBranch } from '@/features/branches/branchContext';
import { manilaToday } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { showUndo } from '@/lib/undoToast';
import type { Bill, PaymentMethod } from '@/types/clinic';

// Billing's orders at the branch being worked in (GET /orders), kept under 'orders', and the two
// changes made from an order: a payment and a cancel. Both refresh the orders, the patient's record
// (its balance) and the job orders (pickup waits on the balance).

export type BillTab = 'Unpaid' | 'Today';

export function useBills(tab: BillTab) {
  const { current } = useBranch();
  const today = manilaToday();
  const result = useQuery({
    queryKey: ['orders', current?.id ?? 'all', tab === 'Today' ? today : 'unpaid'],
    queryFn: () => listBills(current?.id, tab === 'Today' ? { day: today } : { withBalance: true }),
    placeholderData: keepPreviousData,
  });
  return {
    bills: result.data ?? [],
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      ['orders', 'patients', 'job-orders'].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] }),
      ),
    );
}

export function useRecordPayment() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({
      bill,
      ...payment
    }: {
      bill: Bill;
      amount: number;
      method: PaymentMethod;
      reference: string;
    }) => recordPayment(bill.id, payment),
    onSuccess: (_, { bill, amount }) =>
      showUndo(`${formatPeso(amount)} received from ${bill.patient}`),
    onSettled: refresh,
  });
}

export function useCancelOrder() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ bill, reason }: { bill: Bill; reason: string }) => cancelOrder(bill.id, reason),
    onSuccess: (_, { bill }) => showUndo(`${bill.code} cancelled`),
    onSettled: refresh,
  });
}
