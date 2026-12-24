import { Injectable } from '@nestjs/common';
import {
  appointmentSelect,
  AppointmentRow,
  AppointmentView,
  toAppointmentView,
} from '../appointments/appointments.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import { clinicDateOf } from '../common/clinic-time.js';
import {
  examSelect,
  ExamRow,
  ExamView,
  toExamView,
} from '../exams/exams.service.js';
import {
  orderSelect,
  OrderRow,
  OrderView,
  toOrderView,
} from '../orders/orders.service.js';
import {
  prescriptionSelect,
  PrescriptionRow,
  PrescriptionView,
  toPrescriptionView,
} from '../prescriptions/prescriptions.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  recallSelect,
  RecallRow,
  RecallView,
  toRecallView,
} from '../recalls/recalls.service.js';
import { PatientsService, PatientView } from './patients.service.js';

/** Each section shows at most this many items, newest first. */
export const HISTORY_LIMIT = 100;

export interface PatientHistory {
  patient: PatientView;
  summary: {
    /** Visits they checked in for. */
    visitCount: number;
    lastVisit: Date | null;
    /** Still owed on confirmed orders (PHP). Null for optometrists (no access to money). */
    balance: number | null;
    /** Manila day of the next open checkup recall. */
    nextRecall: string | null;
    /** When the latest final exam was done. */
    lastExamAt: Date | null;
    /** The newest prescription that has not expired, or null. */
    currentPrescriptionId: string | null;
  };
  /** Every appointment, any status (cancelled and no-show too). */
  visits: AppointmentView[];
  /** Final exams, plus drafts at the user's own branches. */
  exams: ExamView[];
  prescriptions: PrescriptionView[];
  /** Orders with their payments and job order. Null for optometrists. */
  orders: OrderView[] | null;
  recalls: RecallView[];
}

/**
 * One call for the patient profile page. Patient files are shared by both branches,
 * so the history covers both; each item says which branch it is from.
 */
@Injectable()
export class PatientHistoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly patients: PatientsService,
    private readonly access: BranchAccessService,
    private readonly audit: AuditService,
  ) {}

  async get(id: string, user: AuthUser): Promise<PatientHistory> {
    const patient = await this.patients.get(id); // 404 if missing
    const seesMoney = user.role === 'admin' || user.role === 'staff';
    const allowed = await this.access.allowedBranchIds(user);
    const examWhere =
      allowed === null
        ? { patientId: id }
        : {
            patientId: id,
            OR: [
              { status: 'final' as const },
              { status: 'draft' as const, branchId: { in: allowed } },
            ],
          };
    const newest = { take: HISTORY_LIMIT };

    const [visits, exams, prescriptions, orders, recalls, stats] =
      await Promise.all([
        this.prisma.appointment.findMany({
          where: { patientId: id },
          select: appointmentSelect,
          orderBy: { startsAt: 'desc' },
          ...newest,
        }) as Promise<AppointmentRow[]>,
        this.prisma.eyeExam.findMany({
          where: examWhere,
          select: examSelect,
          orderBy: { examinedAt: 'desc' },
          ...newest,
        }) as Promise<ExamRow[]>,
        this.prisma.prescription.findMany({
          where: { patientId: id },
          select: prescriptionSelect,
          orderBy: { issuedAt: 'desc' },
          ...newest,
        }) as Promise<PrescriptionRow[]>,
        seesMoney
          ? (this.prisma.order.findMany({
              where: { patientId: id },
              select: orderSelect,
              orderBy: { createdAt: 'desc' },
              ...newest,
            }) as Promise<OrderRow[]>)
          : Promise.resolve(null),
        this.prisma.recall.findMany({
          where: { patientId: id },
          select: recallSelect,
          orderBy: { dueDate: 'desc' },
          ...newest,
        }) as Promise<RecallRow[]>,
        this.patients.stats([id]),
      ]);

    // Data Privacy Act: who opened whose record. No record contents in the entry.
    await this.audit.log({
      userId: user.id,
      action: 'patient.view',
      entity: 'patient',
      entityId: id,
    });

    const s = stats.get(id)!;
    const rxViews = prescriptions.map(toPrescriptionView);
    const today = clinicDateOf(new Date());
    return {
      patient,
      summary: {
        visitCount: s.visitCount,
        lastVisit: s.lastVisit,
        balance: seesMoney ? s.balance : null,
        nextRecall: s.nextRecall,
        lastExamAt: exams.find((e) => e.status === 'final')?.examinedAt ?? null,
        currentPrescriptionId: rxViews.find((r) => !r.isExpired)?.id ?? null,
      },
      visits: visits.map((a) => toAppointmentView(a)),
      exams: exams.map(toExamView),
      prescriptions: rxViews,
      orders: orders ? orders.map(toOrderView) : null,
      recalls: recalls.map((r) => toRecallView(r, today)),
    };
  }
}
