import { HttpResponse, http } from 'msw';
// The helpers are only called when a request comes in, after both files have loaded, so importing
// back from handlers.ts (which lists reportHandlers) is safe.
import { authedUser, error, unauthorized, wait } from '@/mocks/handlers';
import { branches } from '@/mocks/branches';
import { manilaToday } from '@/lib/dates';
import type { RevenueReport } from '@/types/clinic';

// GET /reports/revenue as the server sends it (backend/src/reports/revenue.service.ts), with one
// demo day for any branch and date: admin, staff and doctors; patients get 403, a future day 422.
// shortcut: the same fixed day, not worked out from the fake orders; build it from them if a test
// or a demo needs today's real numbers.

const item = (
  productId: string,
  name: string,
  category: RevenueReport['items'][number]['category'],
  quantity: number,
  unitPrice: number,
) => ({ productId, name, category, quantity, unitPrice, amount: quantity * unitPrice });

const DEMO_DAY: Omit<
  RevenueReport,
  'reportNo' | 'branch' | 'date' | 'generatedAt' | 'generatedBy'
> = {
  sales: {
    gross: 13000,
    discounts: 500,
    net: 12500,
    orders: 10,
    cancelled: { count: 1, amount: 1800 },
    refunds: { count: 0, amount: 0 },
  },
  items: [
    item('fr-ca12', 'Classic Acetate CA-12', 'frame', 3, 800),
    item('fr-tl05', 'Titan Lite TL-05', 'frame', 2, 1200),
    item('fr-kf3', 'Kids Flex KF-3', 'frame', 1, 600),
    item('ln-prog', 'Progressive, multicoat', 'lens', 1, 2200),
    item('ln-svar', 'Single vision, anti-radiation', 'lens', 2, 900),
    item('ln-svph', 'Single vision, photochromic', 'lens', 1, 800),
    item('cl-mon6', 'Monthly clear, box of 6', 'contact_lens', 2, 600),
    item('sv-exam', 'Comprehensive eye exam', 'service', 4, 200),
    item('so-mp360', 'Multipurpose solution 360 ml', 'solution', 3, 150),
    item('ac-case', 'Hard case', 'accessory', 3, 80),
    item('ac-cloth', 'Microfiber lens cloth', 'accessory', 2, 55),
  ],
  discountsByType: [
    { type: 'senior', count: 1, amount: 300 },
    { type: 'pwd', count: 0, amount: 0 },
    { type: 'promo', count: 1, amount: 200 },
    { type: 'other', count: 0, amount: 0 },
  ],
  collections: {
    total: 9800,
    count: 8,
    byMethod: [
      { method: 'cash', count: 5, amount: 5800 },
      { method: 'gcash', count: 2, amount: 3000 },
      { method: 'card', count: 1, amount: 1000 },
      { method: 'salary_deduction', count: 0, amount: 0 },
    ],
  },
  receivables: {
    opening: 18600,
    newCredit: 4200,
    collectedOnEarlier: 1500,
    closing: 21300,
    aging: { current: 15900, days31to60: 3400, days61to90: 1200, over90: 800 },
  },
};

export const reportHandlers = [
  http.get('*/api/reports/revenue', async ({ request }) => {
    await wait();
    const user = authedUser(request);
    if (!user) return unauthorized();
    if (user.role === 'patient') return error(403, 'forbidden', 'Clinic staff only.');
    const q = new URL(request.url).searchParams;
    const branch = branches.find((b) => b.id === q.get('branchId'));
    if (!branch) return error(404, 'not_found', 'Branch not found.');
    const date = q.get('date') ?? manilaToday();
    if (date > manilaToday())
      return error(422, 'validation_failed', 'Please check the highlighted fields.', {
        date: 'Choose today or an earlier day.',
      });
    const report: RevenueReport = {
      reportNo: `EOD-${branch.code}-${date.replaceAll('-', '')}`,
      branch: { id: branch.id, code: branch.code, name: branch.name },
      date,
      generatedAt: new Date().toISOString(),
      generatedBy: user.fullName,
      ...DEMO_DAY,
    };
    return HttpResponse.json(report);
  }),
];
