import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import {
  clinicDateOf,
  clinicDayRange,
  isValidDate,
} from '../common/clinic-time.js';
import { decimalToNumber } from '../common/decimal.js';
import { Page, pageArgs } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  applyMovement,
  type MovementInput,
} from '../inventory/inventory.service.js';
import { patientCode } from '../patients/patients.service.js';
import { fieldError } from '../prescriptions/prescriptions.service.js';
import {
  type LowStockHit,
  NotificationsService,
} from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isStocked } from '../products/products.service.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  CancelOrderDto,
  ConfirmOrderDto,
  CreateJobOrderDto,
  CreateOrderDto,
  CreatePaymentDto,
  CreateRefundDto,
  DiscountTypeName,
  JobOrderStatusDto,
  JobStatusName,
  ListJobOrdersQueryDto,
  ListOrdersQueryDto,
  OrderItemDto,
  OrderStatusName,
  PaymentMethodName,
  UpdateJobOrderDto,
  UpdateOrderDto,
} from './orders.dto.js';

export const orderCode = (n: number) => `OR-${String(n).padStart(6, '0')}`;
export const jobCode = (n: number) => `JO-${String(n).padStart(6, '0')}`;

/** Money is added up in centavos so 0.1 + 0.2 never shows up as 0.30000000000000004. */
const cents = (value: unknown) =>
  Math.round((decimalToNumber(value) ?? 0) * 100);
const pesos = (c: number) => c / 100;

/** "OR-000123", "123" or "000123" → 123. */
const numberFrom = (raw: string, prefix: string) => {
  const m = new RegExp(`^(?:${prefix}-?)?0*(\\d{1,9})$`, 'i').exec(raw.trim());
  return m ? Number(m[1]) : null;
};

type BranchRef = { id: string; code: string; name: string };
type PersonRef = { id: string; fullName: string };

const jobSelect = {
  id: true,
  jobNo: true,
  status: true,
  lab: true,
  promisedAt: true,
  releasedAt: true,
  notes: true,
  lastContactedAt: true,
  lastContactedBy: { select: { id: true, fullName: true } },
  createdAt: true,
  updatedAt: true,
} as const;

export const orderSelect = {
  id: true,
  orderNo: true,
  status: true,
  subtotal: true,
  discount: true,
  discountType: true,
  discountReference: true,
  total: true,
  notes: true,
  prescriptionId: true,
  confirmedAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
  patient: {
    select: {
      id: true,
      patientNo: true,
      fullName: true,
      phone: true,
      userId: true,
    },
  },
  branch: { select: { id: true, code: true, name: true } },
  createdBy: { select: { id: true, fullName: true } },
  items: {
    select: {
      id: true,
      quantity: true,
      unitPrice: true,
      lineTotal: true,
      lensOptions: true,
      description: true,
      product: { select: { id: true, sku: true, name: true, category: true } },
    },
  },
  payments: {
    select: {
      id: true,
      amount: true,
      method: true,
      reference: true,
      paidAt: true,
      receivedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { paidAt: 'asc' },
  },
  refunds: {
    select: {
      id: true,
      amount: true,
      method: true,
      reference: true,
      reason: true,
      refundedAt: true,
      refundedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { refundedAt: 'asc' },
  },
  jobOrder: { select: jobSelect },
} as const;

interface JobRow {
  id: string;
  jobNo: number;
  status: JobStatusName;
  lab: string | null;
  promisedAt: Date | null;
  releasedAt: Date | null;
  notes: string | null;
  lastContactedAt: Date | null;
  lastContactedBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderRow {
  id: string;
  orderNo: number;
  status: OrderStatusName;
  subtotal: unknown;
  discount: unknown;
  discountType: DiscountTypeName | null;
  discountReference: string | null;
  total: unknown;
  notes: string | null;
  prescriptionId: string | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  patient: {
    id: string;
    patientNo: number;
    fullName: string;
    phone: string | null;
    userId: string | null;
  };
  branch: BranchRef;
  createdBy: PersonRef | null;
  items: {
    id: string;
    quantity: number;
    unitPrice: unknown;
    lineTotal: unknown;
    lensOptions: string[];
    description: string | null;
    /** null for a typed line. */
    product: { id: string; sku: string; name: string; category: string } | null;
  }[];
  payments: {
    id: string;
    amount: unknown;
    method: PaymentMethodName;
    reference: string | null;
    paidAt: Date;
    receivedBy: PersonRef | null;
  }[];
  refunds: {
    id: string;
    amount: unknown;
    method: PaymentMethodName;
    reference: string | null;
    reason: string;
    refundedAt: Date;
    refundedBy: PersonRef | null;
  }[];
  jobOrder: JobRow | null;
}

export interface JobOrderSummary {
  id: string;
  code: string;
  status: JobStatusName;
  lab: string | null;
  promisedDate: string | null;
  releasedAt: Date | null;
  notes: string | null;
  /** When staff last called the patient (e.g. glasses ready). */
  lastContactedAt: Date | null;
  contactedBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
}

/** `hasAccount`: has a portal login, so the app already notifies them. */
export type PatientRef = {
  id: string;
  code: string;
  fullName: string;
  /** For the To call list. */
  phone: string | null;
  hasAccount: boolean;
};

export interface OrderView {
  id: string;
  code: string;
  status: OrderStatusName;
  patient: PatientRef;
  branch: BranchRef;
  prescriptionId: string | null;
  items: {
    id: string;
    /** null for a typed line (e.g. a repair). */
    product: { id: string; sku: string; name: string; category: string } | null;
    /** Typed lines: what was sold. null for product lines. */
    description: string | null;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    /** Lens items: the lens type and options the patient chose. */
    lensOptions: string[];
  }[];
  subtotal: number;
  discount: number;
  discountType: DiscountTypeName | null;
  discountReference: string | null;
  total: number;
  /** Paid minus refunded. */
  amountPaid: number;
  refunded: number;
  balance: number;
  payments: {
    id: string;
    amount: number;
    method: PaymentMethodName;
    reference: string | null;
    paidAt: Date;
    receivedBy: PersonRef | null;
  }[];
  refunds: {
    id: string;
    amount: number;
    method: PaymentMethodName;
    reference: string | null;
    reason: string;
    refundedAt: Date;
    refundedBy: PersonRef | null;
  }[];
  jobOrder: JobOrderSummary | null;
  notes: string | null;
  createdBy: PersonRef | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface JobOrderView extends JobOrderSummary {
  branch: BranchRef;
  order: {
    id: string;
    code: string;
    status: OrderStatusName;
    total: number;
    balance: number;
  };
  patient: PatientRef;
  prescriptionId: string | null;
}

const jobView = (j: JobRow): JobOrderSummary => ({
  id: j.id,
  code: jobCode(j.jobNo),
  status: j.status,
  lab: j.lab,
  promisedDate: j.promisedAt ? clinicDateOf(j.promisedAt) : null,
  releasedAt: j.releasedAt,
  notes: j.notes,
  lastContactedAt: j.lastContactedAt,
  contactedBy: j.lastContactedBy,
  createdAt: j.createdAt,
  updatedAt: j.updatedAt,
});

const refundedCents = (row: Pick<OrderRow, 'refunds'>) =>
  row.refunds.reduce((sum, r) => sum + cents(r.amount), 0);
/** Money kept: payments minus refunds. */
const paidCents = (row: Pick<OrderRow, 'payments' | 'refunds'>) =>
  row.payments.reduce((sum, p) => sum + cents(p.amount), 0) -
  refundedCents(row);

export const toOrderView = (row: OrderRow): OrderView => {
  const paid = paidCents(row);
  const total = cents(row.total);
  return {
    id: row.id,
    code: orderCode(row.orderNo),
    status: row.status,
    patient: {
      id: row.patient.id,
      code: patientCode(row.patient.patientNo),
      fullName: row.patient.fullName,
      phone: row.patient.phone,
      hasAccount: row.patient.userId !== null,
    },
    branch: row.branch,
    prescriptionId: row.prescriptionId,
    items: row.items.map((i) => ({
      id: i.id,
      product: i.product,
      description: i.product ? null : (i.description ?? null),
      quantity: i.quantity,
      unitPrice: pesos(cents(i.unitPrice)),
      lineTotal: pesos(cents(i.lineTotal)),
      lensOptions: i.lensOptions ?? [],
    })),
    subtotal: pesos(cents(row.subtotal)),
    discount: pesos(cents(row.discount)),
    discountType: row.discountType,
    discountReference: row.discountReference,
    total: pesos(total),
    amountPaid: pesos(paid),
    refunded: pesos(refundedCents(row)),
    balance: row.status === 'cancelled' ? 0 : pesos(Math.max(total - paid, 0)),
    payments: row.payments.map((p) => ({
      id: p.id,
      amount: pesos(cents(p.amount)),
      method: p.method,
      reference: p.reference,
      paidAt: p.paidAt,
      receivedBy: p.receivedBy,
    })),
    refunds: row.refunds.map((r) => ({
      id: r.id,
      amount: pesos(cents(r.amount)),
      method: r.method,
      reference: r.reference,
      reason: r.reason,
      refundedAt: r.refundedAt,
      refundedBy: r.refundedBy,
    })),
    jobOrder: row.jobOrder ? jobView(row.jobOrder) : null,
    notes: row.notes,
    createdBy: row.createdBy,
    confirmedAt: row.confirmedAt,
    cancelledAt: row.cancelledAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};

/** What a patient sees: no staff notes, no staff names, no drafts. */
export type MyOrderView = Omit<
  OrderView,
  'notes' | 'createdBy' | 'payments' | 'refunds' | 'jobOrder'
> & {
  payments: Omit<OrderView['payments'][number], 'receivedBy'>[];
  refunds: Omit<OrderView['refunds'][number], 'refundedBy'>[];
  jobOrder: Omit<
    JobOrderSummary,
    'notes' | 'lastContactedAt' | 'contactedBy'
  > | null;
};

const notFound = (what = 'Order') =>
  new NotFoundException({
    error: { code: 'not_found', message: `${what} not found.` },
  });

const conflict = (code: string, message: string) =>
  new ConflictException({ error: { code, message } });

/** A discount always has a type (other if none was sent); no discount, no type. */
const discountKind = (
  discount: number,
  type: DiscountTypeName | null | undefined,
  reference: string | null | undefined,
) =>
  discount > 0
    ? { discountType: type ?? 'other', discountReference: reference ?? null }
    : { discountType: null, discountReference: null };

const referenceFor: Record<PaymentMethodName, string | null> = {
  cash: null,
  gcash: 'Enter the GCash reference number.',
  card: 'Enter the card reference number.',
  salary_deduction: 'Enter the company or employee number.',
};

const promisedAt = (date: string | null | undefined) => {
  if (date === undefined) return undefined;
  if (date === null) return null;
  if (!isValidDate(date))
    throw fieldError({ promisedDate: 'Enter a real date.' });
  return clinicDayRange(date).start;
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly branches: BranchAccessService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  // ── Orders ────────────────────────────────────────────────

  async list(
    query: ListOrdersQueryDto,
    user: AuthUser,
  ): Promise<Page<OrderView>> {
    for (const [field, value] of [
      ['from', query.from],
      ['to', query.to],
    ] as const) {
      if (value && !isValidDate(value))
        throw fieldError({ [field]: 'Enter a real date.' });
    }
    const branchId = await this.branches.branchFilter(user, query.branchId);
    let orderNo: number | undefined;
    if (query.search) {
      const n = numberFrom(query.search, 'OR');
      if (n === null)
        return {
          items: [],
          total: 0,
          page: query.page,
          pageSize: query.pageSize,
        };
      orderNo = n;
    }
    const where: Prisma.OrderWhereInput = {
      ...(branchId === undefined ? {} : { branchId }),
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(orderNo === undefined ? {} : { orderNo }),
      ...(query.withBalance || query.paid === false
        ? { status: 'confirmed' as const }
        : query.paid
          ? { status: { in: ['confirmed' as const, 'completed' as const] } }
          : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              gte: query.from ? clinicDayRange(query.from).start : new Date(0),
              lt: query.to ? clinicDayRange(query.to).end : new Date(8.64e15),
            },
          }
        : {}),
    };

    if (query.withBalance || query.paid !== undefined) {
      // The balance is total minus payments, so these filters run here.
      const rows = (await this.prisma.order.findMany({
        where,
        select: orderSelect,
        orderBy: { createdAt: 'desc' },
      })) as OrderRow[];
      const wantPaid = query.paid === true && !query.withBalance;
      const owing = rows
        .map(toOrderView)
        .filter((o) => (wantPaid ? o.balance === 0 : o.balance > 0));
      const { skip, take } = pageArgs(query);
      return {
        items: owing.slice(skip, skip + take),
        total: owing.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    }

    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        select: orderSelect,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query),
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      items: (rows as OrderRow[]).map(toOrderView),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(id: string, user: AuthUser): Promise<OrderView> {
    return toOrderView(await this.findVisible(id, user));
  }

  async create(dto: CreateOrderDto, user: AuthUser): Promise<OrderView> {
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true },
    });
    if (!patient) throw notFound('Patient');
    await this.assertBranch(user, dto.branchId);
    if (dto.prescriptionId)
      await this.assertPrescription(dto.prescriptionId, dto.patientId);
    const lines = await this.priceItems(dto.items);
    const totals = this.totals(lines, dto.discount ?? 0);

    const created = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const order = await tx.order.create({
          data: {
            patientId: dto.patientId,
            branchId: dto.branchId,
            prescriptionId: dto.prescriptionId ?? null,
            notes: dto.notes ?? null,
            createdById: user.id,
            ...totals,
            ...discountKind(
              totals.discount,
              dto.discountType,
              dto.discountReference,
            ),
          },
          select: { id: true, orderNo: true },
        });
        await tx.orderItem.createMany({
          data: lines.map((l) => ({ ...l, orderId: order.id })),
        });
        return order;
      },
    );
    await this.audit.log({
      userId: user.id,
      action: 'order.create',
      entity: 'order',
      entityId: created.id,
      data: { code: orderCode(created.orderNo), total: totals.total },
    });
    return this.get(created.id, user);
  }

  async update(
    id: string,
    dto: UpdateOrderDto,
    user: AuthUser,
  ): Promise<OrderView> {
    const current = await this.findVisible(id, user);
    await this.branches.assertAccess(user, current.branch.id);
    if (current.status !== 'draft') throw this.notDraft();
    if (dto.prescriptionId)
      await this.assertPrescription(dto.prescriptionId, current.patient.id);

    const lines = dto.items
      ? await this.priceItems(dto.items)
      : current.items.map((i) => ({
          productId: i.product?.id ?? null,
          description: i.product ? null : (i.description ?? null),
          quantity: i.quantity,
          unitPrice: pesos(cents(i.unitPrice)),
          lineTotal: pesos(cents(i.lineTotal)),
          lensOptions: i.lensOptions ?? [],
        }));
    const totals = this.totals(
      lines,
      dto.discount ?? pesos(cents(current.discount)),
    );

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: 'draft' },
        data: {
          prescriptionId: dto.prescriptionId,
          notes: dto.notes,
          ...totals,
          ...discountKind(
            totals.discount,
            dto.discountType === undefined
              ? current.discountType
              : dto.discountType,
            dto.discountReference === undefined
              ? current.discountReference
              : dto.discountReference,
          ),
        },
      });
      if (count === 0) throw this.notDraft();
      if (dto.items) {
        await tx.orderItem.deleteMany({ where: { orderId: id } });
        await tx.orderItem.createMany({
          data: lines.map((l) => ({ ...l, orderId: id })),
        });
      }
    });
    await this.audit.log({
      userId: user.id,
      action: 'order.update',
      entity: 'order',
      entityId: id,
      data: {
        fields: Object.keys(dto).filter(
          (k) => (dto as Record<string, unknown>)[k] !== undefined,
        ),
        total: totals.total,
      },
    });
    return this.get(id, user);
  }

  /** Locks the order, takes the stock out, and can open the job order in the same step. */
  async confirm(
    id: string,
    dto: ConfirmOrderDto,
    user: AuthUser,
  ): Promise<OrderView> {
    const order = await this.findVisible(id, user);
    await this.branches.assertAccess(user, order.branch.id);
    if (order.status !== 'draft') throw this.notDraft();
    const promised = promisedAt(dto.promisedDate);
    const { lowStockThreshold } = await this.settings.get();
    const lowHits: LowStockHit[] = [];

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: 'draft' },
        data: { status: 'confirmed', confirmedAt: new Date() },
      });
      if (count === 0) throw this.notDraft();
      for (const item of order.items) {
        if (!item.product || !isStocked(item.product.category)) continue;
        const hit = await applyMovement(tx, {
          ...this.movement(
            order,
            item.product.id,
            -item.quantity,
            'sale',
            user,
          ),
          defaultReorderLevel: lowStockThreshold,
        });
        if (hit) lowHits.push(hit);
      }
      if (dto.createJobOrder) {
        await tx.jobOrder.create({
          data: {
            orderId: id,
            branchId: order.branch.id,
            prescriptionId: order.prescriptionId,
            lab: dto.lab ?? null,
            promisedAt: promised ?? null,
            notes: dto.notes ?? null,
          },
        });
      }
    });
    await this.audit.log({
      userId: user.id,
      action: 'order.confirm',
      entity: 'order',
      entityId: id,
      data: {
        code: orderCode(order.orderNo),
        jobOrder: Boolean(dto.createJobOrder),
      },
    });
    await this.notifications.lowStock(lowHits);
    // A ₱0 order with no job order is already done.
    await this.completeIfDone(id);
    return this.get(id, user);
  }

  /** Drafts just close. Confirmed orders put their stock back; not allowed once money was taken. */
  async cancel(
    id: string,
    dto: CancelOrderDto,
    user: AuthUser,
  ): Promise<OrderView> {
    const order = await this.findVisible(id, user);
    await this.branches.assertAccess(user, order.branch.id);
    if (order.status === 'cancelled' || order.status === 'completed') {
      throw conflict(
        'invalid_status',
        `A ${order.status} order can't be cancelled.`,
      );
    }
    const kept = paidCents(order);
    if (kept > 0 && !dto.refundMethod) {
      throw conflict(
        'has_payments',
        `₱${pesos(kept).toFixed(2)} was paid. Refund it first, or send refundMethod to refund and cancel in one step.`,
      );
    }
    if (kept > 0 && dto.refundMethod) {
      const needs = referenceFor[dto.refundMethod];
      if (needs && !dto.refundReference)
        throw fieldError({ refundReference: needs });
    }
    if (order.jobOrder?.status === 'released') {
      throw conflict('job_released', 'The glasses were already released.');
    }
    const wasConfirmed = order.status === 'confirmed';
    const note = `Cancelled: ${dto.reason}`;
    const { lowStockThreshold } = await this.settings.get();

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: order.status },
        data: {
          status: 'cancelled',
          cancelledAt: new Date(),
          notes: order.notes ? `${order.notes}\n${note}` : note,
        },
      });
      if (count === 0)
        throw conflict(
          'invalid_status',
          'The order changed. Reload and try again.',
        );
      if (kept > 0 && dto.refundMethod) {
        await tx.refund.create({
          data: {
            orderId: id,
            amount: pesos(kept),
            method: dto.refundMethod,
            reference: dto.refundReference ?? null,
            reason: dto.reason,
            refundedById: user.id,
          },
        });
      }
      if (wasConfirmed) {
        for (const item of order.items) {
          if (!item.product || !isStocked(item.product.category)) continue;
          await applyMovement(tx, {
            ...this.movement(
              order,
              item.product.id,
              item.quantity,
              'return',
              user,
              note,
            ),
            defaultReorderLevel: lowStockThreshold,
          });
        }
      }
      if (order.jobOrder) {
        await tx.jobOrder.update({
          where: { id: order.jobOrder.id },
          data: { status: 'cancelled' },
        });
      }
    });
    await this.audit.log({
      userId: user.id,
      action: 'order.cancel',
      entity: 'order',
      entityId: id,
      data: {
        code: orderCode(order.orderNo),
        reason: dto.reason,
        stockReturned: wasConfirmed,
        refunded: pesos(kept),
      },
    });
    return this.get(id, user);
  }

  // ── Payments ──────────────────────────────────────────────

  async addPayment(
    id: string,
    dto: CreatePaymentDto,
    user: AuthUser,
  ): Promise<OrderView> {
    const needs = referenceFor[dto.method];
    if (needs && !dto.reference) throw fieldError({ reference: needs });
    const order = await this.findVisible(id, user);
    await this.branches.assertAccess(user, order.branch.id);
    if (order.status === 'draft') {
      throw conflict(
        'order_not_confirmed',
        'Confirm the order before taking payments.',
      );
    }
    if (order.status === 'cancelled') {
      throw conflict('invalid_status', 'This order was cancelled.');
    }
    const balance = cents(order.total) - paidCents(order);
    const amount = Math.round(dto.amount * 100);
    if (amount > balance) {
      throw conflict(
        'overpayment',
        `The balance is only ₱${pesos(Math.max(balance, 0)).toFixed(2)}.`,
      );
    }
    const payment = await this.prisma.payment.create({
      data: {
        orderId: id,
        amount: pesos(amount),
        method: dto.method,
        reference:
          dto.method === 'cash' ? (dto.reference ?? null) : dto.reference,
        receivedById: user.id,
      },
      select: { id: true },
    });
    await this.audit.log({
      userId: user.id,
      action: 'payment.create',
      entity: 'order',
      entityId: id,
      data: {
        paymentId: payment.id,
        amount: pesos(amount),
        method: dto.method,
        balanceAfter: pesos(balance - amount),
      },
    });
    await this.completeIfDone(id);
    return this.get(id, user);
  }

  /** Gives money back on a confirmed order (e.g. a deposit). Never more than was kept. */
  async refund(
    id: string,
    dto: CreateRefundDto,
    user: AuthUser,
  ): Promise<OrderView> {
    const needs = referenceFor[dto.method];
    if (needs && !dto.reference) throw fieldError({ reference: needs });
    const order = await this.findVisible(id, user);
    await this.branches.assertAccess(user, order.branch.id);
    if (order.status !== 'confirmed') {
      throw conflict(
        'invalid_status',
        order.status === 'draft'
          ? 'A draft has no payments to refund.'
          : `A ${order.status} order can't be refunded.`,
      );
    }
    const kept = paidCents(order);
    const amount = Math.round(dto.amount * 100);
    if (amount > kept) {
      throw conflict(
        'refund_too_large',
        `Only ₱${pesos(kept).toFixed(2)} was paid.`,
      );
    }
    const refund = await this.prisma.refund.create({
      data: {
        orderId: id,
        amount: pesos(amount),
        method: dto.method,
        reference: dto.reference ?? null,
        reason: dto.reason,
        refundedById: user.id,
      },
      select: { id: true },
    });
    await this.audit.log({
      userId: user.id,
      action: 'refund.create',
      entity: 'order',
      entityId: id,
      data: {
        refundId: refund.id,
        amount: pesos(amount),
        method: dto.method,
        reason: dto.reason,
      },
    });
    return this.get(id, user);
  }

  // ── Job orders ────────────────────────────────────────────

  async listJobs(
    query: ListJobOrdersQueryDto,
    user: AuthUser,
  ): Promise<Page<JobOrderView>> {
    if (query.releasedFrom && !isValidDate(query.releasedFrom))
      throw fieldError({ releasedFrom: 'Enter a real date.' });
    const branchId = await this.branches.branchFilter(user, query.branchId);
    let jobNo: number | undefined;
    if (query.search) {
      const n = numberFrom(query.search, 'JO');
      if (n === null)
        return {
          items: [],
          total: 0,
          page: query.page,
          pageSize: query.pageSize,
        };
      jobNo = n;
    }
    const where: Prisma.JobOrderWhereInput = {
      ...(branchId === undefined ? {} : { branchId }),
      ...(query.status ? { status: query.status } : {}),
      ...(jobNo === undefined ? {} : { jobNo }),
      ...(query.releasedFrom
        ? { releasedAt: { gte: clinicDayRange(query.releasedFrom).start } }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.jobOrder.findMany({
        where,
        select: { orderId: true },
        orderBy:
          query.sort === 'releasedAt'
            ? [
                { releasedAt: { sort: 'desc', nulls: 'last' } },
                { createdAt: 'desc' },
              ]
            : { createdAt: 'desc' },
        ...pageArgs(query),
      }),
      this.prisma.jobOrder.count({ where }),
    ]);
    const orders = await this.ordersById(
      (rows as { orderId: string }[]).map((r) => r.orderId),
    );
    return {
      items: (rows as { orderId: string }[])
        .map((r) => orders.get(r.orderId))
        .filter((o): o is OrderRow => Boolean(o?.jobOrder))
        .map(toJobView),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getJob(id: string, user: AuthUser): Promise<JobOrderView> {
    return toJobView(await this.findJobOrder(id, user));
  }

  /** For a confirmed order that didn't get one at confirm time. */
  async createJob(
    orderId: string,
    dto: CreateJobOrderDto,
    user: AuthUser,
  ): Promise<JobOrderView> {
    const order = await this.findVisible(orderId, user);
    await this.branches.assertAccess(user, order.branch.id);
    if (order.jobOrder)
      throw conflict('job_order_exists', 'This order already has a job order.');
    if (order.status !== 'confirmed') {
      throw conflict(
        'invalid_status',
        'Only confirmed orders can get a job order.',
      );
    }
    const job = await this.prisma.jobOrder.create({
      data: {
        orderId,
        branchId: order.branch.id,
        prescriptionId: order.prescriptionId,
        lab: dto.lab ?? null,
        promisedAt: promisedAt(dto.promisedDate) ?? null,
        notes: dto.notes ?? null,
      },
      select: { id: true, jobNo: true },
    });
    await this.audit.log({
      userId: user.id,
      action: 'job_order.create',
      entity: 'job_order',
      entityId: job.id,
      data: { code: jobCode(job.jobNo), order: orderCode(order.orderNo) },
    });
    return this.getJob(job.id, user);
  }

  async updateJob(
    id: string,
    dto: UpdateJobOrderDto,
    user: AuthUser,
  ): Promise<JobOrderView> {
    const order = await this.findJobOrder(id, user);
    await this.branches.assertAccess(user, order.branch.id);
    this.assertJobOpen(order.jobOrder!);
    await this.prisma.jobOrder.update({
      where: { id },
      data: {
        lab: dto.lab,
        promisedAt: promisedAt(dto.promisedDate),
        notes: dto.notes,
      },
    });
    await this.audit.log({
      userId: user.id,
      action: 'job_order.update',
      entity: 'job_order',
      entityId: id,
      data: {
        fields: Object.keys(dto).filter(
          (k) => (dto as Record<string, unknown>)[k] !== undefined,
        ),
      },
    });
    return this.getJob(id, user);
  }

  /** pending → at_lab → ready (pending → ready is fine for in-house work). */
  async setJobStatus(
    id: string,
    dto: JobOrderStatusDto,
    user: AuthUser,
  ): Promise<JobOrderView> {
    const order = await this.findJobOrder(id, user);
    await this.branches.assertAccess(user, order.branch.id);
    const job = order.jobOrder!;
    const allowed: Record<string, JobStatusName[]> = {
      at_lab: ['pending'],
      ready: ['pending', 'at_lab'],
    };
    if (!allowed[dto.status].includes(job.status)) {
      throw conflict(
        'invalid_status',
        `A job order that is ${job.status.replace('_', ' ')} can't move to ${dto.status.replace('_', ' ')}.`,
      );
    }
    const { count } = await this.prisma.jobOrder.updateMany({
      where: { id, status: job.status },
      data: { status: dto.status },
    });
    if (count === 0)
      throw conflict(
        'invalid_status',
        'The job order changed. Reload and try again.',
      );
    await this.audit.log({
      userId: user.id,
      action: 'job_order.status',
      entity: 'job_order',
      entityId: id,
      data: { from: job.status, to: dto.status },
    });
    if (dto.status === 'ready') await this.notifyReady(order);
    return this.getJob(id, user);
  }

  /** Staff called the patient (e.g. glasses ready, for someone without a login). */
  async contactedJob(id: string, user: AuthUser): Promise<JobOrderView> {
    const order = await this.findJobOrder(id, user);
    const job = order.jobOrder!;
    if (job.status === 'released' || job.status === 'cancelled')
      throw conflict(
        'invalid_status',
        `This job order is already ${job.status}.`,
      );
    await this.prisma.jobOrder.update({
      where: { id },
      data: { lastContactedAt: new Date(), lastContactedById: user.id },
    });
    return this.getJob(id, user);
  }

  /** Hands the glasses over. Only when ready and fully paid. */
  async releaseJob(id: string, user: AuthUser): Promise<JobOrderView> {
    const order = await this.findJobOrder(id, user);
    await this.branches.assertAccess(user, order.branch.id);
    const job = order.jobOrder!;
    if (job.status !== 'ready') {
      throw conflict(
        'invalid_status',
        'Only a job order that is ready can be released.',
      );
    }
    const balance = cents(order.total) - paidCents(order);
    if (balance > 0) {
      throw conflict(
        'balance_due',
        `Collect the balance of ₱${pesos(balance).toFixed(2)} before releasing.`,
      );
    }
    const { count } = await this.prisma.jobOrder.updateMany({
      where: { id, status: 'ready' },
      data: { status: 'released', releasedAt: new Date() },
    });
    if (count === 0)
      throw conflict(
        'invalid_status',
        'The job order changed. Reload and try again.',
      );
    await this.audit.log({
      userId: user.id,
      action: 'job_order.release',
      entity: 'job_order',
      entityId: id,
      data: { code: jobCode(job.jobNo), order: orderCode(order.orderNo) },
    });
    await this.completeIfDone(order.id);
    return this.getJob(id, user);
  }

  // ── Patient portal ────────────────────────────────────────

  async mine(user: AuthUser): Promise<MyOrderView[]> {
    const patient = await this.prisma.patient.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!patient) return [];
    const rows = (await this.prisma.order.findMany({
      where: { patientId: patient.id, status: { not: 'draft' } },
      select: orderSelect,
      orderBy: { createdAt: 'desc' },
    })) as OrderRow[];
    return rows.map((row) => {
      const view = toOrderView(row);
      return {
        id: view.id,
        code: view.code,
        status: view.status,
        patient: view.patient,
        branch: view.branch,
        prescriptionId: view.prescriptionId,
        items: view.items,
        subtotal: view.subtotal,
        discount: view.discount,
        discountType: view.discountType,
        discountReference: view.discountReference,
        total: view.total,
        amountPaid: view.amountPaid,
        refunded: view.refunded,
        balance: view.balance,
        payments: view.payments.map((p) => ({
          id: p.id,
          amount: p.amount,
          method: p.method,
          reference: p.reference,
          paidAt: p.paidAt,
        })),
        refunds: view.refunds.map((r) => ({
          id: r.id,
          amount: r.amount,
          method: r.method,
          reference: r.reference,
          reason: r.reason,
          refundedAt: r.refundedAt,
        })),
        jobOrder: view.jobOrder
          ? {
              id: view.jobOrder.id,
              code: view.jobOrder.code,
              status: view.jobOrder.status,
              lab: view.jobOrder.lab,
              promisedDate: view.jobOrder.promisedDate,
              releasedAt: view.jobOrder.releasedAt,
              createdAt: view.jobOrder.createdAt,
              updatedAt: view.jobOrder.updatedAt,
            }
          : null,
        confirmedAt: view.confirmedAt,
        cancelledAt: view.cancelledAt,
        createdAt: view.createdAt,
        updatedAt: view.updatedAt,
      };
    });
  }

  // ── Helpers ───────────────────────────────────────────────

  /** The order, or 404 (also for another branch's order). */
  private async findVisible(id: string, user: AuthUser): Promise<OrderRow> {
    const row = (await this.prisma.order.findUnique({
      where: { id },
      select: { ...orderSelect, branchId: true },
    })) as (OrderRow & { branchId: string }) | null;
    if (!row || !(await this.branches.canAccess(user, row.branchId)))
      throw notFound();
    return row;
  }

  private async findJobOrder(id: string, user: AuthUser): Promise<OrderRow> {
    const job = (await this.prisma.jobOrder.findUnique({
      where: { id },
      select: { orderId: true, branchId: true },
    })) as { orderId: string; branchId: string } | null;
    if (!job || !(await this.branches.canAccess(user, job.branchId))) {
      throw notFound('Job order');
    }
    const order = (await this.ordersById([job.orderId])).get(job.orderId);
    if (!order?.jobOrder) throw notFound('Job order');
    return order;
  }

  private async ordersById(ids: string[]): Promise<Map<string, OrderRow>> {
    if (ids.length === 0) return new Map();
    const rows = (await this.prisma.order.findMany({
      where: { id: { in: ids } },
      select: orderSelect,
    })) as OrderRow[];
    return new Map(rows.map((r) => [r.id, r]));
  }

  private async assertBranch(user: AuthUser, branchId: string) {
    const branch = await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true },
    });
    if (!branch) throw notFound('Branch');
    await this.branches.assertAccess(user, branchId);
  }

  private async assertPrescription(prescriptionId: string, patientId: string) {
    const rx = (await this.prisma.prescription.findUnique({
      where: { id: prescriptionId },
      select: { patientId: true },
    })) as { patientId: string } | null;
    if (!rx || rx.patientId !== patientId) {
      throw fieldError({
        prescriptionId: "Choose one of this patient's prescriptions.",
      });
    }
  }

  /**
   * Product lines take the current list price (each product once; retired products can't be sold).
   * Typed lines (no productId) keep the description and price that was typed, and have no stock.
   */
  private async priceItems(items: OrderItemDto[]) {
    items.forEach((item, n) => {
      if (item.productId == null) {
        if (item.lensOptions?.length)
          throw fieldError({
            [`items.${n}.lensOptions`]:
              'Lens options are only for lenses from the product list.',
          });
      } else if (item.description != null || item.unitPrice != null) {
        throw fieldError({
          [`items.${n}.${item.unitPrice != null ? 'unitPrice' : 'description'}`]:
            'Products use the list price. Leave out description and unitPrice, or leave out productId for a typed line.',
        });
      }
    });
    const ids = items
      .map((i) => i.productId)
      .filter((id): id is string => id != null);
    if (new Set(ids).size !== ids.length) {
      throw fieldError({
        items: 'List each product once and set its quantity.',
      });
    }
    const products = (
      ids.length
        ? await this.prisma.product.findMany({
            where: { id: { in: ids } },
            select: {
              id: true,
              name: true,
              price: true,
              isActive: true,
              category: true,
            },
          })
        : []
    ) as {
      id: string;
      name: string;
      price: unknown;
      isActive: boolean;
      category: string;
    }[];
    const byId = new Map(products.map((p) => [p.id, p]));
    return items.map((item) => {
      if (item.productId == null) {
        const unit = Math.round(item.unitPrice! * 100);
        return {
          productId: null,
          description: item.description!,
          quantity: item.quantity,
          unitPrice: pesos(unit),
          lineTotal: pesos(unit * item.quantity),
          lensOptions: [] as string[],
        };
      }
      const product = byId.get(item.productId);
      if (!product) throw notFound('Product');
      if (!product.isActive) {
        throw conflict(
          'product_inactive',
          `${product.name} is retired and can't be sold.`,
        );
      }
      const lensOptions = [...new Set(item.lensOptions ?? [])];
      if (lensOptions.length && product.category !== 'lens')
        throw fieldError({
          items: `Lens options are only for lenses, not ${product.name}.`,
        });
      const unit = cents(product.price);
      return {
        productId: item.productId,
        description: null,
        quantity: item.quantity,
        unitPrice: pesos(unit),
        lineTotal: pesos(unit * item.quantity),
        lensOptions: lensOptions as string[],
      };
    });
  }

  private totals(lines: { lineTotal: number }[], discount: number) {
    const subtotal = lines.reduce(
      (sum, l) => sum + Math.round(l.lineTotal * 100),
      0,
    );
    const off = Math.round(discount * 100);
    if (off > subtotal)
      throw fieldError({ discount: 'The discount is more than the subtotal.' });
    return {
      subtotal: pesos(subtotal),
      discount: pesos(off),
      total: pesos(subtotal - off),
    };
  }

  private movement(
    order: OrderRow,
    productId: string,
    quantityChange: number,
    type: 'sale' | 'return',
    user: AuthUser,
    reason?: string,
  ): Omit<MovementInput, 'defaultReorderLevel'> {
    return {
      productId,
      branchId: order.branch.id,
      type,
      quantityChange,
      reason: reason ?? orderCode(order.orderNo),
      orderId: order.id,
      userId: user.id,
    };
  }

  private assertJobOpen(job: JobRow) {
    if (job.status === 'released' || job.status === 'cancelled') {
      throw conflict(
        'invalid_status',
        `A ${job.status} job order can't be changed.`,
      );
    }
  }

  /** Confirmed + fully paid + (no job order, or released) → completed. */
  private async completeIfDone(orderId: string) {
    const order = (await this.ordersById([orderId])).get(orderId);
    if (!order || order.status !== 'confirmed') return;
    if (cents(order.total) - paidCents(order) > 0) return;
    if (order.jobOrder && order.jobOrder.status !== 'released') return;
    await this.prisma.order.updateMany({
      where: { id: orderId, status: 'confirmed' },
      data: { status: 'completed' },
    });
  }

  /** "Your glasses are ready", to the patient's login if they have one. */
  private async notifyReady(order: OrderRow) {
    const patient = (await this.prisma.patient.findUnique({
      where: { id: order.patient.id },
      select: { userId: true },
    })) as { userId: string | null } | null;
    const balance = cents(order.total) - paidCents(order);
    await this.notifications.notify(patient?.userId, {
      type: 'job_order_ready',
      title: 'Your glasses are ready',
      body:
        `Your glasses (${jobCode(order.jobOrder!.jobNo)}) are ready for pickup at ${order.branch.name}.` +
        (balance > 0
          ? ` Please settle the balance of ₱${pesos(balance).toFixed(2)} on pickup.`
          : ''),
      data: { orderId: order.id, jobOrderId: order.jobOrder!.id },
    });
  }

  private notDraft() {
    return conflict('order_not_draft', 'Only draft orders can be changed.');
  }
}

const toJobView = (order: OrderRow): JobOrderView => {
  const view = toOrderView(order);
  return {
    ...view.jobOrder!,
    branch: view.branch,
    order: {
      id: view.id,
      code: view.code,
      status: view.status,
      total: view.total,
      balance: view.balance,
    },
    patient: view.patient,
    prescriptionId: view.prescriptionId,
  };
};
