import { ConflictException, Injectable } from '@nestjs/common';
import {
  appointmentSelect,
  type AppointmentRow,
  type AppointmentView,
  toAppointmentView,
} from '../appointments/appointments.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import { clinicDateOf, clinicDayRange } from '../common/clinic-time.js';
import { patientCode } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CompaniesService,
  companyFieldError,
  type CompanyRef,
} from './companies.service.js';
import { FieldCheckInDto, FieldWorkQueueQueryDto } from './field-work.dto.js';

/** registered: linked to the company, not checked in that day. */
export type QueueStatus = 'registered' | 'waiting' | 'in_exam' | 'done';

export interface QueueItem {
  patient: {
    id: string;
    code: string;
    fullName: string;
    phone: string | null;
    birthDate: string | null;
    sex: 'male' | 'female' | null;
    hasAccount: boolean;
  };
  queueStatus: QueueStatus;
  /** That day's field visit, or null before check-in. */
  appointment: AppointmentView | null;
}

export interface FieldWorkQueue {
  company: CompanyRef;
  date: string;
  counts: Record<QueueStatus, number> & { total: number };
  /** In exam, then waiting (by check-in time), then registered, then done (by name). */
  items: QueueItem[];
}

const VISIT_MINUTES = 30;
const ORDER: Record<QueueStatus, number> = {
  in_exam: 0,
  waiting: 1,
  registered: 2,
  done: 3,
};

const queueStatusOf = (a: AppointmentRow | undefined): QueueStatus => {
  switch (a?.status) {
    case 'checked_in':
      return 'waiting';
    case 'in_exam':
      return 'in_exam';
    case 'exam_done':
    case 'completed':
      return 'done';
    default:
      return 'registered';
  }
};

interface QueuePatientRow {
  id: string;
  patientNo: number;
  fullName: string;
  phone: string | null;
  birthDate: Date | null;
  sex: string | null;
  userId: string | null;
}

const queuePatientSelect = {
  id: true,
  patientNo: true,
  fullName: true,
  phone: true,
  birthDate: true,
  sex: true,
  userId: true,
} as const;

/**
 * Company field work: the clinic team checks employees in on site. A check-in is a same-day
 * appointment with source field_visit and the company as the site; the exam then moves it on
 * (in_exam, exam_done) like any other visit.
 */
@Injectable()
export class FieldWorkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companies: CompaniesService,
    private readonly access: BranchAccessService,
    private readonly audit: AuditService,
  ) {}

  async queue(
    query: FieldWorkQueueQueryDto,
    user: AuthUser,
  ): Promise<FieldWorkQueue> {
    const company = await this.companies.ref(query.companyId);
    const branchId = await this.access.branchFilter(user, query.branchId);
    const date = query.date ?? clinicDateOf(new Date());
    const { start, end } = clinicDayRange(date);

    const [patients, visits] = await Promise.all([
      this.prisma.patient.findMany({
        where: { companyId: company.id },
        select: queuePatientSelect,
        orderBy: { fullName: 'asc' },
      }) as Promise<QueuePatientRow[]>,
      this.prisma.appointment.findMany({
        where: {
          companyId: company.id,
          source: 'field_visit',
          startsAt: { gte: start, lt: end },
          status: { not: 'cancelled' },
          ...(branchId ? { branchId } : {}),
        },
        select: appointmentSelect,
        orderBy: { startsAt: 'asc' },
      }) as Promise<AppointmentRow[]>,
    ]);

    // The latest visit per patient that day.
    const visitOf = new Map<string, AppointmentRow>();
    for (const v of visits) visitOf.set(v.patientId, v);

    // Someone checked in that day but since moved to another company still shows.
    const listed = new Set(patients.map((p) => p.id));
    const extraIds = [...visitOf.keys()].filter((id) => !listed.has(id));
    const extras = extraIds.length
      ? ((await this.prisma.patient.findMany({
          where: { id: { in: extraIds } },
          select: queuePatientSelect,
        })) as QueuePatientRow[])
      : [];

    const items: QueueItem[] = [...patients, ...extras].map((p) => {
      const visit = visitOf.get(p.id);
      return {
        patient: {
          id: p.id,
          code: patientCode(p.patientNo),
          fullName: p.fullName,
          phone: p.phone,
          birthDate: p.birthDate
            ? p.birthDate.toISOString().slice(0, 10)
            : null,
          sex: (p.sex as QueueItem['patient']['sex']) ?? null,
          hasAccount: p.userId !== null,
        },
        queueStatus: queueStatusOf(visit),
        appointment: visit ? toAppointmentView(visit) : null,
      };
    });
    items.sort(
      (a, b) =>
        ORDER[a.queueStatus] - ORDER[b.queueStatus] ||
        (a.queueStatus === 'waiting' || a.queueStatus === 'in_exam'
          ? a.appointment!.startsAt.getTime() -
            b.appointment!.startsAt.getTime()
          : 0) ||
        a.patient.fullName.localeCompare(b.patient.fullName),
    );

    const counts = {
      registered: 0,
      waiting: 0,
      in_exam: 0,
      done: 0,
      total: items.length,
    };
    for (const i of items) counts[i.queueStatus] += 1;
    return { company, date, counts, items };
  }

  /** Check a company patient in on site: a field_visit appointment starting now, checked in. */
  async checkIn(
    dto: FieldCheckInDto,
    user: AuthUser,
  ): Promise<AppointmentView> {
    await this.access.assertAccess(user, dto.branchId);
    const branch = await this.prisma.branch.findUnique({
      where: { id: dto.branchId },
      select: { id: true },
    });
    if (!branch)
      throw companyFieldError('branchId', 'This branch does not exist.');
    const company = await this.companies.ref(dto.companyId);
    const patient = (await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: {
        id: true,
        companyId: true,
        company: { select: { name: true } },
      },
    })) as {
      id: string;
      companyId: string | null;
      company: { name: string } | null;
    } | null;
    if (!patient)
      throw companyFieldError('patientId', 'This patient does not exist.');
    if (patient.companyId && patient.companyId !== company.id) {
      throw new ConflictException({
        error: {
          code: 'other_company',
          message: `This patient is listed under ${patient.company?.name ?? 'another company'}. Change the company on the patient file first.`,
        },
      });
    }
    if (dto.optometristId)
      await this.assertOptometrist(dto.optometristId, dto.branchId);

    const now = new Date(Math.floor(Date.now() / 60_000) * 60_000);
    const { start, end } = clinicDayRange(clinicDateOf(now));
    const already = (await this.prisma.appointment.findMany({
      where: {
        patientId: patient.id,
        source: 'field_visit',
        startsAt: { gte: start, lt: end },
        status: { not: 'cancelled' },
      },
      select: { id: true },
    })) as { id: string }[];
    if (already.length > 0) {
      throw new ConflictException({
        error: {
          code: 'already_checked_in',
          message: 'This patient is already checked in today.',
        },
      });
    }

    // A walk-in employee without a company yet gets linked to the site.
    if (!patient.companyId) {
      await this.prisma.patient.update({
        where: { id: patient.id },
        data: { companyId: company.id, companyName: company.name },
      });
    }
    const row = (await this.prisma.appointment.create({
      data: {
        patientId: patient.id,
        branchId: dto.branchId,
        optometristId: dto.optometristId ?? null,
        companyId: company.id,
        startsAt: now,
        endsAt: new Date(now.getTime() + VISIT_MINUTES * 60_000),
        status: 'checked_in',
        source: 'field_visit',
        createdById: user.id,
      },
      select: appointmentSelect,
    })) as AppointmentRow;
    // The visit answers an open checkup recall, like any booking.
    await this.prisma.recall.updateMany({
      where: { patientId: patient.id, status: { in: ['pending', 'notified'] } },
      data: { status: 'booked' },
    });
    await this.audit.log({
      userId: user.id,
      action: 'appointment.field_check_in',
      entity: 'appointment',
      entityId: row.id,
      data: { company: company.name },
    });
    return toAppointmentView(row);
  }

  private async assertOptometrist(id: string, branchId: string): Promise<void> {
    const doctor = (await this.prisma.user.findUnique({
      where: { id },
      select: {
        role: true,
        isActive: true,
        branches: { select: { branchId: true } },
      },
    })) as {
      role: string;
      isActive: boolean;
      branches: { branchId: string }[];
    } | null;
    if (
      !doctor ||
      doctor.role !== 'optometrist' ||
      !doctor.isActive ||
      !doctor.branches.some((b) => b.branchId === branchId)
    ) {
      throw companyFieldError(
        'optometristId',
        'Choose an active optometrist of this branch.',
      );
    }
  }
}
