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
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isStocked } from '../products/products.service.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  CancelOrderDto,
  ConfirmOrderDto,
  CreateJobOrderDto,
  CreateOrderDto,
  CreatePaymentDto,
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
  total: true,
  notes: true,
  prescriptionId: true,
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
  total: unknown;
  notes: string | null;
  prescriptionId: string | null;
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
    product: { id: string; sku: string; name: string; category: string };
  }[];
  payments: {
    id: string;
    amount: unknown;
    method: PaymentMethodName;
    reference: string | null;
    paidAt: Date;
    receivedBy: PersonRef | null;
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
    product: { id: string; sku: string; name: string; category: string };
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  subtotal: number;
  discount: number;
  total: number;
  amountPaid: number;
  balance: number;
  payments: {
    id: string;
    amount: number;
    method: PaymentMethodName;
    reference: string | null;
    paidAt: Date;
    receivedBy: PersonRef | null;
  }[];
  jobOrder: JobOrderSummary | null;
  notes: string | null;
  createdBy: PersonRef | null;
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

const paidCents = (row: Pick<OrderRow, 'payments'>) =>
  row.payments.reduce((sum, p) => sum + cents(p.amount), 0);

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
      quantity: i.quantity,
      unitPrice: pesos(cents(i.unitPrice)),
      lineTotal: pesos(cents(i.lineTotal)),
    })),
    subtotal: pesos(cents(row.subtotal)),
    discount: pesos(cents(row.discount)),
    total: pesos(total),
    amountPaid: pesos(paid),
    balance: row.status === 'cancelled' ? 0 : pesos(Math.max(total - paid, 0)),
    payments: row.payments.map((p) => ({
      id: p.id,
      amount: pesos(cents(p.amount)),
      method: p.method,
      reference: p.reference,
      paidAt: p.paidAt,
      receivedBy: p.receivedBy,
    })),
    jobOrder: row.jobOrder ? jobView(row.jobOrder) : null,
    notes: row.notes,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};

/** What a patient sees: no staff notes, no staff names, no drafts. */
export type MyOrderView = Omit<
  OrderView,
  'notes' | 'createdBy' | 'payments' | 'jobOrder'
> & {
  payments: Omit<OrderView['payments'][number], 'receivedBy'>[];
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
      ...(query.withBalance ? { status: 'confirmed' as const } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              gte: query.from ? clinicDayRange(query.from).start : new Date(0),
              lt: query.to ? clinicDayRange(query.to).end : new Date(8.64e15),
            },
          }
        : {}),
    };

    if (query.withBalance) {
      // The balance is total minus payments, so this filter runs here.
      const rows = (await this.prisma.order.findMany({
        where,
        select: orderSelect,
        orderBy: { createdAt: 'desc' },
      })) as OrderRow[];
      const owing = rows.map(toOrderView).filter((o) => o.balance > 0);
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
          productId: i.product.id,
          quantity: i.quantity,
          unitPrice: pesos(cents(i.unitPrice)),
          lineTotal: pesos(cents(i.lineTotal)),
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

    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: 'draft' },
        data: { status: 'confirmed', confirmedAt: new Date() },
      });
      if (count === 0) throw this.notDraft();
      for (const item of order.items) {
        if (!isStocked(item.product.category)) continue;
        await applyMovement(tx, {
          ...this.movement(
            order,
            item.product.id,
            -item.quantity,
            'sale',
            user,
          ),
          defaultReorderLevel: lowStockThreshold,
        });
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
    if (order.payments.length > 0) {
      throw conflict(
        'has_payments',
        'This order already has payments, so it cannot be cancelled.',
      );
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
          notes: order.notes ? `${order.notes}\n${note}` : note,
        },
      });
      if (count === 0)
        throw conflict(
          'invalid_status',
          'The order changed. Reload and try again.',
        );
      if (wasConfirmed) {
        for (const item of order.items) {
          if (!isStocked(item.product.category)) continue;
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
    if (dto.method !== 'cash' && !dto.reference) {
      throw fieldError({
        reference: 'Enter the GCash or card reference number.',
      });
    }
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

  // ── Job orders ────────────────────────────────────────────

  async listJobs(
    query: ListJobOrdersQueryDto,
    user: AuthUser,
  ): Promise<Page<JobOrderView>> {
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
    };
    const [rows, total] = await Promise.all([
      this.prisma.jobOrder.findMany({
        where,
        select: { orderId: true },
        orderBy: { createdAt: 'desc' },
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
        total: view.total,
        amountPaid: view.amountPaid,
        balance: view.balance,
        payments: view.payments.map((p) => ({
          id: p.id,
          amount: p.amount,
          method: p.method,
          reference: p.reference,
          paidAt: p.paidAt,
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

  /** Current prices from the product list. Each product once; retired products can't be sold. */
  private async priceItems(items: OrderItemDto[]) {
    const ids = items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) {
      throw fieldError({
        items: 'List each product once and set its quantity.',
      });
    }
    const products = (await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, price: true, isActive: true },
    })) as { id: string; name: string; price: unknown; isActive: boolean }[];
    const byId = new Map(products.map((p) => [p.id, p]));
    return items.map((item) => {
      const product = byId.get(item.productId);
      if (!product) throw notFound('Product');
      if (!product.isActive) {
        throw conflict(
          'product_inactive',
          `${product.name} is retired and can't be sold.`,
        );
      }
      const unit = cents(product.price);
      return {
        productId: item.productId,
        quantity: item.quantity,
        unitPrice: pesos(unit),
        lineTotal: pesos(unit * item.quantity),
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
