import { useMutation, useQuery, useQueryClient, useQueries } from '@tanstack/react-query';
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
  BOARD_STATUSES,
  listJobOrders,
  markJobOrderContacted,
  advanceJobOrder,
} from '@/api/orders';
import type { PaymentDraft } from '@/features/orders/PaymentFields';
import { jobPlace, isOrderNo, isShades, JOB_NEXT } from '@/features/orders/rules';
import { branchQuery, useBranch } from '@/features/branches/branchContext';
import { manilaToday, addDays } from '@/lib/dates';
import { formatPeso } from '@/lib/money';
import { matchesSearch } from '@/lib/format';
import { showError, showUndo } from '@/lib/undoToast';
import { useDebounced, useRefresh, loadOf, mergeLoads } from '@/lib/useRefresh';
import type { Bill, JobOrder, ProductCategory } from '@/types/clinic';
import { listProducts } from '@/api/inventory';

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
    ...branchQuery('orders', current?.id, orderNo || (tab === 'Today' ? today : tab)),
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
        (e: unknown) => showError(errorMessage(e)),
      )
      .finally(() => setOpeningId(null));
  };
  return { bill, openingId, openBill, closeBill: () => setOpenId('') };
}

// The amount as typed, sent as a number.
const toPayment = (d: PaymentDraft) => ({ ...d, amount: Number(d.amount) });

// Saves a new order, confirms it, then takes the down payment when there is one. When the confirm
// is refused (not enough stock), the draft is kept and the next save changes it instead of making
// another; if the patient changed, the old draft is cancelled first. A refused down payment leaves
// the order saved: the toast says so, and the payment is taken from the order later.
export function useSaveOrder() {
  const refresh = useRefresh('order');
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
      paymentError
        ? showError(`${bill.code} saved, but the down payment was not: ${paymentError}`)
        : showUndo(`${bill.code} saved for ${bill.patient}`),
    onSettled: refresh,
  });
}

export function useRecordPayment() {
  const refresh = useRefresh('order');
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
  const refresh = useRefresh('order');
  return useMutation({
    mutationFn: ({ bill, job }: { bill: Bill; job: boolean }) =>
      confirmOrder(bill.id, job, jobPlace(bill.items)),
    onSuccess: (_, { bill }) => showUndo(`${bill.code} confirmed`),
    onSettled: refresh,
  });
}

// Money given back on a confirmed order, the amount as typed.
export function useRefundOrder() {
  const refresh = useRefresh('order');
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
  const refresh = useRefresh('order');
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

// Job orders at the branch being worked in (GET /job-orders), kept under 'job-orders', one list per
// status.

// Every column of the board; Picked up keeps the last 7 days, asked of the server (older ones are in
// the patient's record). shortcut: each column fetches its newest 100; page through them if a branch
// ever has more at one stage, or more pickups in 7 days than that.
export function useJobBoard() {
  const { current } = useBranch();
  const since = addDays(manilaToday(), -6);
  const results = useQueries({
    queries: BOARD_STATUSES.map((status) => {
      const from = status === 'released' ? since : undefined;
      return {
        ...branchQuery('job-orders', current?.id, status, from ?? ''),
        queryFn: () => listJobOrders(status, current?.id, from),
      };
    }),
  });
  return {
    jobOrders: results.flatMap((r) => r.data ?? []),
    ...mergeLoads(...results.map(loadOf)),
  };
}

// Glasses ready for pickup: the To call list's Glasses ready tab.
export function useReadyJobOrders() {
  const { current } = useBranch();
  const result = useQuery({
    ...branchQuery('job-orders', current?.id, 'ready'),
    queryFn: () => listJobOrders('ready', current?.id),
  });
  return {
    jobOrders: result.data ?? [],
    ...loadOf(result),
  };
}

// A card's next step (advanceJobOrder; JOB_NEXT says it): to the lab, ready, or picked up. A
// refusal (money still owed, or moved meanwhile) shows in the toast, and the board refreshes either
// way.
export function useAdvanceJob() {
  const refresh = useRefresh('order');
  return useMutation({
    mutationFn: advanceJobOrder,
    onSuccess: (_, j) => showUndo(`${j.patient}: ${JOB_NEXT[j.stage]?.done}`),
    onError: (e) => showError(errorMessage(e)),
    onSettled: refresh,
  });
}

// "Mark called" on a job order; a 409 (picked up or cancelled meanwhile) shows in the toast, and
// the list refreshes either way.
export function useMarkJobCalled() {
  const refresh = useRefresh('job');
  const { mutate, isPending } = useMutation({
    mutationFn: (j: JobOrder) => markJobOrderContacted(j.id),
    onSuccess: (_, j) => showUndo(`${j.patient} marked as called`),
    onError: (e) => showError(errorMessage(e)),
    onSettled: refresh,
  });
  return { markCalled: mutate, isCalling: isPending };
}

// The products New order picks from (GET /products), with the stock at the branch being worked in.

// Every product of one kind, for a dropdown. Shades have their own category now, but shades still
// filed as frames (named "… shades") count as shades until they are moved, so the frame and shades
// lists both read the frames.
export function useKindProducts(kind: ProductCategory) {
  const { current } = useBranch();
  const categories = kind === 'shades' ? ['shades', 'frame'] : [kind];
  const results = useQueries({
    queries: categories.map((category) => ({
      ...branchQuery('products', current?.id, category),
      queryFn: () => listProducts({ category }, current?.id),
    })),
  });
  const all = results.flatMap((r) => r.data ?? []);
  return {
    products:
      kind === 'frame' || kind === 'shades'
        ? all.filter((p) => isShades(p) === (kind === 'shades'))
        : all,
    ...mergeLoads(...results.map(loadOf)),
  };
}
