import { HttpResponse, http } from 'msw';
import { addDays, manilaDayKey, manilaToday } from '@/lib/dates';
import { toCentavos } from '@/lib/money';
import { branches } from '@/mocks/branches';
import { authedUser, body, error, unauthorized, wait } from '@/mocks/handlers';
import { patients, receipts } from '@/mocks/samples';

// Orders as the server keeps them, built from the demo receipts on first use (tests replace the
// samples): one item each, at the patient's home branch, half paid when Partial. Payments and cancels
// change them for the rest of the visit.

interface MockPayment {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  paidAt: string;
  receivedBy: { fullName: string };
}
interface MockOrder {
  id: string;
  patient: { id: string; fullName: string };
  branch: string;
  item: string;
  total: number;
  status: 'confirmed' | 'cancelled';
  createdAt: string;
  payments: MockPayment[];
}

let orderList: MockOrder[] | undefined;
const allOrders = () =>
  (orderList ??= receipts.map((r) => {
    const patient = patients.find((p) => p.name === r.patient);
    const day = addDays(manilaToday(), -r.ageDays);
    const paid = r.status === 'Paid' ? r.amount : r.status === 'Partial' ? r.amount / 2 : 0;
    return {
      id: r.id,
      patient: { id: patient?.id ?? r.patient, fullName: r.patient },
      branch: patient?.branch ?? '',
      item: r.items,
      total: r.amount,
      status: 'confirmed',
      createdAt: `${day}T10:00:00+08:00`,
      payments: paid
        ? [
            {
              id: `${r.id}-p1`,
              amount: paid,
              method: 'cash',
              reference: null,
              paidAt: `${day}T10:05:00+08:00`,
              receivedBy: { fullName: 'Rica Santos' },
            },
          ]
        : [],
    };
  }));

const paidOf = (o: MockOrder) => o.payments.reduce((sum, p) => sum + p.amount, 0);
const balanceOf = (o: MockOrder) => (o.status === 'cancelled' ? 0 : o.total - paidOf(o));

const toApiOrder = (o: MockOrder) => ({
  id: o.id,
  code: o.id,
  status: o.status,
  createdAt: o.createdAt,
  patient: o.patient,
  items: [{ product: { name: o.item }, quantity: 1, unitPrice: o.total, lineTotal: o.total }],
  subtotal: o.total,
  discount: 0,
  total: o.total,
  amountPaid: paidOf(o),
  balance: balanceOf(o),
  payments: o.payments,
  jobOrder: null,
});

const find = (id: unknown) => allOrders().find((o) => o.id === id);

export const orderHandlers = [
  http.get('*/api/orders', async ({ request }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const q = new URL(request.url).searchParams;
    const branch = branches.find((b) => b.id === q.get('branchId'));
    const from = q.get('from');
    const to = q.get('to');
    const items = allOrders()
      .filter((o) => !branch || o.branch === branch.name)
      .filter((o) => q.get('withBalance') !== 'true' || balanceOf(o) > 0)
      .filter((o) => !from || manilaDayKey(o.createdAt) >= from)
      .filter((o) => !to || manilaDayKey(o.createdAt) <= to)
      .map(toApiOrder);
    return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 100 });
  }),
  http.post('*/api/orders/:id/payments', async ({ request, params }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    const order = find(params.id);
    if (!order) return error(404, 'not_found', 'Order not found.');
    const { amount, method, reference } = await body(request);
    const ref = typeof reference === 'string' ? reference.trim() : '';
    const fields: Record<string, string> = {};
    if (typeof amount !== 'number' || !(amount > 0)) fields.amount = 'Enter an amount above 0.';
    if (method !== 'cash' && !ref) fields.reference = 'Enter the reference number.';
    if (Object.keys(fields).length)
      return error(422, 'validation_failed', 'Please check the highlighted fields.', fields);
    if (toCentavos(amount as number) > toCentavos(balanceOf(order)))
      return error(409, 'overpayment', 'This is more than the balance.');
    order.payments.push({
      id: `${order.id}-p${order.payments.length + 1}`,
      amount: amount as number,
      method: String(method),
      reference: ref || null,
      paidAt: new Date().toISOString(),
      receivedBy: { fullName: user.fullName },
    });
    return HttpResponse.json(toApiOrder(order), { status: 201 });
  }),
  http.post('*/api/orders/:id/cancel', async ({ request, params }) => {
    await wait();
    if (!authedUser(request)) return unauthorized();
    const order = find(params.id);
    if (!order) return error(404, 'not_found', 'Order not found.');
    if (order.payments.length)
      return error(409, 'has_payments', 'This order has payments, so it cannot be cancelled.');
    order.status = 'cancelled';
    return HttpResponse.json(toApiOrder(order));
  }),
];
