import { UnprocessableEntityException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';

// Kept free of imports from exams/prescriptions so both can use it without a cycle.
const fieldError = (fields: Record<string, string>) =>
  new UnprocessableEntityException({
    error: {
      code: 'validation_failed',
      message: 'Please check the highlighted fields.',
      fields,
    },
  });

/**
 * The visit moves on by itself as the exam is filled in:
 *   checked_in → in_exam    when the first reading (typed numbers or a slip photo) is added
 *   in_exam    → exam_done  when the exam is finalized / its final prescription is saved
 *   in_exam    → checked_in when the draft exam is deleted (back to Waiting)
 * Staff then press Complete (only from exam_done).
 */
type Db = PrismaService | Prisma.TransactionClient;

/** Refraction numbers and visual acuity count as a reading; a complaint alone does not. */
const READING_FIELDS = [
  'odSphere',
  'odCylinder',
  'odAxis',
  'odAdd',
  'osSphere',
  'osCylinder',
  'osAxis',
  'osAdd',
  'pd',
  'odVa',
  'osVa',
] as const;

export const hasReading = (exam: object) => {
  const e = exam as Record<string, unknown>;
  return (
    Boolean(e.ocrImagePath) ||
    READING_FIELDS.some(
      (f) => e[f] !== null && e[f] !== undefined && e[f] !== '',
    )
  );
};

export async function markInExam(db: Db, appointmentId: string | null) {
  if (!appointmentId) return;
  await db.appointment.updateMany({
    where: { id: appointmentId, status: 'checked_in' },
    data: { status: 'in_exam' },
  });
}

/** The draft was deleted: the patient waits again and a new exam can be started. */
export async function markWaitingAgain(db: Db, appointmentId: string | null) {
  if (!appointmentId) return;
  await db.appointment.updateMany({
    where: { id: appointmentId, status: 'in_exam' },
    data: { status: 'checked_in' },
  });
}

export async function markExamDone(db: Db, appointmentId: string | null) {
  if (!appointmentId) return;
  await db.appointment.updateMany({
    where: { id: appointmentId, status: { in: ['checked_in', 'in_exam'] } },
    data: { status: 'exam_done' },
  });
}

/**
 * The optometrist responsible for an exam or named on a prescription:
 * an active optometrist, assigned to the branch when one is given.
 */
export async function assertOptometrist(
  db: Db,
  field: string,
  userId: string,
  branchId?: string,
) {
  const doctor = (await db.user.findUnique({
    where: { id: userId },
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
  const ok =
    doctor &&
    doctor.role === 'optometrist' &&
    doctor.isActive &&
    (!branchId || doctor.branches.some((b) => b.branchId === branchId));
  if (!ok) {
    throw fieldError({
      [field]: branchId
        ? 'Choose an active optometrist who works at this branch.'
        : 'Choose an active optometrist.',
    });
  }
}

/** Optometrists default to themselves; staff must name one. */
export function doctorFor(
  user: { id: string; role: string },
  given: string | null | undefined,
  field: string,
): string {
  if (given) return given;
  if (user.role === 'optometrist') return user.id;
  throw fieldError({ [field]: 'Choose the optometrist.' });
}
