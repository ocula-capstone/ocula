import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { errorMessage } from '@/api/client';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  getOrder,
  listBills,
  listMyOrders,
  recordPayment,
  refundOrder,
  updateOrder,
  type NewOrder,
} from '@/api/orders';
import type { PaymentDraft } from '@/features/orders/PaymentFields';
import { jobPlace, isOrderNo } from '@/features/orders/rules';
import { keepSameBranch, useBranch } from '@/features/branches/branchContext';
import { manilaToday } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { matchesSearch } from '@/lib/search';
import { showUndo } from '@/lib/undoToast';
import { useDebounced } from '@/lib/useDebounced';
import { useRefresh } from '@/lib/useRefresh';
import type { Bill } from '@/types/clinic';

// Orders, kept under 'orders': Billing's lists at the branch being worked in (GET /orders), one
// open order, the patient's own orders (My orders), and the changes: a new order, a payment, a
// refund and a cancel. Each change refreshes the orders, the patient's record (its balance) and the
// job orders (pickup waits on the balance).

export type BillTab = 'Unpaid' | 'Paid' | 'Today';

// The tab's orders matching the search. An order number is looked up on the server, so older orders
// (paid, or from another day) are found too.
export function useBills(tab: BillTab, query: string) {
  const { current } = useBranch();
  const today = manilaToday();
  const orderNo = useDebounced(isOrderNo(query.trim()) ? query.trim() : '', 300);
  const result = useQuery({
    queryKey: ['orders', current?.id ?? 'all', orderNo || (tab === 'Today' ? today : tab)],
    queryFn: () =>
      orderNo
        ? listBills(current?.id, { search: orderNo })
        : listBills(
            current?.id,
            tab === 'Today'
              ? { day: today }
              : tab === 'Paid'
                ? { paid: true }
                : { withBalance: true },
          ),
    placeholderData: keepSameBranch(current?.id ?? 'all'),
  });
  const bills = result.data ?? [];
  return {
    bills: orderNo ? bills : bills.filter((b) => matchesSearch(query, b.patient, b.code)),
    isLoading: result.isPending,
    error: result.error,
    retry: () => void result.refetch(),
  };
}

// The signed-in patient's own orders (GET /me/orders).
export const useMyOrders = () => useQuery({ queryKey: ['orders', 'mine'], queryFn: listMyOrders });

// One order by id, kept under 'orders' so every change refreshes it.
const billQuery = (id: string) => ({
  queryKey: ['orders', 'one', id],
  queryFn: () => getOrder(id),
});

// The order open in a window, kept fresh after a payment (so a paid order stays open, receipt and
// all). openBill loads it first: openingId says which, for an "Opening…" button, and a failed load
// shows in the toast. An order already in hand (a Billing row) opens at once.
export function useOpenBill() {
  const queryClient = useQueryClient();
  const [openId, setOpenId] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const bill = useQuery({ ...billQuery(openId), enabled: openId !== '' }).data;
  const openBill = (order: string | Bill) => {
    if (typeof order !== 'string') {
      queryClient.setQueryData(billQuery(order.id).queryKey, order);
      return setOpenId(order.id);
    }
    const id = order;
    setOpeningId(id);
    queryClient
      .fetchQuery(billQuery(id))
      .then(
        () => setOpenId(id),
        (e: unknown) => showUndo(errorMessage(e)),
      )
      .finally(() => setOpeningId(null));
  };
  return { bill, openingId, openBill, closeBill: () => setOpenId('') };
}

// After an order changes: the order lists, the patient's record (its balance) and the job orders
// (pickup waits on the balance; picking up completes the order).
export const useOrdersRefresh = () => useRefresh('orders', 'patients', 'job-orders');

// The amount as typed, sent as a number.
const toPayment = (d: PaymentDraft) => ({ ...d, amount: Number(d.amount) });

// Saves a new order, confirms it, then takes the down payment when there is one. When the confirm
// is refused (not enough stock), the draft is kept and the next save changes it instead of making
// another; if the patient changed, the old draft is cancelled first. A refused down payment leaves
// the order saved: the toast says so, and the payment is taken from the order later.
export function useSaveOrder() {
  const refresh = useOrdersRefresh();
  const draft = useRef<{ id: string; patientId: string } | null>(null);
  return useMutation({
    mutationFn: async ({
      order,
      job,
      lab = null,
      downPayment,
    }: {
      order: NewOrder;
      // Glasses to make or a repair: a job order tracks them to pickup, at `lab` (null: the lab).
      job: boolean;
      lab?: string | null;
      downPayment: PaymentDraft | null;
    }) => {
      if (draft.current?.patientId === order.patientId) await updateOrder(draft.current.id, order);
      else {
        // A draft has no payment, so it can always be cancelled; a failure only leaves it in Today.
        if (draft.current)
          await cancelOrder(draft.current.id, 'Replaced by a new order').catch(() => undefined);
        draft.current = { id: (await createOrder(order)).id, patientId: order.patientId };
      }
      const bill = await confirmOrder(draft.current.id, job, lab);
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
      confirmOrder(bill.id, job, jobPlace(bill.items)),
    onSuccess: (_, { bill }) => showUndo(`${bill.code} confirmed`),
    onSettled: refresh,
  });
}

// Money given back on a confirmed order, the amount as typed.
export function useRefundOrder() {
  const refresh = useOrdersRefresh();
  return useMutation({
    mutationFn: ({ bill, refund, reason }: { bill: Bill; refund: PaymentDraft; reason: string }) =>
      refundOrder(bill.id, { ...toPayment(refund), reason }),
    onSuccess: (_, { bill, refund }) =>
      showUndo(`${formatPeso(Number(refund.amount))} refunded to ${bill.patient}`),
    onSettled: refresh,
  });
}

// Cancels an order; what was paid is refunded in the same step the way `refund` says.
export function useCancelOrder() {
  const refresh = useOrdersRefresh();
  return useMutation({
    mutationFn: ({
      bill,
      reason,
      refund,
    }: {
      bill: Bill;
      reason: string;
      refund?: Pick<PaymentDraft, 'method' | 'reference'>;
    }) => cancelOrder(bill.id, reason, refund),
    onSuccess: (_, { bill }) => showUndo(`${bill.code} cancelled`),
    onSettled: refresh,
  });
}
