import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import {
  clinicDateOf,
  clinicDayRange,
  fromDateColumn,
  isValidDate,
  toDateColumn,
} from '../common/clinic-time.js';
import { decimalToNumber } from '../common/decimal.js';
import type { Prisma } from '../generated/prisma/client.js';
import { patientCode } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { UNSTOCKED } from '../products/products.service.js';
import { ListEodQueryDto } from './reports.dto.js';

const APPOINTMENT_STATUSES = [
  'pending',
  'confirmed',
  'checked_in',
  'in_exam',
  'exam_done',
  'completed',
  'cancelled',
  'no_show',
] as const;
type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];
const CLOSED: AppointmentStatus[] = ['completed', 'cancelled', 'no_show'];
const PAYMENT_METHODS = ['cash', 'gcash', 'card', 'salary_deduction'] as const;
type PaymentMethod = (typeof PAYMENT_METHODS)[number];

type Ref = { id: string; fullName: string };
type BranchRef = { id: string; code: string; name: string };

/** One branch's day. Admin, staff and doctors all see `money` (clinic decision, Dec 10). */
export interface EodData {
  branch: BranchRef;
  date: string;
  visits: {
    /** Booked and not cancelled or missed. */
    total: number;
    /** Completed. */
    seen: number;
    walkIns: number;
    online: number;
    /** Company field work check-ins. */
    fieldVisits: number;
    byStatus: Record<AppointmentStatus, number>;
    /** Still open at the time of the report: staff close or fix these. */
    unfinished: {
      id: string;
      startsAt: Date;
      status: AppointmentStatus;
      patient: { id: string; code: string; fullName: string };
      optometrist: Ref | null;
    }[];
  };
  exams: {
    finalized: number;
    drafts: number;
    byOptometrist: (Ref & { count: number })[];
  };
  /** Patient files with this home branch created that day. */
  newPatients: number;
  /** Orders confirmed that day (sales). */
  ordersConfirmed: number;
  jobOrders: {
    pending: number;
    atLab: number;
    ready: number;
    releasedToday: number;
    /** Promised before that day and still not ready. */
    overdue: number;
  };
  stock: {
    /** Stock movements that day (receive, sale, adjust, transfer). */
    movements: number;
    /** At or below the reorder level now. */
    low: {
      productId: string;
      sku: string;
      name: string;
      quantity: number;
      reorderLevel: number;
      out: boolean;
    }[];
  };
  money: {
    /** Totals of orders confirmed that day (after discounts), PHP. */
    sales: number;
    discounts: number;
    /** Payments received that day, PHP. */
    payments: number;
    byMethod: Record<PaymentMethod, number>;
  } | null;
}

export interface SavedEodView {
  id: string;
  branch: BranchRef;
  date: string;
  generatedAt: Date;
  /** Null when saved by the nightly job. */
  generatedBy: Ref | null;
  /** Staff or doctor who approved the day. Saving the day again clears it. */
  checkedBy: Ref | null;
  checkedAt: Date | null;
  data: EodData;
}

const savedSelect = {
  id: true,
  reportDate: true,
  generatedAt: true,
  summary: true,
  branch: { select: { id: true, code: true, name: true } },
  generatedBy: { select: { id: true, fullName: true } },
  checkedAt: true,
  checkedBy: { select: { id: true, fullName: true } },
} as const;

interface SavedRow {
  id: string;
  reportDate: Date;
  generatedAt: Date;
  summary: unknown;
  branch: BranchRef;
  generatedBy: Ref | null;
  checkedAt: Date | null;
  checkedBy: Ref | null;
}

const cents = (v: unknown) => Math.round((decimalToNumber(v) ?? 0) * 100);
const pesos = (c: number) => c / 100;

const dateError = (message: string) =>
  new UnprocessableEntityException({
    error: {
      code: 'validation_failed',
      message: 'Please check the highlighted fields.',
      fields: { date: message },
    },
  });

const notFound = () =>
  new NotFoundException({
    error: { code: 'not_found', message: 'Report not found.' },
  });

/**
 * End-of-day report per branch: preview the day live, save one per branch per day
 * (the nightly job saves it at 9 PM), and look back at saved days.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: BranchAccessService,
  ) {}

  /** The day as it is now. Optometrists see only their own visits and exams. */
  async preview(
    branchId: string,
    date: string | undefined,
    user: AuthUser,
  ): Promise<EodData> {
    const day = this.day(date);
    await this.access.assertAccess(user, branchId);
    const data = await this.build(
      branchId,
      day,
      user.role === 'optometrist' ? user.id : undefined,
    );
    return data;
  }

  /**
   * Saves (or replaces) the report for that branch and day. A re-save (the 9 PM
   * job included) keeps an existing check: staff don't print the sheet, so the
   * check is the only approval and must not be wiped.
   */
  async save(
    branchId: string,
    date: string | undefined,
    user: AuthUser | null,
  ): Promise<SavedEodView> {
    const day = this.day(date);
    if (user) await this.access.assertAccess(user, branchId);
    const data = await this.build(branchId, day);
    const values = {
      totalSales: data.money!.sales,
      totalPayments: data.money!.payments,
      orderCount: data.ordersConfirmed,
      patientCount: data.visits.seen,
      summary: data as unknown as Prisma.InputJsonValue,
      generatedById: user?.id ?? null,
      generatedAt: new Date(),
    };
    const row = (await this.prisma.eodReport.upsert({
      where: {
        branchId_reportDate: { branchId, reportDate: toDateColumn(day) },
      },
      create: { branchId, reportDate: toDateColumn(day), ...values },
      update: values,
      select: savedSelect,
    })) as SavedRow;
    return this.toSaved(row);
  }

  /** The nightly job: saves today's report for every branch. */
  async saveAllToday(): Promise<{ saved: number }> {
    const branches = (await this.prisma.branch.findMany({
      select: { id: true },
    })) as { id: string }[];
    for (const b of branches) await this.save(b.id, undefined, null);
    return { saved: branches.length };
  }

  async list(query: ListEodQueryDto, user: AuthUser): Promise<SavedEodView[]> {
    const branchId = await this.access.branchFilter(user, query.branchId);
    const allowed = await this.access.allowedBranchIds(user);
    const rows = (await this.prisma.eodReport.findMany({
      where: {
        ...(branchId
          ? { branchId }
          : allowed === null
            ? {}
            : { branchId: { in: allowed } }),
        ...(query.from || query.to
          ? {
              reportDate: {
                ...(query.from ? { gte: toDateColumn(query.from) } : {}),
                ...(query.to ? { lte: toDateColumn(query.to) } : {}),
              },
            }
          : {}),
      },
      select: savedSelect,
      orderBy: { reportDate: 'desc' },
      take: 90,
    })) as SavedRow[];
    return rows.map((r) => this.toSaved(r));
  }

  /** A staff member or doctor approves (checks) a saved day. */
  async check(id: string, user: AuthUser): Promise<SavedEodView> {
    const current = (await this.prisma.eodReport.findUnique({
      where: { id },
      select: savedSelect,
    })) as SavedRow | null;
    if (!current || !(await this.access.canAccess(user, current.branch.id)))
      throw notFound();
    const row = (await this.prisma.eodReport.update({
      where: { id },
      data: { checkedById: user.id, checkedAt: new Date() },
      select: savedSelect,
    })) as SavedRow;
    return this.toSaved(row);
  }

  async get(id: string, user: AuthUser): Promise<SavedEodView> {
    const row = (await this.prisma.eodReport.findUnique({
      where: { id },
      select: savedSelect,
    })) as SavedRow | null;
    if (!row || !(await this.access.canAccess(user, row.branch.id)))
      throw notFound();
    return this.toSaved(row);
  }

  // ── helpers ────────────────────────────────────────────────

  /** Today by default; 422 for a bad or future date. */
  day(date: string | undefined): string {
    const today = clinicDateOf(new Date());
    const day = date ?? today;
    if (!isValidDate(day)) throw dateError('Enter a real date.');
    if (day > today) throw dateError('Choose today or an earlier day.');
    return day;
  }

  private toSaved(row: SavedRow): SavedEodView {
    return {
      id: row.id,
      branch: row.branch,
      date: fromDateColumn(row.reportDate),
      generatedAt: row.generatedAt,
      generatedBy: row.generatedBy,
      checkedBy: row.checkedBy ?? null,
      checkedAt: row.checkedAt ?? null,
      data: row.summary as EodData,
    };
  }

  private async build(
    branchId: string,
    day: string,
    optometristId?: string,
  ): Promise<EodData> {
    const { start, end } = clinicDayRange(day);
    const inDay = { gte: start, lt: end };
    const mine = optometristId ? { optometristId } : {};

    const branch = (await this.prisma.branch.findUnique({
      where: { id: branchId },
      select: { id: true, code: true, name: true },
    })) as BranchRef | null;
    if (!branch) throw notFound();

    const [
      visits,
      exams,
      newPatients,
      orders,
      payments,
      jobs,
      releasedToday,
      overdue,
      movements,
      stockRows,
    ] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { branchId, startsAt: inDay, ...mine },
        select: {
          id: true,
          status: true,
          source: true,
          startsAt: true,
          patient: { select: { id: true, patientNo: true, fullName: true } },
          optometrist: { select: { id: true, fullName: true } },
        },
        orderBy: { startsAt: 'asc' },
      }) as Promise<
        {
          id: string;
          status: AppointmentStatus;
          source: string;
          startsAt: Date;
          patient: { id: string; patientNo: number; fullName: string };
          optometrist: Ref | null;
        }[]
      >,
      this.prisma.eyeExam.findMany({
        where: { branchId, examinedAt: inDay, ...mine },
        select: {
          status: true,
          optometrist: { select: { id: true, fullName: true } },
        },
      }) as Promise<{ status: string; optometrist: Ref | null }[]>,
      this.prisma.patient.count({
        where: { homeBranchId: branchId, createdAt: inDay },
      }),
      this.prisma.order.findMany({
        where: {
          branchId,
          confirmedAt: inDay,
          status: { in: ['confirmed', 'completed'] },
        },
        select: { total: true, discount: true },
      }) as Promise<{ total: unknown; discount: unknown }[]>,
      this.prisma.payment.findMany({
        where: { paidAt: inDay, order: { branchId } },
        select: { amount: true, method: true },
      }) as Promise<{ amount: unknown; method: PaymentMethod }[]>,
      this.prisma.jobOrder.findMany({
        where: { branchId, status: { in: ['pending', 'at_lab', 'ready'] } },
        select: { status: true },
      }) as Promise<{ status: string }[]>,
      this.prisma.jobOrder.count({
        where: { branchId, status: 'released', releasedAt: inDay },
      }),
      this.prisma.jobOrder.count({
        where: {
          branchId,
          status: { in: ['pending', 'at_lab'] },
          promisedAt: { lt: start },
        },
      }),
      this.prisma.stockMovement.count({
        where: { branchId, createdAt: inDay },
      }),
      this.prisma.inventoryItem.findMany({
        where: {
          branchId,
          product: { isActive: true, category: { notIn: UNSTOCKED } },
        },
        select: {
          quantity: true,
          reorderLevel: true,
          product: { select: { id: true, sku: true, name: true } },
        },
      }) as Promise<
        {
          quantity: number;
          reorderLevel: number;
          product: { id: string; sku: string; name: string };
        }[]
      >,
    ]);

    const byStatus = Object.fromEntries(
      APPOINTMENT_STATUSES.map((s) => [s, 0]),
    ) as Record<AppointmentStatus, number>;
    for (const v of visits) byStatus[v.status] += 1;
    const kept = visits.filter(
      (v) => v.status !== 'cancelled' && v.status !== 'no_show',
    );

    const doctors = new Map<string, Ref & { count: number }>();
    for (const e of exams) {
      if (e.status !== 'final' || !e.optometrist) continue;
      const d = doctors.get(e.optometrist.id) ?? { ...e.optometrist, count: 0 };
      d.count += 1;
      doctors.set(d.id, d);
    }

    const byMethod = Object.fromEntries(
      PAYMENT_METHODS.map((m) => [m, 0]),
    ) as Record<PaymentMethod, number>;
    let paid = 0;
    for (const p of payments) {
      byMethod[p.method] += cents(p.amount);
      paid += cents(p.amount);
    }

    return {
      branch,
      date: day,
      visits: {
        total: kept.length,
        seen: byStatus.completed,
        walkIns: kept.filter((v) => v.source === 'walk_in').length,
        online: kept.filter((v) => v.source === 'online').length,
        fieldVisits: kept.filter((v) => v.source === 'field_visit').length,
        byStatus,
        unfinished: visits
          .filter((v) => !CLOSED.includes(v.status))
          .map((v) => ({
            id: v.id,
            startsAt: v.startsAt,
            status: v.status,
            patient: {
              id: v.patient.id,
              code: patientCode(v.patient.patientNo),
              fullName: v.patient.fullName,
            },
            optometrist: v.optometrist,
          })),
      },
      exams: {
        finalized: exams.filter((e) => e.status === 'final').length,
        drafts: exams.filter((e) => e.status === 'draft').length,
        byOptometrist: [...doctors.values()].sort(
          (a, b) => b.count - a.count || a.fullName.localeCompare(b.fullName),
        ),
      },
      newPatients,
      ordersConfirmed: orders.length,
      jobOrders: {
        pending: jobs.filter((j) => j.status === 'pending').length,
        atLab: jobs.filter((j) => j.status === 'at_lab').length,
        ready: jobs.filter((j) => j.status === 'ready').length,
        releasedToday,
        overdue,
      },
      stock: {
        movements,
        low: stockRows
          .filter((r) => r.quantity <= r.reorderLevel)
          .map((r) => ({
            productId: r.product.id,
            sku: r.product.sku,
            name: r.product.name,
            quantity: r.quantity,
            reorderLevel: r.reorderLevel,
            out: r.quantity <= 0,
          }))
          .sort(
            (a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name),
          ),
      },
      money: {
        sales: pesos(orders.reduce((s, o) => s + cents(o.total), 0)),
        discounts: pesos(orders.reduce((s, o) => s + cents(o.discount), 0)),
        payments: pesos(paid),
        byMethod: {
          cash: pesos(byMethod.cash),
          gcash: pesos(byMethod.gcash),
          card: pesos(byMethod.card),
          salary_deduction: pesos(byMethod.salary_deduction),
        },
      },
    };
  }
}
