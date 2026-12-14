import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import {
  addDays,
  addMonths,
  clinicDateOf,
  clinicDayRange,
  fromDateColumn,
  toDateColumn,
} from '../common/clinic-time.js';
import { Page, pageArgs } from '../common/pagination.js';
import { phoneSearchDigits } from '../common/phone.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { patientCode } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  DismissRecallDto,
  ListRecallsQueryDto,
  RecallStatusName,
} from './recalls.dto.js';

/** Recalls still waiting for the patient to come back. */
/** "2026-12-15" → "Tue, Dec 15". */
const fromDay = (day: string) =>
  new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(toDateColumn(day));

export const OPEN_RECALL: RecallStatusName[] = ['pending', 'notified'];

export const recallSelect = {
  id: true,
  dueDate: true,
  reason: true,
  status: true,
  lastContactedAt: true,
  lastContactedBy: { select: { id: true, fullName: true } },
  createdAt: true,
  updatedAt: true,
  branchId: true,
  patient: {
    select: {
      id: true,
      patientNo: true,
      fullName: true,
      phone: true,
      userId: true,
      // Patient files have no email column; a patient's email is on their login.
      user: { select: { email: true } },
    },
  },
  branch: { select: { id: true, code: true, name: true } },
} as const;

export interface RecallRow {
  id: string;
  dueDate: Date;
  reason: string;
  status: RecallStatusName;
  lastContactedAt: Date | null;
  lastContactedBy: { id: string; fullName: string } | null;
  createdAt: Date;
  updatedAt: Date;
  branchId: string | null;
  patient: {
    id: string;
    patientNo: number;
    fullName: string;
    phone: string | null;
    userId: string | null;
    user: { email: string | null } | null;
  };
  branch: { id: string; code: string; name: string } | null;
}

export interface RecallView {
  id: string;
  patient: {
    id: string;
    code: string;
    fullName: string;
    phone: string | null;
    email: string | null;
    hasAccount: boolean;
  };
  branch: { id: string; code: string; name: string } | null;
  /** Manila day the checkup is due. */
  dueDate: string;
  /** Positive when overdue, 0 today, negative when still ahead. */
  daysOverdue: number;
  reason: string;
  status: RecallStatusName;
  lastContactedAt: Date | null;
  /** Staff who last called (null for automatic app reminders). */
  contactedBy: { id: string; fullName: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

const daysBetween = (from: string, to: string) =>
  Math.round(
    (toDateColumn(to).getTime() - toDateColumn(from).getTime()) / 86_400_000,
  );

export const toRecallView = (r: RecallRow, today: string): RecallView => {
  const dueDate = fromDateColumn(r.dueDate);
  return {
    id: r.id,
    patient: {
      id: r.patient.id,
      code: patientCode(r.patient.patientNo),
      fullName: r.patient.fullName,
      phone: r.patient.phone,
      email: r.patient.user?.email ?? null,
      hasAccount: Boolean(r.patient.userId),
    },
    branch: r.branch,
    dueDate,
    daysOverdue: daysBetween(dueDate, today),
    reason: r.reason,
    status: r.status,
    lastContactedAt: r.lastContactedAt,
    contactedBy: r.lastContactedBy ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
};

const prettyDay = (date: string) =>
  new Intl.DateTimeFormat('en-PH', {
    timeZone: 'UTC',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(toDateColumn(date));

/**
 * Yearly checkup reminders: a patient is due recallIntervalMonths after their last final exam.
 * One open recall per patient; a newer exam replaces it. The nightly job keeps them in step.
 */
@Injectable()
export class RecallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly branches: BranchAccessService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Creates a recall from each patient's latest final exam, closes recalls that a newer exam
   * replaced, and marks open recalls "booked" when the patient has an upcoming appointment.
   */
  async sync(now = new Date()) {
    const { recallIntervalMonths } = await this.settings.get();
    const today = clinicDateOf(now);

    const exams = (await this.prisma.eyeExam.findMany({
      where: { status: 'final' },
      select: { patientId: true, branchId: true, examinedAt: true },
      orderBy: { examinedAt: 'desc' },
    })) as { patientId: string; branchId: string; examinedAt: Date }[];
    const latest = new Map<string, { branchId: string; examinedAt: Date }>();
    for (const e of exams) {
      const seen = latest.get(e.patientId);
      if (!seen || e.examinedAt > seen.examinedAt) latest.set(e.patientId, e);
    }

    const recalls = (await this.prisma.recall.findMany({
      select: { id: true, patientId: true, dueDate: true, status: true },
    })) as {
      id: string;
      patientId: string;
      dueDate: Date;
      status: RecallStatusName;
    }[];

    let created = 0;
    let replaced = 0;
    for (const [patientId, exam] of latest) {
      const due = addMonths(
        clinicDateOf(exam.examinedAt),
        recallIntervalMonths,
      );
      const mine = recalls.filter((r) => r.patientId === patientId);
      if (mine.some((r) => fromDateColumn(r.dueDate) === due)) continue;
      // A newer exam happened: the old reminder is done.
      const stale = mine
        .filter((r) => OPEN_RECALL.includes(r.status))
        .map((r) => r.id);
      if (stale.length) {
        await this.prisma.recall.updateMany({
          where: { id: { in: stale } },
          data: { status: 'booked' },
        });
        replaced += stale.length;
      }
      await this.prisma.recall.create({
        data: {
          patientId,
          branchId: exam.branchId,
          dueDate: toDateColumn(due),
          reason: `${recallIntervalMonths}-month eye checkup`,
        },
      });
      created += 1;
    }

    // Patients who already booked their next visit.
    const upcoming = (await this.prisma.appointment.findMany({
      where: {
        status: { in: ['pending', 'confirmed'] },
        startsAt: { gte: clinicDayRange(today).start },
      },
      select: { patientId: true },
    })) as { patientId: string }[];
    const booked = new Set(upcoming.map((a) => a.patientId));
    let autoBooked = 0;
    if (booked.size) {
      const res = await this.prisma.recall.updateMany({
        where: { patientId: { in: [...booked] }, status: { in: OPEN_RECALL } },
        data: { status: 'booked' },
      });
      autoBooked = res.count;
    }
    return { created, replaced, booked: autoBooked };
  }

  /** Tells patients (with a login) whose checkup is within the recall window. Once each. */
  async notifyDue(now = new Date()) {
    const { recallWindowDays } = await this.settings.get();
    const today = clinicDateOf(now);
    const due = (await this.prisma.recall.findMany({
      where: {
        status: 'pending',
        dueDate: { lte: toDateColumn(addDays(today, recallWindowDays)) },
      },
      select: recallSelect,
    })) as RecallRow[];
    let notified = 0;
    for (const r of due) {
      if (!r.patient.userId) continue; // no login: stays on the staff call list
      const dueDate = fromDateColumn(r.dueDate);
      await this.notifications.notify(r.patient.userId, {
        type: 'recall_due',
        title: 'Time for your eye checkup',
        body:
          dueDate <= today
            ? `Your ${r.reason} was due on ${prettyDay(dueDate)}. Book a visit in the app or call the clinic.`
            : `Your ${r.reason} is due on ${prettyDay(dueDate)}. Book a visit in the app or call the clinic.`,
        data: { recallId: r.id, branchId: r.branchId },
      });
      await this.prisma.recall.updateMany({
        where: { id: r.id, status: 'pending' },
        data: { status: 'notified', lastContactedAt: now },
      });
      notified += 1;
    }
    return { notified };
  }

  /** Sync + notify. The nightly job and the admin's "run now" button. */
  async run(now = new Date()) {
    const synced = await this.sync(now);
    const { notified } = await this.notifyDue(now);
    const { branches: staffSummaries } = await this.staffSummary(now);
    return { ...synced, notified, staffSummaries };
  }

  /**
   * One in-app notice per branch for its staff: how many open recalls will be
   * due or overdue tomorrow (the cron runs at night, staff read it in the morning).
   * Branches with none get nothing.
   */
  async staffSummary(now = new Date()): Promise<{ branches: number }> {
    const day = addDays(clinicDateOf(now), 1);
    const rows = (await this.prisma.recall.findMany({
      where: {
        status: { in: OPEN_RECALL },
        dueDate: { lte: toDateColumn(day) },
        branchId: { not: null },
      },
      select: { branchId: true, dueDate: true },
    })) as { branchId: string; dueDate: Date }[];
    const byBranch = new Map<string, { due: number; overdue: number }>();
    const dayColumn = toDateColumn(day).getTime();
    for (const r of rows) {
      const c = byBranch.get(r.branchId) ?? { due: 0, overdue: 0 };
      c.due += 1;
      if (r.dueDate.getTime() < dayColumn) c.overdue += 1;
      byBranch.set(r.branchId, c);
    }
    // Once a day per branch, even if the job runs again.
    const sent = (await this.prisma.notification.findMany({
      where: {
        type: 'recalls_due',
        createdAt: { gte: clinicDayRange(clinicDateOf(now)).start },
      },
      select: { data: true },
    })) as { data: { branchId?: string } | null }[];
    for (const n of sent) {
      if (n.data?.branchId) byBranch.delete(n.data.branchId);
    }
    for (const [branchId, c] of byBranch) {
      const who = c.due === 1 ? '1 patient is' : `${c.due} patients are`;
      await this.notifications.notifyStaff(branchId, {
        type: 'recalls_due',
        title: 'Recalls to call',
        body: `${who} due for a checkup call on ${fromDay(day)}${c.overdue ? ` (${c.overdue} already overdue)` : ''}.`,
        data: {
          branchId,
          date: day,
          due: String(c.due),
          overdue: String(c.overdue),
        },
      });
    }
    return { branches: byBranch.size };
  }

  /** The staff call list. Default: still open, overdue or due within the recall window. */
  async list(
    query: ListRecallsQueryDto,
    user: AuthUser,
  ): Promise<Page<RecallView>> {
    const { recallWindowDays } = await this.settings.get();
    const today = clinicDateOf(new Date());
    const branchId = await this.branches.branchFilter(user, query.branchId);
    const day = (d: string) => toDateColumn(d);
    const dueFilter = {
      overdue: { lt: day(today) },
      today: { gte: day(today), lte: day(today) },
      upcoming: { gte: day(today), lte: day(addDays(today, recallWindowDays)) },
      all: undefined,
      default: { lte: day(addDays(today, recallWindowDays)) },
    }[query.due ?? 'default'];

    const where: Prisma.RecallWhereInput = {
      ...(branchId === undefined ? {} : { branchId }),
      status: { in: query.status?.length ? query.status : OPEN_RECALL },
      ...(dueFilter ? { dueDate: dueFilter } : {}),
      ...(query.search
        ? {
            patient: {
              OR: [
                {
                  fullName: {
                    contains: query.search,
                    mode: 'insensitive' as const,
                  },
                },
                ...(phoneSearchDigits(query.search)
                  ? [{ phone: { contains: phoneSearchDigits(query.search)! } }]
                  : []),
              ],
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.recall.findMany({
        where,
        select: recallSelect,
        orderBy: { dueDate: 'asc' },
        ...pageArgs(query),
      }),
      this.prisma.recall.count({ where }),
    ]);
    return {
      items: (rows as RecallRow[]).map((r) => toRecallView(r, today)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** Staff phoned or messaged the patient. */
  async contacted(id: string, user: AuthUser): Promise<RecallView> {
    return this.move(id, user, 'notified', 'recall.contacted', {
      lastContactedAt: new Date(),
      lastContactedById: user.id,
    });
  }

  async markBooked(id: string, user: AuthUser): Promise<RecallView> {
    return this.move(id, user, 'booked', 'recall.booked');
  }

  async dismiss(
    id: string,
    dto: DismissRecallDto,
    user: AuthUser,
  ): Promise<RecallView> {
    return this.move(id, user, 'dismissed', 'recall.dismissed', {}, dto.reason);
  }

  private async move(
    id: string,
    user: AuthUser,
    to: RecallStatusName,
    action: string,
    extra: { lastContactedAt?: Date; lastContactedById?: string } = {},
    reason?: string,
  ): Promise<RecallView> {
    const row = (await this.prisma.recall.findUnique({
      where: { id },
      select: recallSelect,
    })) as RecallRow | null;
    if (
      !row ||
      (row.branchId && !(await this.branches.canAccess(user, row.branchId)))
    ) {
      throw new NotFoundException({
        error: { code: 'not_found', message: 'Recall not found.' },
      });
    }
    if (!OPEN_RECALL.includes(row.status)) {
      throw new ConflictException({
        error: {
          code: 'invalid_status',
          message: `This recall is already ${row.status}.`,
        },
      });
    }
    const { count } = await this.prisma.recall.updateMany({
      where: { id, status: { in: OPEN_RECALL } },
      data: { status: to, ...extra },
    });
    if (count === 0) {
      throw new ConflictException({
        error: {
          code: 'invalid_status',
          message: 'The recall changed. Reload and try again.',
        },
      });
    }
    await this.audit.log({
      userId: user.id,
      action,
      entity: 'recall',
      entityId: id,
      data: {
        patientId: row.patient.id,
        from: row.status,
        to,
        reason: reason ?? null,
      },
    });
    const updated = (await this.prisma.recall.findUnique({
      where: { id },
      select: recallSelect,
    })) as RecallRow;
    return toRecallView(updated, clinicDateOf(new Date()));
  }
}
