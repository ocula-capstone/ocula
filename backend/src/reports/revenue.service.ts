import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import { clinicDayRange } from '../common/clinic-time.js';
import { decimalToNumber } from '../common/decimal.js';
import { PrismaService } from '../prisma/prisma.service.js';

const METHODS = ['cash', 'gcash', 'card', 'salary_deduction'] as const;
type Method = (typeof METHODS)[number];
const DISCOUNT_TYPES = ['senior', 'pwd', 'promo', 'other'] as const;
type DiscountType = (typeof DISCOUNT_TYPES)[number];
const DAY_MS = 24 * 60 * 60 * 1000;

export interface RevenueReport {
  /** e.g. "EOD-PASAY-20261209". */
  reportNo: string;
  branch: { id: string; code: string; name: string };
  date: string;
  generatedAt: Date;
  /** Who asked for it (null = nightly job). */
  generatedBy: string | null;
  /** Orders confirmed that day (PHP). Cancellations and refunds are counted on the day they happen. */
  sales: {
    gross: number;
    discounts: number;
    net: number;
    orders: number;
    cancelled: { count: number; amount: number };
    refunds: { count: number; amount: number };
  };
  /** One row per product (or typed line) and price sold that day (prices before discounts). */
  items: {
    /** null for typed lines (e.g. a repair); name is then the typed description. */
    productId: string | null;
    name: string;
    /** null for typed lines. */
    category: string | null;
    quantity: number;
    unitPrice: number;
    amount: number;
  }[];
  discountsByType: { type: DiscountType; count: number; amount: number }[];
  /** Payments received that day, on any order. */
  collections: {
    total: number;
    count: number;
    byMethod: { method: Method; count: number; amount: number }[];
  };
  /** What patients still owe. */
  receivables: {
    /** Owed at the start of the day. */
    opening: number;
    /** Still owed at the end of the day on orders confirmed that day. */
    newCredit: number;
    /** Paid that day on orders from earlier days. */
    collectedOnEarlier: number;
    /** Owed at the end of the day. */
    closing: number;
    /** The closing balance by how long it has been owed (days since the order was confirmed). */
    aging: {
      current: number;
      days31to60: number;
      days61to90: number;
      over90: number;
    };
  };
}

interface OrderRow {
  id: string;
  subtotal: unknown;
  discount: unknown;
  discountType: DiscountType | null;
  total: unknown;
  confirmedAt: Date;
  cancelledAt: Date | null;
  items: {
    quantity: number;
    unitPrice: unknown;
    description: string | null;
    product: { id: string; name: string; category: string } | null;
  }[];
  payments: { amount: unknown; method: Method; paidAt: Date }[];
  refunds: { amount: unknown; refundedAt: Date }[];
}

const cents = (v: unknown) => Math.round((decimalToNumber(v) ?? 0) * 100);
const pesos = (c: number) => c / 100;
const within = (d: Date | null, start: Date, end: Date) =>
  d !== null && d >= start && d < end;

/** What the order still owed at a moment (0 if cancelled by then, or not yet confirmed). */
function owedAt(o: OrderRow, at: Date): number {
  if (o.confirmedAt >= at) return 0;
  if (o.cancelledAt && o.cancelledAt < at) return 0;
  const paid = o.payments
    .filter((p) => p.paidAt < at)
    .reduce((s, p) => s + cents(p.amount), 0);
  const back = o.refunds
    .filter((r) => r.refundedAt < at)
    .reduce((s, r) => s + cents(r.amount), 0);
  return Math.max(cents(o.total) - paid + back, 0);
}

/**
 * The day's revenue report for one branch, worked out live from orders, payments and refunds.
 * Admin, staff and doctors all see it (clinic decision, Dec 10).
 */
@Injectable()
export class RevenueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: BranchAccessService,
  ) {}

  async build(
    branchId: string,
    day: string,
    user: AuthUser | null,
  ): Promise<RevenueReport> {
    if (user) await this.access.assertAccess(user, branchId);
    const branch = (await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, code: true, name: true },
    })) as { id: string; code: string; name: string } | null;
    if (!branch)
      throw new NotFoundException({
        error: { code: 'not_found', message: 'Branch not found.' },
      });
    const { start, end } = clinicDayRange(day);

    const [orders, me] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          branchId,
          confirmedAt: { lt: end },
          status: { in: ['confirmed', 'completed', 'cancelled'] },
        },
        select: {
          id: true,
          subtotal: true,
          discount: true,
          discountType: true,
          total: true,
          confirmedAt: true,
          cancelledAt: true,
          items: {
            select: {
              quantity: true,
              unitPrice: true,
              description: true,
              product: { select: { id: true, name: true, category: true } },
            },
          },
          payments: { select: { amount: true, method: true, paidAt: true } },
          refunds: { select: { amount: true, refundedAt: true } },
        },
      }) as Promise<OrderRow[]>,
      user
        ? (this.prisma.user.findUnique({
            where: { id: user.id },
            select: { fullName: true },
          }) as Promise<{ fullName: string } | null>)
        : Promise.resolve(null),
    ]);

    const today = orders.filter((o) => within(o.confirmedAt, start, end));
    const earlier = orders.filter((o) => o.confirmedAt < start);

    // Sales
    const sum = (rows: OrderRow[], f: (o: OrderRow) => unknown) =>
      rows.reduce((s, o) => s + cents(f(o)), 0);
    const cancelledToday = orders.filter((o) =>
      within(o.cancelledAt, start, end),
    );
    const refundsToday = orders.flatMap((o) =>
      o.refunds.filter((r) => within(r.refundedAt, start, end)),
    );

    // Items: one row per product (or typed description) and price
    const items = new Map<string, RevenueReport['items'][number]>();
    for (const o of today)
      for (const i of o.items) {
        const unit = cents(i.unitPrice);
        const name = i.product?.name ?? i.description ?? '';
        const key = i.product
          ? `${i.product.id}|${unit}`
          : `typed|${name}|${unit}`;
        const row = items.get(key) ?? {
          productId: i.product?.id ?? null,
          name,
          category: i.product?.category ?? null,
          quantity: 0,
          unitPrice: pesos(unit),
          amount: 0,
        };
        row.quantity += i.quantity;
        row.amount = pesos(Math.round(row.amount * 100) + unit * i.quantity);
        items.set(key, row);
      }

    // Discounts by type
    const discountsByType = DISCOUNT_TYPES.map((type) => {
      const rows = today.filter(
        (o) => cents(o.discount) > 0 && (o.discountType ?? 'other') === type,
      );
      return {
        type,
        count: rows.length,
        amount: pesos(sum(rows, (o) => o.discount)),
      };
    });

    // Collections
    const paidToday = orders.flatMap((o) =>
      o.payments
        .filter((p) => within(p.paidAt, start, end))
        .map((p) => ({ ...p, earlier: o.confirmedAt < start })),
    );
    const byMethod = METHODS.map((method) => {
      const rows = paidToday.filter((p) => p.method === method);
      return {
        method,
        count: rows.length,
        amount: pesos(rows.reduce((s, p) => s + cents(p.amount), 0)),
      };
    });

    // Receivables
    const aging = { current: 0, days31to60: 0, days61to90: 0, over90: 0 };
    let closing = 0;
    for (const o of orders) {
      const owed = owedAt(o, end);
      if (owed === 0) continue;
      closing += owed;
      const days = Math.floor(
        (end.getTime() - o.confirmedAt.getTime()) / DAY_MS,
      );
      if (days <= 30) aging.current += owed;
      else if (days <= 60) aging.days31to60 += owed;
      else if (days <= 90) aging.days61to90 += owed;
      else aging.over90 += owed;
    }

    return {
      reportNo: `EOD-${branch.code}-${day.replace(/-/g, '')}`,
      branch,
      date: day,
      generatedAt: new Date(),
      generatedBy: me?.fullName ?? null,
      sales: {
        gross: pesos(sum(today, (o) => o.subtotal)),
        discounts: pesos(sum(today, (o) => o.discount)),
        net: pesos(sum(today, (o) => o.total)),
        orders: today.length,
        cancelled: {
          count: cancelledToday.length,
          amount: pesos(sum(cancelledToday, (o) => o.total)),
        },
        refunds: {
          count: refundsToday.length,
          amount: pesos(refundsToday.reduce((s, r) => s + cents(r.amount), 0)),
        },
      },
      items: [...items.values()].sort(
        (a, b) =>
          // Typed lines go last.
          (a.category ?? '\uffff').localeCompare(b.category ?? '\uffff') ||
          a.name.localeCompare(b.name) ||
          a.unitPrice - b.unitPrice,
      ),
      discountsByType,
      collections: {
        total: pesos(paidToday.reduce((s, p) => s + cents(p.amount), 0)),
        count: paidToday.length,
        byMethod,
      },
      receivables: {
        opening: pesos(earlier.reduce((s, o) => s + owedAt(o, start), 0)),
        newCredit: pesos(today.reduce((s, o) => s + owedAt(o, end), 0)),
        collectedOnEarlier: pesos(
          paidToday
            .filter((p) => p.earlier)
            .reduce((s, p) => s + cents(p.amount), 0),
        ),
        closing: pesos(closing),
        aging: {
          current: pesos(aging.current),
          days31to60: pesos(aging.days31to60),
          days61to90: pesos(aging.days61to90),
          over90: pesos(aging.over90),
        },
      },
    };
  }
}
