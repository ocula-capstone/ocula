import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { errorMessage } from '@/api/client';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  getOrder,
  listBills,
  recordPayment,
  updateOrder,
  type JobOrderStart,
  type NewOrder,
} from '@/api/orders';
import type { PaymentDraft } from '@/features/orders/PaymentFields';
import { useBranch } from '@/features/branches/branchContext';
import { manilaToday } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { matchesSearch } from '@/lib/search';
import { showUndo } from '@/lib/undoToast';
import { useDebounced } from '@/lib/useDebounced';
import { useRefresh } from '@/lib/useRefresh';
import type { Bill } from '@/types/clinic';

// Billing's orders at the branch being worked in (GET /orders), kept under 'orders', and the
// changes: a new order, a payment and a cancel. Each refreshes the orders, the patient's record
// (its balance) and the job orders (pickup waits on the balance).

export type BillTab = 'Unpaid' | 'Paid' | 'Today';

// An order number as typed: OR-000123, OR123 or 123.
const ORDER_NO = /^(or-?)?\d+$/i;

// Fully paid: completed orders, and confirmed ones with nothing owed (glasses not picked up yet).
// The server has no "paid" filter, so both lists are fetched and the owing ones dropped here.
const listPaid = (branchId: string | undefined) =>
  Promise.all([
    listBills(branchId, { status: 'confirmed' }),
    listBills(branchId, { status: 'completed' }),
  ]).then((lists) =>
    lists
      .flat()
      .filter((b) => b.balance === 0)
      .sort((a, b) => b.day.localeCompare(a.day)),
  );

// The tab's orders matching the search. An order number is looked up on the server, so older orders
// (paid, or from another day) are found too.
export function useBills(tab: BillTab, query: string) {
  const { current } = useBranch();
  const today = manilaToday();
  const orderNo = useDebounced(ORDER_NO.test(query.trim()) ? query.trim() : '', 300);
  const result = useQuery({
    queryKey: ['orders', current?.id ?? 'all', orderNo || (tab === 'Today' ? today : tab)],
    queryFn: () =>
      orderNo
        ? listBills(current?.id, { search: orderNo })
        : tab === 'Paid'
          ? listPaid(current?.id)
          : listBills(current?.id, tab === 'Today' ? { day: today } : { withBalance: true }),
    placeholderData: keepPreviousData,
  });
  const bills = result.data ?? [];
  return {
    bills: orderNo ? bills : bills.filter((b) => matchesSearch(query, b.patient, b.code)),
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// One order by id, for a window opened from the patient's record or the job-order board.
const billQuery = (id: string) => ({
  queryKey: ['orders', 'one', id],
  queryFn: () => getOrder(id),
});

// Opening an order: it is loaded first (openingId says which, for an "Opening…" button), then
// onOpen runs; a failed load shows in the toast. `bill` is the open order, kept fresh after a
// payment.
export function useOpenBill(openId: string) {
  const queryClient = useQueryClient();
  const [openingId, setOpeningId] = useState<string | null>(null);
  const bill = useQuery({ ...billQuery(openId), enabled: openId !== '' }).data;
  const openBill = (id: string, onOpen: () => void) => {
    setOpeningId(id);
    queryClient
      .fetchQuery(billQuery(id))
      .then(onOpen, (e: unknown) => showUndo(errorMessage(e)))
      .finally(() => setOpeningId(null));
  };
  return { bill, openingId, openBill };
}

// After an order changes: the order lists, the patient's record (its balance) and the job orders
// (pickup waits on the balance; picking up completes the order).
export const useOrdersRefresh = () => useRefresh('orders', 'patients', 'job-orders');

// The amount as typed, sent as a number.
const toPayment = (d: PaymentDraft) => ({ ...d, amount: Number(d.amount) });

// Saves a new order, confirms it, then takes the down payment when there is one. When the confirm
// is refused (not enough stock), the draft is kept and the next save changes it instead of making
// another (unless the patient changed). A refused down payment leaves the order saved: the toast
// says so, and the payment is taken from the order later.
export function useSaveOrder() {
  const refresh = useOrdersRefresh();
  const draft = useRef<{ id: string; patientId: string } | null>(null);
  return useMutation({
    mutationFn: async ({
      order,
      job,
      downPayment,
    }: {
      order: NewOrder;
      job: JobOrderStart | null;
      downPayment: PaymentDraft | null;
    }) => {
      if (draft.current?.patientId === order.patientId) await updateOrder(draft.current.id, order);
      else draft.current = { id: (await createOrder(order)).id, patientId: order.patientId };
      const bill = await confirmOrder(draft.current.id, job);
      draft.current = null;
      if (!downPayment) return { bill, paymentError: null };
      try {
        await recordPayment(bill.id, toPayment(downPayment));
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
  const refresh = useOrdersRefresh();
  return useMutation({
    mutationFn: ({ bill, payment }: { bill: Bill; payment: PaymentDraft }) =>
      recordPayment(bill.id, toPayment(payment)),
    onSuccess: (_, { bill, payment }) =>
      showUndo(`${formatPeso(Number(payment.amount))} received from ${bill.patient}`),
    onSettled: refresh,
  });
}

// Confirms an order left as a draft (its stock was short when it was made), with a job order for
// the lab when it has glasses to make. 409 insufficient_stock while the stock is still short.
export function useConfirmOrder() {
  const refresh = useOrdersRefresh();
  return useMutation({
    mutationFn: ({ bill, job }: { bill: Bill; job: boolean }) =>
      confirmOrder(bill.id, job ? { notes: bill.notes } : null),
    onSuccess: (_, { bill }) => showUndo(`${bill.code} confirmed`),
    onSettled: refresh,
  });
}

export function useCancelOrder() {
  const refresh = useOrdersRefresh();
  return useMutation({
    mutationFn: ({ bill, reason }: { bill: Bill; reason: string }) => cancelOrder(bill.id, reason),
    onSuccess: (_, { bill }) => showUndo(`${bill.code} cancelled`),
    onSettled: refresh,
  });
}
