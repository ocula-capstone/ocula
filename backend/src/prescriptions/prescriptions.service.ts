import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { changesOf } from '../common/changes.js';
import {
  addMonths,
  clinicDateOf,
  fromDateColumn,
  isValidDate,
  toDateColumn,
} from '../common/clinic-time.js';
import { decimalToNumber } from '../common/decimal.js';
import { Page, pageArgs } from '../common/pagination.js';
import { axisErrors } from '../common/refraction.js';
import type { Prisma } from '../generated/prisma/client.js';
import { patientCode } from '../patients/patients.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  assertOptometrist,
  doctorFor,
  markExamDone,
} from '../exams/visit-flow.js';
import {
  CreatePrescriptionDto,
  ListPrescriptionsQueryDto,
  PrescriptionTypeName,
  RxOptionsDto,
  UpdatePrescriptionDto,
} from './prescriptions.dto.js';

export const RX_FIELDS = [
  'odSphere',
  'odCylinder',
  'odAxis',
  'odAdd',
  'osSphere',
  'osCylinder',
  'osAxis',
  'osAdd',
  'pd',
] as const;
export type RxField = (typeof RX_FIELDS)[number];
export type RxValues = Record<RxField, number | null>;

export const fieldError = (fields: Record<string, string>) =>
  new UnprocessableEntityException({
    error: {
      code: 'validation_failed',
      message: 'Please check the highlighted fields.',
      fields,
    },
  });

/** The values of a row as plain numbers (Decimals become numbers, empty becomes null). */
export function rxValuesOf(row: Partial<Record<RxField, unknown>>): RxValues {
  return Object.fromEntries(
    RX_FIELDS.map((f) => [f, decimalToNumber(row[f])]),
  ) as RxValues;
}

/** Both spheres are needed before an exam is final or a prescription is issued. */
export function sphereErrors(values: {
  odSphere?: number | null;
  osSphere?: number | null;
}): Record<string, string> {
  const fields: Record<string, string> = {};
  if (values.odSphere === null || values.odSphere === undefined)
    fields.odSphere = 'Enter the sphere for the right eye (OD).';
  if (values.osSphere === null || values.osSphere === undefined)
    fields.osSphere = 'Enter the sphere for the left eye (OS).';
  return fields;
}

/** One year after the exam's Manila date (29 Feb → 28 Feb). */
export function defaultExpiry(examinedAt: Date): string {
  return addMonths(clinicDateOf(examinedAt), 12);
}

export function checkExpiry(expiresAt?: string | null): void {
  if (expiresAt && !isValidDate(expiresAt))
    throw fieldError({ expiresAt: 'Enter a real date.' });
}

export interface PrescriptionView extends RxValues {
  id: string;
  type: PrescriptionTypeName;
  examId: string | null;
  patient: { id: string; code: string; fullName: string };
  /** Who typed it in (issuedAt is when). */
  issuedBy: { id: string; fullName: string } | null;
  /** The optometrist named on it. Null for some outside prescriptions. */
  prescribedBy: { id: string; fullName: string } | null;
  notes: string | null;
  issuedAt: Date;
  expiresAt: string | null;
  isExpired: boolean;
}

export const prescriptionSelect = {
  id: true,
  type: true,
  examId: true,
  patientId: true,
  odSphere: true,
  odCylinder: true,
  odAxis: true,
  odAdd: true,
  osSphere: true,
  osCylinder: true,
  osAxis: true,
  osAdd: true,
  pd: true,
  notes: true,
  issuedAt: true,
  expiresAt: true,
  patient: { select: { id: true, patientNo: true, fullName: true } },
  issuedBy: { select: { id: true, fullName: true } },
  prescribedBy: { select: { id: true, fullName: true } },
} as const;

export interface PrescriptionRow extends Partial<Record<RxField, unknown>> {
  id: string;
  type: PrescriptionTypeName;
  examId: string | null;
  patientId: string;
  notes: string | null;
  issuedAt: Date;
  expiresAt: Date | null;
  patient: { id: string; patientNo: number; fullName: string };
  issuedBy: { id: string; fullName: string } | null;
  prescribedBy: { id: string; fullName: string } | null;
}

export function toPrescriptionView(row: PrescriptionRow): PrescriptionView {
  const expiresAt = row.expiresAt ? fromDateColumn(row.expiresAt) : null;
  return {
    id: row.id,
    type: row.type,
    examId: row.examId,
    patient: {
      id: row.patient.id,
      code: patientCode(row.patient.patientNo),
      fullName: row.patient.fullName,
    },
    issuedBy: row.issuedBy,
    prescribedBy: row.prescribedBy,
    ...rxValuesOf(row),
    notes: row.notes,
    issuedAt: row.issuedAt,
    expiresAt,
    isExpired: expiresAt !== null && expiresAt < clinicDateOf(new Date()),
  };
}

/** What a patient sees: notes are instructions for them; no staff ids. */
export type MyPrescriptionView = Omit<
  PrescriptionView,
  'patient' | 'issuedBy' | 'prescribedBy'
> & { prescribedBy: string | null };

const toMyView = (row: PrescriptionRow): MyPrescriptionView => {
  const {
    patient: _patient,
    issuedBy: _issuedBy,
    prescribedBy,
    ...rest
  } = toPrescriptionView(row);
  return { ...rest, prescribedBy: prescribedBy?.fullName ?? null };
};

export interface ExamForRx extends Partial<Record<RxField, unknown>> {
  id: string;
  patientId: string;
  branchId: string;
  status: string;
  appointmentId: string | null;
  examinedAt: Date;
}

const notFound = (what = 'Prescription') =>
  new NotFoundException({
    error: { code: 'not_found', message: `${what} not found.` },
  });

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: BranchAccessService,
  ) {}

  /** Create data for an exam's prescription. Numbers default to the exam's reading. */
  dataFromExam(
    exam: ExamForRx,
    options: RxOptionsDto,
    userId: string,
    prescribedById: string,
    values: RxValues = rxValuesOf(exam),
  ): Prisma.PrescriptionUncheckedCreateInput {
    checkExpiry(options.expiresAt);
    return {
      patientId: exam.patientId,
      examId: exam.id,
      issuedById: userId,
      prescribedById,
      type: options.type ?? 'spectacles',
      ...values,
      notes: options.notes ?? null,
      expiresAt: toDateColumn(
        options.expiresAt ?? defaultExpiry(exam.examinedAt),
      ),
    };
  }

  async logCreate(rx: { id: string; examId: string | null }, user: AuthUser) {
    await this.audit.log({
      userId: user.id,
      action: 'prescription.create',
      entity: 'prescription',
      entityId: rx.id,
      data: { examId: rx.examId },
    });
  }

  async create(
    dto: CreatePrescriptionDto,
    user: AuthUser,
  ): Promise<PrescriptionView> {
    const row = dto.examId
      ? await this.fromExam(dto, user)
      : await this.outside(dto, user);
    await this.logCreate(row, user);
    return toPrescriptionView(row);
  }

  /**
   * The final prescription for an exam. Saving it finalizes a draft exam and moves the
   * visit to exam_done, in one transaction.
   */
  private async fromExam(dto: CreatePrescriptionDto, user: AuthUser) {
    const exam = (await this.prisma.eyeExam.findUnique({
      where: { id: dto.examId },
    })) as (ExamForRx & { status: string }) | null;
    // A draft from another branch stays hidden, like on GET /exams/:id.
    const visible =
      exam &&
      (exam.status === 'final' ||
        user.role === 'admin' ||
        (await this.access.canAccess(user, exam.branchId)));
    if (!exam || !visible) throw notFound('Exam');
    if (dto.patientId && dto.patientId !== exam.patientId) {
      throw fieldError({ patientId: 'This exam is for another patient.' });
    }
    await this.access.assertAccess(user, exam.branchId);

    // Final numbers sent with the request win; otherwise copy the exam's reading.
    const sent = RX_FIELDS.some((f) => dto[f] !== undefined && dto[f] !== null);
    const values: RxValues = sent
      ? (Object.fromEntries(
          RX_FIELDS.map((f) => [f, dto[f] ?? null]),
        ) as RxValues)
      : rxValuesOf(exam);
    const fields = { ...sphereErrors(values), ...axisErrors(values) };
    if (Object.keys(fields).length) throw fieldError(fields);

    const doctor = doctorFor(user, dto.prescribedById, 'prescribedById');
    await assertOptometrist(
      this.prisma,
      'prescribedById',
      doctor,
      exam.branchId,
    );
    const data = this.dataFromExam(exam, dto, user.id, doctor, values);
    const wasDraft = exam.status === 'draft';

    const row = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        if (wasDraft) {
          await tx.eyeExam.update({
            where: { id: exam.id },
            data: {
              status: 'final',
              verifiedById: doctor,
              verifiedAt: new Date(),
              updatedById: user.id,
            },
            select: { id: true },
          });
        }
        await markExamDone(tx, exam.appointmentId);
        return (await tx.prescription.create({
          data,
          select: prescriptionSelect,
        })) as PrescriptionRow;
      },
    );
    if (wasDraft) {
      await this.audit.log({
        userId: user.id,
        action: 'exam.finalize',
        entity: 'eye_exam',
        entityId: exam.id,
        data: { prescriptionId: row.id },
      });
    }
    return row;
  }

  /** A prescription the patient brought in from another clinic. */
  private async outside(
    dto: CreatePrescriptionDto,
    user: AuthUser,
  ): Promise<PrescriptionRow> {
    const required: Record<string, string> = {};
    if (!dto.patientId)
      required.patientId = 'Choose the patient, or give an examId.';
    if (!dto.type) required.type = 'Choose spectacles or contact_lens.';
    const fields = { ...required, ...sphereErrors(dto), ...axisErrors(dto) };
    if (Object.keys(fields).length) throw fieldError(fields);
    checkExpiry(dto.expiresAt);
    if (dto.prescribedById) {
      await assertOptometrist(
        this.prisma,
        'prescribedById',
        dto.prescribedById,
      );
    }

    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true },
    });
    if (!patient)
      throw fieldError({ patientId: 'This patient does not exist.' });

    return (await this.prisma.prescription.create({
      data: {
        patientId: patient.id,
        examId: null,
        issuedById: user.id,
        prescribedById: dto.prescribedById ?? null,
        type: dto.type,
        ...Object.fromEntries(RX_FIELDS.map((f) => [f, dto[f] ?? null])),
        notes: dto.notes ?? null,
        expiresAt: dto.expiresAt ? toDateColumn(dto.expiresAt) : null,
      },
      select: prescriptionSelect,
    })) as PrescriptionRow;
  }

  /**
   * Correct a mistake (optometrists and the admin). A prescription from an exam can only be
   * changed by a doctor of that exam's branch; an outside one by any doctor.
   */
  async update(
    id: string,
    dto: UpdatePrescriptionDto,
    user: AuthUser,
  ): Promise<PrescriptionView> {
    const current = (await this.prisma.prescription.findUnique({
      where: { id },
      select: prescriptionSelect,
    })) as PrescriptionRow | null;
    if (!current) throw notFound();
    let branchId: string | undefined;
    if (current.examId) {
      const exam = await this.prisma.eyeExam.findUnique({
        where: { id: current.examId },
        select: { branchId: true },
      });
      branchId = exam?.branchId;
      if (branchId) await this.access.assertAccess(user, branchId);
    }

    const values = rxValuesOf(current);
    for (const f of RX_FIELDS) {
      const v = dto[f];
      if (v !== undefined) values[f] = v;
    }
    const fields = { ...sphereErrors(values), ...axisErrors(values) };
    if (Object.keys(fields).length) throw fieldError(fields);
    checkExpiry(dto.expiresAt);
    // Checked only when it changes: the original doctor may have left the clinic since.
    if (dto.prescribedById && dto.prescribedById !== current.prescribedBy?.id) {
      await assertOptometrist(
        this.prisma,
        'prescribedById',
        dto.prescribedById,
        branchId,
      );
    }

    const row = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const updated = (await tx.prescription.update({
          where: { id },
          data: {
            ...values,
            type: dto.type,
            notes: dto.notes === '' ? null : dto.notes,
            expiresAt:
              typeof dto.expiresAt === 'string'
                ? toDateColumn(dto.expiresAt)
                : dto.expiresAt,
            prescribedById: dto.prescribedById,
          },
          select: prescriptionSelect,
        })) as PrescriptionRow;
        const before = toPrescriptionView(current);
        const after = toPrescriptionView(updated);
        const changes = changesOf(before, after, [
          ...RX_FIELDS,
          'type',
          'notes',
          'expiresAt',
        ]);
        if (before.prescribedBy?.id !== after.prescribedBy?.id) {
          changes.prescribedBy = {
            from: before.prescribedBy?.fullName ?? null,
            to: after.prescribedBy?.fullName ?? null,
          };
        }
        if (Object.keys(changes).length) {
          await this.audit.logInTransaction(tx, {
            userId: user.id,
            action: 'prescription.update',
            entity: 'prescription',
            entityId: id,
            data: changes,
          });
        }
        return updated;
      },
    );
    return toPrescriptionView(row);
  }

  async list(
    query: ListPrescriptionsQueryDto,
  ): Promise<Page<PrescriptionView>> {
    const where = {
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(query.examId ? { examId: query.examId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.prescription.findMany({
        where,
        select: prescriptionSelect,
        orderBy: { issuedAt: 'desc' },
        ...pageArgs(query),
      }),
      this.prisma.prescription.count({ where }),
    ]);
    return {
      items: (rows as PrescriptionRow[]).map(toPrescriptionView),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(id: string): Promise<PrescriptionView> {
    const row = (await this.prisma.prescription.findUnique({
      where: { id },
      select: prescriptionSelect,
    })) as PrescriptionRow | null;
    if (!row) throw notFound();
    return toPrescriptionView(row);
  }

  /** The logged-in patient's prescriptions, newest first. No patient file → empty list. */
  async mine(user: AuthUser): Promise<MyPrescriptionView[]> {
    const patient = await this.prisma.patient.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!patient) return [];
    const rows = (await this.prisma.prescription.findMany({
      where: { patientId: patient.id },
      select: prescriptionSelect,
      orderBy: { issuedAt: 'desc' },
    })) as PrescriptionRow[];
    return rows.map(toMyView);
  }
}
