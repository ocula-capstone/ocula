import { randomUUID } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { StorageService } from '../storage/storage.service.js';
import { OcrService, SlipReading } from './ocr.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { BranchAccessService } from '../branches/branch-access.service.js';
import { changesOf } from '../common/changes.js';
import { clinicDayRange, isValidDate } from '../common/clinic-time.js';
import { Page, pageArgs } from '../common/pagination.js';
import { axisErrors } from '../common/refraction.js';
import { patientCode } from '../patients/patients.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  fieldError,
  prescriptionSelect,
  PrescriptionRow,
  PrescriptionView,
  PrescriptionsService,
  RX_FIELDS,
  RxField,
  RxValues,
  rxValuesOf,
  sphereErrors,
  toPrescriptionView,
} from '../prescriptions/prescriptions.service.js';
import {
  CreateExamDto,
  EXAM_IMAGE_MAX_BYTES,
  EXAM_IMAGE_TYPES,
  ExamImageUploadDto,
  ExamStatusName,
  ExamValuesDto,
  FinalizeExamDto,
  ListExamsQueryDto,
  SetExamImageDto,
  UpdateExamDto,
} from './exams.dto.js';
import {
  assertOptometrist,
  doctorFor,
  hasReading,
  markExamDone,
  markInExam,
  markWaitingAgain,
} from './visit-flow.js';

/** Upload URLs from Supabase last 2 hours; view URLs are kept short. */
const UPLOAD_URL_SECONDS = 2 * 60 * 60;
const VIEW_URL_SECONDS = 5 * 60;

const TEXT_FIELDS = [
  'chiefComplaint',
  'odVa',
  'osVa',
  'diagnosis',
  'recommendations',
] as const;
type TextField = (typeof TEXT_FIELDS)[number];
const VALUE_FIELDS = [...RX_FIELDS, ...TEXT_FIELDS] as const;

/** Visits an exam may be attached to. */
const EXAMINABLE = ['checked_in', 'completed'];

type PersonRef = { id: string; fullName: string };

export const examSelect = {
  id: true,
  status: true,
  source: true,
  examinedAt: true,
  appointmentId: true,
  patientId: true,
  branchId: true,
  optometristId: true,
  chiefComplaint: true,
  odSphere: true,
  odCylinder: true,
  odAxis: true,
  odAdd: true,
  odVa: true,
  osSphere: true,
  osCylinder: true,
  osAxis: true,
  osAdd: true,
  osVa: true,
  pd: true,
  diagnosis: true,
  recommendations: true,
  ocrImagePath: true,
  verifiedAt: true,
  createdAt: true,
  updatedAt: true,
  patient: { select: { id: true, patientNo: true, fullName: true } },
  branch: { select: { id: true, code: true, name: true } },
  optometrist: { select: { id: true, fullName: true } },
  verifiedBy: { select: { id: true, fullName: true } },
  createdBy: { select: { id: true, fullName: true } },
  updatedBy: { select: { id: true, fullName: true } },
} as const;

const examDetailSelect = {
  ...examSelect,
  ocrRaw: true,
  prescriptions: {
    select: prescriptionSelect,
    orderBy: { issuedAt: 'desc' },
  },
} as const;

export interface ExamRow extends Partial<Record<RxField, unknown>> {
  id: string;
  status: ExamStatusName;
  source: 'manual' | 'ocr';
  examinedAt: Date;
  appointmentId: string | null;
  patientId: string;
  branchId: string;
  optometristId: string;
  chiefComplaint: string | null;
  odVa: string | null;
  osVa: string | null;
  diagnosis: string | null;
  recommendations: string | null;
  ocrImagePath: string | null;
  ocrRaw?: unknown;
  verifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  patient: { id: string; patientNo: number; fullName: string };
  branch: { id: string; code: string; name: string };
  optometrist: { id: string; fullName: string };
  verifiedBy: { id: string; fullName: string } | null;
  createdBy: PersonRef | null;
  updatedBy: PersonRef | null;
  prescriptions?: PrescriptionRow[];
}

export interface ExamView extends RxValues {
  id: string;
  status: ExamStatusName;
  source: 'manual' | 'ocr';
  examinedAt: Date;
  appointmentId: string | null;
  patient: { id: string; code: string; fullName: string };
  branch: { id: string; code: string; name: string };
  optometrist: { id: string; fullName: string };
  chiefComplaint: string | null;
  odVa: string | null;
  osVa: string | null;
  diagnosis: string | null;
  recommendations: string | null;
  ocrImagePath: string | null;
  verifiedBy: { id: string; fullName: string } | null;
  verifiedAt: Date | null;
  /** Who typed it in, and who last edited it (with createdAt / updatedAt). */
  createdBy: PersonRef | null;
  updatedBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExamDetailView extends ExamView {
  ocrRaw: unknown;
  prescriptions: PrescriptionView[];
}

/** The patient's view: the clinical result only, no OCR data or internal ids. */
export interface MyExamView extends RxValues {
  id: string;
  examinedAt: Date;
  branch: { code: string; name: string };
  optometrist: string;
  chiefComplaint: string | null;
  odVa: string | null;
  osVa: string | null;
  diagnosis: string | null;
  recommendations: string | null;
}

export const toExamView = (e: ExamRow): ExamView => ({
  id: e.id,
  status: e.status,
  source: e.source,
  examinedAt: e.examinedAt,
  appointmentId: e.appointmentId,
  patient: {
    id: e.patient.id,
    code: patientCode(e.patient.patientNo),
    fullName: e.patient.fullName,
  },
  branch: e.branch,
  optometrist: e.optometrist,
  chiefComplaint: e.chiefComplaint,
  ...rxValuesOf(e),
  odVa: e.odVa,
  osVa: e.osVa,
  diagnosis: e.diagnosis,
  recommendations: e.recommendations,
  ocrImagePath: e.ocrImagePath,
  verifiedBy: e.verifiedBy,
  verifiedAt: e.verifiedAt,
  createdBy: e.createdBy,
  updatedBy: e.updatedBy,
  createdAt: e.createdAt,
  updatedAt: e.updatedAt,
});

/**
 * What a slip reading would fill in. Only empty fields are filled; cylinder and axis go in
 * together (and only when both are empty), so the axis rule always holds.
 */
function slipValues(
  reading: SlipReading,
  current: ExamRow,
): {
  changes: Partial<Record<RxField, number | null>>;
  found: Partial<Record<RxField, number | null>>;
  kept: RxField[];
} {
  const empty = (f: RxField) => current[f] === null || current[f] === undefined;
  const found: Partial<Record<RxField, number | null>> = {};
  const changes: Partial<Record<RxField, number | null>> = {};
  const kept: RxField[] = [];
  const offer = (fields: RxField[], values: (number | null)[]) => {
    if (values[0] === null) return;
    fields.forEach((f, i) => (found[f] = values[i]));
    if (fields.every(empty)) fields.forEach((f, i) => (changes[f] = values[i]));
    else kept.push(...fields.filter((f) => !empty(f)));
  };
  for (const eye of ['od', 'os'] as const) {
    const r = reading[eye];
    offer([`${eye}Sphere`], [r.sphere]);
    offer([`${eye}Cylinder`, `${eye}Axis`], [r.cylinder, r.axis]);
    offer([`${eye}Add`], [r.add]);
  }
  offer(['pd'], [reading.pd]);
  return { changes, found, kept };
}

const toDetailView = (e: ExamRow): ExamDetailView => ({
  ...toExamView(e),
  ocrRaw: e.ocrRaw ?? null,
  prescriptions: (e.prescriptions ?? []).map(toPrescriptionView),
});

const toMyView = (e: ExamRow): MyExamView => ({
  id: e.id,
  examinedAt: e.examinedAt,
  branch: { code: e.branch.code, name: e.branch.name },
  optometrist: e.optometrist.fullName,
  chiefComplaint: e.chiefComplaint,
  ...rxValuesOf(e),
  odVa: e.odVa,
  osVa: e.osVa,
  diagnosis: e.diagnosis,
  recommendations: e.recommendations,
});

const notFound = () =>
  new NotFoundException({
    error: { code: 'not_found', message: 'Exam not found.' },
  });

const noImage = () =>
  new NotFoundException({
    error: { code: 'no_image', message: 'This exam has no photo.' },
  });

const branchForbidden = () =>
  new ForbiddenException({
    error: {
      code: 'branch_forbidden',
      message: 'You can only change exams at your own branches.',
    },
  });

/** The DTO's clinical fields that were sent (undefined = unchanged), with '' stored as null. */
function sentValues(dto: ExamValuesDto): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of VALUE_FIELDS) {
    const v = dto[f];
    if (v === undefined) continue;
    out[f] = TEXT_FIELDS.includes(f as TextField) && v === '' ? null : v;
  }
  return out;
}

@Injectable()
export class ExamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: BranchAccessService,
    private readonly audit: AuditService,
    private readonly prescriptions: PrescriptionsService,
    private readonly storage: StorageService,
    private readonly ocr: OcrService,
  ) {}

  private readonly logger = new Logger('Exams');

  /** Final exams are shared; a draft is seen by the admin and the staff and optometrists of its branch. */
  private async canSee(
    e: { status: string; branchId: string },
    user: AuthUser,
  ) {
    return (
      e.status === 'final' ||
      user.role === 'admin' ||
      (await this.access.canAccess(user, e.branchId))
    );
  }

  async create(dto: CreateExamDto, user: AuthUser): Promise<ExamDetailView> {
    await this.access.assertAccess(user, dto.branchId);
    const optometristId = doctorFor(user, dto.optometristId, 'optometristId');
    await assertOptometrist(
      this.prisma,
      'optometristId',
      optometristId,
      dto.branchId,
    );
    const values = sentValues(dto);
    const axis = axisErrors(values);
    if (Object.keys(axis).length) throw fieldError(axis);

    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true },
    });
    if (!patient)
      throw fieldError({ patientId: 'This patient does not exist.' });
    if (dto.appointmentId) await this.checkAppointment(dto);

    const row = (await this.prisma.eyeExam.create({
      data: {
        patientId: dto.patientId,
        branchId: dto.branchId,
        appointmentId: dto.appointmentId ?? null,
        optometristId,
        createdById: user.id,
        updatedById: user.id,
        status: 'draft',
        source: 'manual',
        ...values,
      },
      select: examDetailSelect,
    })) as ExamRow;
    await markInExam(this.prisma, row.appointmentId);
    await this.audit.log({
      userId: user.id,
      action: 'exam.create',
      entity: 'eye_exam',
      entityId: row.id,
      data: { patientId: row.patientId, branchId: row.branchId },
    });
    return toDetailView(row);
  }

  private async checkAppointment(dto: CreateExamDto): Promise<void> {
    const appt = await this.prisma.appointment.findUnique({
      where: { id: dto.appointmentId },
      select: { id: true, patientId: true, branchId: true, status: true },
    });
    if (
      !appt ||
      appt.patientId !== dto.patientId ||
      appt.branchId !== dto.branchId
    ) {
      throw fieldError({
        appointmentId: 'This visit is not for this patient at this branch.',
      });
    }
    // Checked first: starting the exam moves the visit to in_exam.
    const existing = await this.prisma.eyeExam.findUnique({
      where: { appointmentId: appt.id },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        error: {
          code: 'appointment_has_exam',
          message: 'This visit already has an exam.',
        },
      });
    }
    if (!EXAMINABLE.includes(appt.status)) {
      throw new ConflictException({
        error: {
          code: 'invalid_status',
          message: 'Check the patient in before starting the exam.',
        },
      });
    }
  }

  async update(
    id: string,
    dto: UpdateExamDto,
    user: AuthUser,
  ): Promise<ExamDetailView> {
    const found = await this.findVisible(id, user);
    if (
      found.status === 'final' &&
      (user.role === 'optometrist' || user.role === 'admin')
    )
      return this.updateFinal(found, dto, user);
    // The admin only corrects final exams; drafts belong to the branch's staff and doctors.
    if (user.role === 'admin') {
      throw new ForbiddenException({
        error: {
          code: 'forbidden',
          message: 'The admin can only correct final exams.',
        },
      });
    }
    const current = await this.assertEditableDraft(found, user);
    const changes = sentValues(dto);
    const axis = axisErrors({ ...rxValuesOf(current), ...changes });
    if (Object.keys(axis).length) throw fieldError(axis);

    const row = (await this.prisma.eyeExam.update({
      where: { id },
      data: { ...changes, updatedById: user.id },
      select: examDetailSelect,
    })) as ExamRow;
    if (hasReading(row)) await markInExam(this.prisma, row.appointmentId);
    await this.audit.log({
      userId: user.id,
      action: 'exam.update',
      entity: 'eye_exam',
      entityId: id,
      data: { fields: Object.keys(changes) },
    });
    return toDetailView(row);
  }

  /**
   * Correct a mistake on a final exam (optometrists at its branch, and the admin). It stays
   * final, the visit does not move, and its prescriptions keep their own numbers.
   */
  private async updateFinal(
    current: ExamRow,
    dto: UpdateExamDto,
    user: AuthUser,
  ): Promise<ExamDetailView> {
    if (!(await this.access.canAccess(user, current.branchId)))
      throw branchForbidden();
    const sent = sentValues(dto);
    const values = { ...rxValuesOf(current), ...sent };
    const fields = { ...sphereErrors(values), ...axisErrors(values) };
    if (Object.keys(fields).length) throw fieldError(fields);

    const before = toExamView(current);
    const changes = changesOf(
      before,
      { ...before, ...(sent as Partial<ExamView>) },
      VALUE_FIELDS,
    );
    if (Object.keys(changes).length === 0) return this.get(current.id, user);

    const row = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const updated = (await tx.eyeExam.update({
          where: { id: current.id },
          data: { ...sent, updatedById: user.id },
          select: examDetailSelect,
        })) as ExamRow;
        await this.audit.logInTransaction(tx, {
          userId: user.id,
          action: 'exam.update',
          entity: 'eye_exam',
          entityId: current.id,
          data: changes,
        });
        return updated;
      },
    );
    return toDetailView(row);
  }

  /** Deletes a draft. Its visit goes back to checked_in (Waiting) in the same transaction. */
  async remove(id: string, user: AuthUser): Promise<void> {
    const current = await this.editableDraft(id, user);
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.eyeExam.delete({ where: { id } });
      await markWaitingAgain(tx, current.appointmentId);
    });
    if (current.ocrImagePath) await this.removeFile(current.ocrImagePath);
    await this.audit.log({
      userId: user.id,
      action: 'exam.delete',
      entity: 'eye_exam',
      entityId: id,
      data: { patientId: current.patientId },
    });
  }

  // ── Paper-record photo (signed URLs, the file never passes through the API) ──

  /** Step 1: a one-time URL the app PUTs the photo to. */
  async imageUploadUrl(id: string, dto: ExamImageUploadDto, user: AuthUser) {
    await this.editableDraft(id, user);
    const path = `exams/${id}/${randomUUID()}.${EXAM_IMAGE_TYPES[dto.contentType]}`;
    const signed = await this.storage.createUploadUrl(path);
    return {
      path,
      uploadUrl: signed.uploadUrl,
      token: signed.token,
      contentType: dto.contentType,
      maxBytes: EXAM_IMAGE_MAX_BYTES,
      expiresIn: UPLOAD_URL_SECONDS,
    };
  }

  /** Step 2: after the upload, attach the file to the exam (replacing any old photo). */
  async setImage(
    id: string,
    dto: SetExamImageDto,
    user: AuthUser,
  ): Promise<ExamDetailView> {
    const current = await this.editableDraft(id, user);
    const pattern = new RegExp(
      `^exams/${id}/[0-9a-f-]{36}\\.(${Object.values(EXAM_IMAGE_TYPES).join('|')})$`,
    );
    if (!pattern.test(dto.path)) {
      throw fieldError({ path: 'Use the path from the upload URL step.' });
    }
    const stored = await this.storage.stat(dto.path);
    if (!stored) {
      throw fieldError({ path: 'The photo has not been uploaded yet.' });
    }
    if (
      stored.size > EXAM_IMAGE_MAX_BYTES ||
      !Object.keys(EXAM_IMAGE_TYPES).includes(stored.mimetype)
    ) {
      await this.removeFile(dto.path);
      throw fieldError({
        path: 'Use a JPEG, PNG or WebP photo of at most 10 MB.',
      });
    }

    const row = (await this.prisma.eyeExam.update({
      where: { id },
      data: { ocrImagePath: dto.path, updatedById: user.id },
      select: examDetailSelect,
    })) as ExamRow;
    await markInExam(this.prisma, row.appointmentId);
    if (current.ocrImagePath && current.ocrImagePath !== dto.path) {
      await this.removeFile(current.ocrImagePath);
    }
    await this.audit.log({
      userId: user.id,
      action: 'exam.image_set',
      entity: 'eye_exam',
      entityId: id,
      data: { size: stored.size, mimetype: stored.mimetype },
    });
    return toDetailView(row);
  }

  async removeImage(id: string, user: AuthUser): Promise<void> {
    const current = await this.editableDraft(id, user);
    if (!current.ocrImagePath) throw noImage();
    await this.prisma.eyeExam.update({
      where: { id },
      data: { ocrImagePath: null, updatedById: user.id },
      select: { id: true },
    });
    await this.removeFile(current.ocrImagePath);
    await this.audit.log({
      userId: user.id,
      action: 'exam.image_remove',
      entity: 'eye_exam',
      entityId: id,
    });
  }

  /** A short-lived link to view the photo. Same visibility as GET /exams/:id. */
  async imageUrl(id: string, user: AuthUser) {
    const exam = await this.get(id, user);
    if (!exam.ocrImagePath) throw noImage();
    return {
      url: await this.storage.createDownloadUrl(
        exam.ocrImagePath,
        VIEW_URL_SECONDS,
      ),
      expiresIn: VIEW_URL_SECONDS,
    };
  }

  /**
   * Reads the attached slip photo and fills the readings it found. Never overwrites a value
   * already typed; cylinder and axis are filled together. Saves the raw reading in ocrRaw.
   */
  async readSlip(id: string, user: AuthUser): Promise<ExamDetailView> {
    const current = await this.editableDraft(id, user);
    if (!current.ocrImagePath)
      throw new UnprocessableEntityException({
        error: {
          code: 'no_image',
          message: 'Attach a photo of the slip first.',
        },
      });
    const file = await this.storage.download(current.ocrImagePath);
    const reading = await this.ocr.readSlip(file.bytes, file.mimetype);

    const fill = slipValues(reading, current);
    if (reading.text.trim() === '' && Object.keys(fill.found).length === 0)
      throw new UnprocessableEntityException({
        error: {
          code: 'ocr_failed',
          message:
            'No readings could be found on this photo. Retake it straight and sharp, or type the numbers.',
        },
      });

    const row = (await this.prisma.eyeExam.update({
      where: { id },
      data: {
        ...fill.changes,
        source: 'ocr',
        ocrRaw: {
          provider: reading.provider,
          model: reading.model,
          readAt: new Date().toISOString(),
          device: reading.device,
          text: reading.text,
          od: reading.od,
          os: reading.os,
          pd: reading.pd,
          filled: Object.keys(fill.changes),
          kept: fill.kept,
        } as unknown as Prisma.InputJsonValue,
        updatedById: user.id,
      },
      select: examDetailSelect,
    })) as ExamRow;
    if (hasReading(row)) await markInExam(this.prisma, row.appointmentId);
    await this.audit.log({
      userId: user.id,
      action: 'exam.ocr',
      entity: 'eye_exam',
      entityId: id,
      data: { filled: Object.keys(fill.changes), kept: fill.kept },
    });
    return toDetailView(row);
  }

  /** Cleanup never blocks the action: a leftover file is only logged. */
  private async removeFile(path: string): Promise<void> {
    try {
      await this.storage.remove([path]);
    } catch {
      this.logger.warn(`Could not delete stored file for an exam: ${path}`);
    }
  }

  /** Sign the exam. Optionally issue the prescription in the same transaction. */
  async finalize(
    id: string,
    dto: FinalizeExamDto,
    user: AuthUser,
  ): Promise<ExamDetailView> {
    const current = await this.editableDraft(id, user);
    const values = rxValuesOf(current);
    const fields = { ...sphereErrors(values), ...axisErrors(values) };
    if (Object.keys(fields).length) throw fieldError(fields);

    // The optometrist who signs it: the one named, else the optometrist doing it, else the exam's.
    const signer =
      dto.prescribedById ??
      (user.role === 'optometrist' ? user.id : current.optometristId);
    await assertOptometrist(
      this.prisma,
      'prescribedById',
      signer,
      current.branchId,
    );
    const rxData = dto.createPrescription
      ? this.prescriptions.dataFromExam(current, dto, user.id, signer)
      : undefined;

    const rx = await this.prisma.$transaction(
      async (tx: Prisma.TransactionClient) => {
        await tx.eyeExam.update({
          where: { id },
          data: {
            status: 'final',
            verifiedById: signer,
            verifiedAt: new Date(),
            updatedById: user.id,
          },
          select: { id: true },
        });
        await markExamDone(tx, current.appointmentId);
        return rxData
          ? ((await tx.prescription.create({
              data: rxData,
              select: { id: true, examId: true },
            })) as { id: string; examId: string | null })
          : undefined;
      },
    );

    await this.audit.log({
      userId: user.id,
      action: 'exam.finalize',
      entity: 'eye_exam',
      entityId: id,
      data: { prescriptionId: rx?.id ?? null },
    });
    if (rx) await this.prescriptions.logCreate(rx, user);
    return this.get(id, user);
  }

  async list(
    query: ListExamsQueryDto,
    user: AuthUser,
  ): Promise<Page<ExamView>> {
    const range = this.dateRange(query);
    const where = {
      ...(query.patientId ? { patientId: query.patientId } : {}),
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.optometristId ? { optometristId: query.optometristId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(range ? { examinedAt: range } : {}),
      ...(await this.visibleDrafts(user)),
    };
    const [rows, total] = await Promise.all([
      this.prisma.eyeExam.findMany({
        where,
        select: examSelect,
        orderBy: { examinedAt: 'desc' },
        ...pageArgs(query),
      }),
      this.prisma.eyeExam.count({ where }),
    ]);
    return {
      items: (rows as ExamRow[]).map(toExamView),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(id: string, user: AuthUser): Promise<ExamDetailView> {
    const row = (await this.prisma.eyeExam.findUnique({
      where: { id },
      select: examDetailSelect,
    })) as ExamRow | null;
    if (!row || !(await this.canSee(row, user))) throw notFound();
    return toDetailView(row);
  }

  /** The logged-in patient's final exams, newest first. No patient file → empty list. */
  async mine(user: AuthUser): Promise<MyExamView[]> {
    const patient = await this.prisma.patient.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!patient) return [];
    const rows = (await this.prisma.eyeExam.findMany({
      where: { patientId: patient.id, status: 'final' },
      select: examSelect,
      orderBy: { examinedAt: 'desc' },
    })) as ExamRow[];
    return rows.map(toMyView);
  }

  /** Non-admins see every final exam, and drafts from their own branches. */
  private async visibleDrafts(user: AuthUser) {
    const allowed = await this.access.allowedBranchIds(user);
    if (allowed === null) return {};
    return {
      OR: [
        { status: 'final' as const },
        { status: 'draft' as const, branchId: { in: allowed } },
      ],
    };
  }

  /** A draft that this staff member or optometrist may change (it is at one of their branches). */
  private async editableDraft(id: string, user: AuthUser): Promise<ExamRow> {
    return this.assertEditableDraft(await this.findVisible(id, user), user);
  }

  private async findVisible(id: string, user: AuthUser): Promise<ExamRow> {
    const row = (await this.prisma.eyeExam.findUnique({
      where: { id },
      select: examSelect,
    })) as ExamRow | null;
    if (!row || !(await this.canSee(row, user))) throw notFound();
    return row;
  }

  private async assertEditableDraft(
    row: ExamRow,
    user: AuthUser,
  ): Promise<ExamRow> {
    if (row.status !== 'draft') {
      throw new ConflictException({
        error: {
          code: 'exam_final',
          message:
            'This exam is final. Only an optometrist or the admin can correct it.',
        },
      });
    }
    if (!(await this.access.canAccess(user, row.branchId)))
      throw branchForbidden();
    return row;
  }

  private dateRange(
    query: ListExamsQueryDto,
  ): { gte: Date; lt: Date } | undefined {
    for (const [field, value] of [
      ['from', query.from],
      ['to', query.to],
    ] as const) {
      if (value && !isValidDate(value))
        throw fieldError({ [field]: 'Enter a real date.' });
    }
    if (!query.from && !query.to) return undefined;
    return {
      gte: query.from ? clinicDayRange(query.from).start : new Date(0),
      lt: query.to ? clinicDayRange(query.to).end : new Date(8.64e15),
    };
  }
}
