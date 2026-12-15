import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import {
  clinicDateOf,
  clinicDayRange,
  dayOfWeek,
  fromDateColumn,
  isValidDate,
  toDateColumn,
} from '../common/clinic-time.js';
import {
  clinicWhen,
  NotificationsService,
} from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppointmentsService } from './appointments.service.js';
import {
  CreateScheduleChangeDto,
  ListScheduleChangesQueryDto,
} from './schedule-changes.dto.js';

export interface ScheduleChangeView {
  id: string;
  date: string;
  branch: { id: string; code: string; name: string };
  /** Who covers. */
  optometrist: { id: string; fullName: string };
  /** Who is away. */
  replaces: { id: string; fullName: string };
  reason: string | null;
  /** How many booked visits were moved to the covering doctor. */
  movedAppointments: number;
  createdAt: Date;
}

const changeSelect = {
  id: true,
  date: true,
  branchId: true,
  optometristId: true,
  replacesId: true,
  reason: true,
  movedAppointmentIds: true,
  createdAt: true,
  branch: { select: { id: true, code: true, name: true } },
  optometrist: { select: { id: true, fullName: true } },
  replaces: { select: { id: true, fullName: true } },
} as const;

interface ChangeRow {
  id: string;
  date: Date;
  branchId: string;
  optometristId: string;
  replacesId: string;
  reason: string | null;
  movedAppointmentIds: string[];
  createdAt: Date;
  branch: { id: string; code: string; name: string };
  optometrist: { id: string; fullName: string };
  replaces: { id: string; fullName: string };
}

interface VisitRow {
  id: string;
  startsAt: Date;
  endsAt: Date;
  patient: { userId: string | null };
}

const toView = (c: ChangeRow): ScheduleChangeView => ({
  id: c.id,
  date: fromDateColumn(c.date),
  branch: c.branch,
  optometrist: c.optometrist,
  replaces: c.replaces,
  reason: c.reason,
  movedAppointments: c.movedAppointmentIds.length,
  createdAt: c.createdAt,
});

const fieldError = (fields: Record<string, string>) =>
  new UnprocessableEntityException({
    error: {
      code: 'validation_failed',
      message: 'Please check the highlighted fields.',
      fields,
    },
  });

/** Visits that haven't started yet; these move with the doctor change. */
const MOVABLE = ['pending', 'confirmed'] as const;

const shortTime = (d: Date) =>
  d.toLocaleTimeString('en-PH', {
    timeZone: 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
  });

/**
 * One-date doctor changes: "on this date, Dr. Daisie covers Dr. Jun at Taguig".
 * The covering doctor gets his slots there that day, and his booked visits there move to her.
 */
@Injectable()
export class ScheduleChangesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: BranchAccessService,
    private readonly appointments: AppointmentsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(
    query: ListScheduleChangesQueryDto,
    user: AuthUser,
  ): Promise<ScheduleChangeView[]> {
    const branchId = await this.access.branchFilter(user, query.branchId);
    const from = query.date ?? query.from ?? clinicDateOf(new Date());
    const to = query.date ?? query.to;
    const rows = (await this.prisma.scheduleChange.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        date: {
          gte: toDateColumn(from),
          ...(to ? { lte: toDateColumn(to) } : {}),
        },
      },
      select: changeSelect,
      orderBy: { date: 'asc' },
    })) as ChangeRow[];
    return rows.map(toView);
  }

  async create(
    dto: CreateScheduleChangeDto,
    user: AuthUser,
  ): Promise<ScheduleChangeView> {
    if (!isValidDate(dto.date))
      throw fieldError({ date: 'Enter a real date.' });
    if (dto.date < clinicDateOf(new Date()))
      throw fieldError({ date: 'Choose today or a later date.' });
    if (dto.optometristId === dto.replacesId)
      throw fieldError({ optometristId: 'Choose a different doctor.' });
    await this.access.assertAccess(user, dto.branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: dto.branchId },
      select: { id: true, name: true },
    });
    if (!branch) throw fieldError({ branchId: 'This branch does not exist.' });

    const [cover, away] = await Promise.all([
      this.doctorAt(dto.optometristId, dto.branchId, 'optometristId'),
      this.doctorAt(dto.replacesId, dto.branchId, 'replacesId'),
    ]);
    const hasHours = await this.prisma.optometristSchedule.count({
      where: {
        optometristId: dto.replacesId,
        branchId: dto.branchId,
        dayOfWeek: dayOfWeek(dto.date),
        isActive: true,
      },
    });
    if (!hasHours)
      throw fieldError({
        replacesId: `${away.fullName} has no hours at ${branch.name} on that day.`,
      });
    const existing = await this.prisma.scheduleChange.findFirst({
      where: {
        date: toDateColumn(dto.date),
        branchId: dto.branchId,
        replacesId: dto.replacesId,
      },
      select: { id: true },
    });
    if (existing)
      throw new ConflictException({
        error: {
          code: 'schedule_change_exists',
          message: `${away.fullName} is already covered at ${branch.name} on that day. Undo that change first.`,
        },
      });

    const visits = await this.visitsOf(dto.replacesId, dto.branchId, dto.date);
    await this.assertFree(cover, dto.branchId, visits, 'covering_doctor_busy');

    const ids = visits.map((v) => v.id);
    const [row] = (await this.prisma.$transaction([
      this.prisma.scheduleChange.create({
        data: {
          date: toDateColumn(dto.date),
          branchId: dto.branchId,
          optometristId: dto.optometristId,
          replacesId: dto.replacesId,
          reason: dto.reason ?? null,
          movedAppointmentIds: ids,
          createdById: user.id,
        },
        select: changeSelect,
      }),
      this.prisma.appointment.updateMany({
        where: { id: { in: ids } },
        data: { optometristId: dto.optometristId },
      }),
    ])) as [ChangeRow, unknown];

    await this.audit.log({
      userId: user.id,
      action: 'schedule_change.create',
      entity: 'schedule_change',
      entityId: row.id,
      data: {
        date: dto.date,
        branchId: dto.branchId,
        optometristId: dto.optometristId,
        replacesId: dto.replacesId,
        moved: ids.length,
      },
    });
    await this.tell(visits, branch.name, away.fullName, cover.fullName);
    return toView(row);
  }

  /** Undo: the slots go back, and visits that were moved (and haven't started) move back. */
  async remove(id: string, user: AuthUser): Promise<void> {
    const change = (await this.prisma.scheduleChange.findUnique({
      where: { id },
      select: changeSelect,
    })) as ChangeRow | null;
    if (!change || !(await this.access.canAccess(user, change.branchId)))
      throw new NotFoundException({
        error: { code: 'not_found', message: 'Schedule change not found.' },
      });
    const date = fromDateColumn(change.date);
    if (date < clinicDateOf(new Date()))
      throw new ConflictException({
        error: {
          code: 'invalid_status',
          message: 'A change for a past day cannot be undone.',
        },
      });

    const visits = (await this.prisma.appointment.findMany({
      where: {
        id: { in: change.movedAppointmentIds },
        optometristId: change.optometristId,
        status: { in: [...MOVABLE] },
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        patient: { select: { userId: true } },
      },
    })) as VisitRow[];
    await this.assertFree(
      change.replaces,
      change.branchId,
      visits,
      'replaced_doctor_busy',
    );

    const ids = visits.map((v) => v.id);
    await this.prisma.$transaction([
      this.prisma.appointment.updateMany({
        where: { id: { in: ids } },
        data: { optometristId: change.replacesId },
      }),
      this.prisma.scheduleChange.delete({ where: { id } }),
    ]);
    await this.audit.log({
      userId: user.id,
      action: 'schedule_change.delete',
      entity: 'schedule_change',
      entityId: id,
      data: { date, branchId: change.branchId, movedBack: ids.length },
    });
    await this.tell(
      visits,
      change.branch.name,
      change.optometrist.fullName,
      change.replaces.fullName,
    );
  }

  private async doctorAt(
    id: string,
    branchId: string,
    field: 'optometristId' | 'replacesId',
  ): Promise<{ id: string; fullName: string }> {
    const doc = await this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        fullName: true,
        role: true,
        isActive: true,
        branches: { select: { branchId: true } },
      },
    });
    if (
      !doc ||
      doc.role !== 'optometrist' ||
      !doc.isActive ||
      !doc.branches.some((b: { branchId: string }) => b.branchId === branchId)
    )
      throw fieldError({
        [field]: 'Choose an active optometrist of this branch.',
      });
    return { id: doc.id, fullName: doc.fullName };
  }

  /** The away doctor's visits at this branch that day that haven't started. */
  private async visitsOf(
    optometristId: string,
    branchId: string,
    date: string,
  ): Promise<VisitRow[]> {
    const { start, end } = clinicDayRange(date);
    return (await this.prisma.appointment.findMany({
      where: {
        optometristId,
        branchId,
        status: { in: [...MOVABLE] },
        startsAt: { gte: start, lt: end },
      },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        patient: { select: { userId: true } },
      },
    })) as VisitRow[];
  }

  /** 409 (nothing changes) when the doctor taking the visits is busy at any of them. */
  private async assertFree(
    doctor: { id: string; fullName: string },
    branchId: string,
    visits: VisitRow[],
    code: string,
  ): Promise<void> {
    const ids = visits.map((v) => v.id);
    const clashes: Date[] = [];
    for (const v of visits) {
      if (
        await this.appointments.doctorBusy(
          doctor.id,
          branchId,
          v.startsAt,
          v.endsAt,
          ids,
        )
      )
        clashes.push(v.startsAt);
    }
    if (clashes.length)
      throw new ConflictException({
        error: {
          code,
          message: `${doctor.fullName} is not free at ${clashes.map(shortTime).join(', ')}. Move those visits first.`,
        },
      });
  }

  private async tell(
    visits: VisitRow[],
    branchName: string,
    from: string,
    to: string,
  ): Promise<void> {
    for (const v of visits) {
      await this.notifications.notify(v.patient.userId, {
        type: 'appointment_rescheduled',
        title: 'Doctor changed',
        body: `Your appointment on ${clinicWhen(v.startsAt)} at ${branchName} will be with ${to} instead of ${from}. The time stays the same.`,
        data: { appointmentId: v.id },
      });
    }
  }
}
