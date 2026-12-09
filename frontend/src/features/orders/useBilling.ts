import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { errorMessage } from '@/api/client';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  listBills,
  recordPayment,
  updateOrder,
  type JobOrderStart,
  type NewOrder,
} from '@/api/orders';
import { listProducts } from '@/api/products';
import { useBranch } from '@/features/branches/branchContext';
import { manilaToday } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { showUndo } from '@/lib/undoToast';
import { useDebounced } from '@/lib/useDebounced';
import type { Bill, PaymentMethod } from '@/types/clinic';

// Billing's orders at the branch being worked in (GET /orders), kept under 'orders', and the changes:
// a new order, a payment and a cancel. Each refreshes the orders, the patient's record (its balance)
// and the job orders (pickup waits on the balance).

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

// The products matching what is typed, with the stock at this branch.
export function useProductSearch(q: string) {
  const { current } = useBranch();
  const searched = useDebounced(q.trim(), 300);
  const result = useQuery({
    queryKey: ['products', current?.id ?? 'all', 'search', searched],
    queryFn: () => listProducts({ search: searched }, current?.id),
    enabled: searched !== '',
  });
  return { matches: result.data ?? [], searching: q.trim() !== searched || result.isFetching };
}

// Every product of one category ('frame', 'lens'), with the stock at this branch, for a dropdown.
export function useCategoryProducts(category: string) {
  const { current } = useBranch();
  return (
    useQuery({
      queryKey: ['products', current?.id ?? 'all', category],
      queryFn: () => listProducts({ category }, current?.id),
    }).data ?? []
  );
}

export type Payment = { amount: number; method: PaymentMethod; reference: string };

// Saves a new order, confirms it, then takes the down payment when there is one. When the confirm is
// refused (not enough stock), the draft is kept and the next save changes it instead of making
// another (unless the patient changed). A refused down payment leaves the order saved: the toast
// says so, and the payment is taken from the order later.
export function useSaveOrder() {
  const refresh = useRefresh();
  const draft = useRef<{ id: string; patientId: string } | null>(null);
  return useMutation({
    mutationFn: async ({
      order,
      job,
      downPayment,
    }: {
      order: NewOrder;
      job: JobOrderStart | null;
      downPayment: Payment | null;
    }) => {
      if (draft.current?.patientId === order.patientId) await updateOrder(draft.current.id, order);
      else draft.current = { id: (await createOrder(order)).id, patientId: order.patientId };
      const bill = await confirmOrder(draft.current.id, job);
      draft.current = null;
      if (!downPayment) return { bill, paymentError: null };
      try {
        await recordPayment(bill.id, downPayment);
        return { bill, paymentError: null };
      } catch (e) {
        return { bill, paymentError: errorMessage(e) };
      }
    },
    onSuccess: ({ bill, paymentError }) =>
      showUndo(
        paymentError
          ? `${bill.code} saved, but the down payment was not: ${paymentError}`
          : `${bill.code} saved for ${bill.patient}`,
      ),
    onSettled: refresh,
  });
}

export function useRecordPayment() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ bill, ...payment }: { bill: Bill } & Payment) => recordPayment(bill.id, payment),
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
