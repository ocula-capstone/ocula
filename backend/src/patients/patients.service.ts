import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import {
  CompaniesService,
  companyFieldError,
  type CompanyRef,
} from '../companies/companies.service.js';
import { TokenService } from '../auth/token.service.js';
import {
  emailTaken,
  phoneTaken,
  rethrowUserConflict,
} from '../common/conflicts.js';
import {
  addDays,
  clinicDateOf,
  clinicDayRange,
  fromDateColumn,
  pastDateColumn,
} from '../common/clinic-time.js';
import { decimalToNumber } from '../common/decimal.js';
import { phoneSearchDigits } from '../common/phone.js';
import { consentData } from '../common/privacy.js';
import { Page, pageArgs } from '../common/pagination.js';
import { hashPassword } from '../common/password.js';
import { temporaryPassword } from '../common/temporary-password.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { definedFields } from '../settings/settings.service.js';
import {
  CreatePatientDto,
  GivePortalAccessDto,
  ListPatientsQueryDto,
  UpdateMyPatientDto,
  UpdatePatientDto,
} from './patients.dto.js';

export interface PatientView {
  id: string;
  patientNo: number;
  /** patientNo for display, e.g. "P-000123". */
  code: string;
  fullName: string;
  phone: string | null;
  birthDate: string | null; // YYYY-MM-DD
  sex: 'male' | 'female' | null;
  address: string | null;
  occupation: string | null;
  /** Employer, for company field work. */
  company: CompanyRef | null;
  /** company.name, kept for screens that still show plain text. */
  companyName: string | null;
  notes: string | null;
  homeBranch: { id: string; code: string; name: string } | null;
  /** Agreed to the Data Privacy Notice; recordedBy is empty when they agreed online. */
  consent: {
    at: Date;
    version: string;
    recordedBy: { id: string; fullName: string } | null;
  } | null;
  /** The portal login, or null for a file without one. */
  account: {
    id: string;
    email: string | null;
    phone: string | null;
    isActive: boolean;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

/** The patient list adds visit and money figures to each file. */
export interface PatientListItem extends PatientView {
  /** Start of the latest visit they checked in for, or null. */
  lastVisit: Date | null;
  visitCount: number;
  /** Still owed on confirmed orders (PHP). */
  balance: number;
  /** Manila day of the next open checkup recall, or null. */
  nextRecall: string | null;
}

export interface PatientStats {
  lastVisit: Date | null;
  visitCount: number;
  balance: number;
  nextRecall: string | null;
}

const NO_STATS: PatientStats = {
  lastVisit: null,
  visitCount: 0,
  balance: 0,
  nextRecall: null,
};

/** A visit counts once the patient checked in. */
const VISITED = ['checked_in', 'in_exam', 'exam_done', 'completed'] as const;
const cents = (v: unknown) => Math.round((decimalToNumber(v) ?? 0) * 100);

const patientSelect = {
  id: true,
  patientNo: true,
  fullName: true,
  phone: true,
  birthDate: true,
  sex: true,
  address: true,
  occupation: true,
  company: { select: { id: true, name: true } },
  notes: true,
  createdAt: true,
  updatedAt: true,
  homeBranch: { select: { id: true, code: true, name: true } },
  user: { select: { id: true, email: true, phone: true, isActive: true } },
  consentAt: true,
  consentVersion: true,
  consentRecordedBy: { select: { id: true, fullName: true } },
} as const;

type PatientRow = Omit<
  PatientView,
  'code' | 'birthDate' | 'account' | 'sex' | 'consent' | 'companyName'
> & {
  consentAt: Date | null;
  consentVersion: string | null;
  consentRecordedBy: { id: string; fullName: string } | null;
  sex: string | null;
  birthDate: Date | null;
  user: PatientView['account'];
};

export const patientCode = (n: number) => `P-${String(n).padStart(6, '0')}`;

const withStats = (
  view: PatientView,
  stats: Map<string, PatientStats>,
): PatientListItem => ({
  ...view,
  ...(stats.get(view.id) ?? NO_STATS),
});

const toView = (p: PatientRow): PatientView => ({
  id: p.id,
  patientNo: p.patientNo,
  code: patientCode(p.patientNo),
  fullName: p.fullName,
  phone: p.phone,
  birthDate: p.birthDate ? p.birthDate.toISOString().slice(0, 10) : null,
  sex: (p.sex as PatientView['sex']) ?? null,
  address: p.address,
  occupation: p.occupation,
  company: p.company ? { id: p.company.id, name: p.company.name } : null,
  companyName: p.company?.name ?? null,
  notes: p.notes,
  homeBranch: p.homeBranch,
  consent: p.consentAt
    ? {
        at: p.consentAt,
        version: p.consentVersion ?? '',
        recordedBy: p.consentRecordedBy,
      }
    : null,
  account: p.user,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
});

const notFound = () =>
  new NotFoundException({
    error: { code: 'not_found', message: 'Patient not found.' },
  });

const fieldError = (field: string, message: string) =>
  new UnprocessableEntityException({
    error: {
      code: 'validation_failed',
      message: 'Please check the highlighted fields.',
      fields: { [field]: message },
    },
  });

/** "1985-07-02" → a Date at UTC midnight; throws a field error if it isn't in the past. */
function toBirthDate(
  value: string | null | undefined,
): Date | null | undefined {
  if (value === undefined || value === null) return value;
  const date = pastDateColumn(value);
  if (!date) throw fieldError('birthDate', 'Enter a date in the past.');
  return date;
}

/**
 * Patient files. Shared by both branches.
 * A file may exist without a login (walk-ins, field work, children); "give portal access" adds one.
 */
@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly companies: CompaniesService,
  ) {}

  async list(query: ListPatientsQueryDto): Promise<Page<PatientListItem>> {
    // Older screens filter by the typed name: an unknown company matches nobody.
    const byName = query.companyName
      ? ((await this.companies.byName(query.companyName))?.id ?? null)
      : undefined;
    const where: Prisma.PatientWhereInput = {
      ...(query.homeBranchId?.length
        ? { homeBranchId: { in: query.homeBranchId } }
        : {}),
      ...(query.hasAccount === true ? { userId: { not: null } } : {}),
      ...(query.hasAccount === false ? { userId: null } : {}),
      ...(query.hasCompany === true ? { companyId: { not: null } } : {}),
      ...(query.hasCompany === false ? { companyId: null } : {}),
      ...(byName !== undefined ? { companyId: byName ?? NO_MATCH } : {}),
      ...(query.companyId ? { companyId: query.companyId } : {}),
      ...(query.search ? { OR: searchConditions(query.search) } : {}),
    };
    const page = (items: PatientListItem[], total: number) => ({
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    });

    const needsStats =
      query.lastVisit !== undefined ||
      (query.status?.length ?? 0) > 0 ||
      query.sort === 'recent' ||
      query.sort === 'balance' ||
      query.sort === 'next_recall';
    if (!needsStats) {
      const [rows, total] = await Promise.all([
        this.prisma.patient.findMany({
          where,
          select: patientSelect,
          orderBy: { fullName: 'asc' },
          ...pageArgs(query),
        }),
        this.prisma.patient.count({ where }),
      ]);
      const views = (rows as PatientRow[]).map(toView);
      const stats = await this.stats(views.map((v) => v.id));
      return page(
        views.map((v) => withStats(v, stats)),
        total,
      );
    }

    // Filtering or sorting by visits or balance: work it out over all matching files, then page.
    const rows = (await this.prisma.patient.findMany({
      where,
      select: patientSelect,
      orderBy: { fullName: 'asc' },
    })) as PatientRow[];
    const stats = await this.stats(rows.map((r) => r.id));
    let items = rows.map(toView).map((v) => withStats(v, stats));
    if (query.lastVisit) {
      const daysBack = { today: 0, '7d': 6, '30d': 29 }[query.lastVisit];
      const since = clinicDayRange(
        addDays(clinicDateOf(new Date()), -daysBack),
      ).start;
      items = items.filter((p) => p.lastVisit !== null && p.lastVisit >= since);
    }
    const today = clinicDateOf(new Date());
    const wanted = new Set(query.status ?? []);
    if (wanted.size > 0)
      items = items.filter(
        (p) =>
          (wanted.has('has_balance') && p.balance > 0) ||
          (wanted.has('overdue_recall') &&
            p.nextRecall !== null &&
            p.nextRecall < today) ||
          (wanted.has('due_today') && p.nextRecall === today),
      );
    if (query.sort === 'recent') {
      items.sort(
        (a, b) =>
          (b.lastVisit?.getTime() ?? -Infinity) -
            (a.lastVisit?.getTime() ?? -Infinity) ||
          a.fullName.localeCompare(b.fullName),
      );
    } else if (query.sort === 'balance') {
      items.sort(
        (a, b) => b.balance - a.balance || a.fullName.localeCompare(b.fullName),
      );
    } else if (query.sort === 'next_recall') {
      items.sort(
        (a, b) =>
          (a.nextRecall ?? '9999-12-31').localeCompare(
            b.nextRecall ?? '9999-12-31',
          ) || a.fullName.localeCompare(b.fullName),
      );
    }
    const { skip, take } = pageArgs(query);
    return page(items.slice(skip, skip + take), items.length);
  }

  /** Last visit, visit count, balance and next recall for each patient. */
  async stats(ids: string[]): Promise<Map<string, PatientStats>> {
    const map = new Map<string, PatientStats>(
      ids.map((id) => [id, { ...NO_STATS }]),
    );
    if (ids.length === 0) return map;
    const [visits, orders, recalls] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { patientId: { in: ids }, status: { in: [...VISITED] } },
        select: { patientId: true, startsAt: true },
      }) as Promise<{ patientId: string; startsAt: Date }[]>,
      this.prisma.order.findMany({
        where: { patientId: { in: ids }, status: 'confirmed' },
        select: {
          patientId: true,
          total: true,
          payments: { select: { amount: true } },
        },
      }) as Promise<
        { patientId: string; total: unknown; payments: { amount: unknown }[] }[]
      >,
      this.prisma.recall.findMany({
        where: {
          patientId: { in: ids },
          status: { in: ['pending', 'notified'] },
        },
        select: { patientId: true, dueDate: true },
      }) as Promise<{ patientId: string; dueDate: Date }[]>,
    ]);
    for (const r of recalls) {
      const s = map.get(r.patientId)!;
      const due = fromDateColumn(r.dueDate);
      if (!s.nextRecall || due < s.nextRecall) s.nextRecall = due;
    }
    for (const v of visits) {
      const s = map.get(v.patientId)!;
      s.visitCount += 1;
      if (!s.lastVisit || v.startsAt > s.lastVisit) s.lastVisit = v.startsAt;
    }
    const owed = new Map<string, number>();
    for (const o of orders) {
      const left =
        cents(o.total) -
        o.payments.reduce((sum, p) => sum + cents(p.amount), 0);
      owed.set(o.patientId, (owed.get(o.patientId) ?? 0) + Math.max(left, 0));
    }
    for (const [id, c] of owed) map.get(id)!.balance = c / 100;
    return map;
  }

  async get(id: string): Promise<PatientView> {
    return toView(await this.find(id));
  }

  /** Path B: staff open a file at the counter or on site. No login is created. */
  async create(dto: CreatePatientDto, actorId: string): Promise<PatientView> {
    if (dto.homeBranchId) await this.assertBranchExists(dto.homeBranchId);
    const { privacyConsent, companyId, companyName, ...rest } = dto;
    const fields = definedFields(rest);
    const company = await this.companyLink({ companyId, companyName }, actorId);
    const row = (await this.prisma.patient.create({
      data: {
        ...fields,
        ...company,
        fullName: dto.fullName,
        birthDate: toBirthDate(dto.birthDate) ?? null,
        ...(privacyConsent ? consentData(actorId) : {}),
      },
      select: patientSelect,
    })) as PatientRow;
    const view = toView(row);
    await this.audit.log({
      userId: actorId,
      action: 'patient.create',
      entity: 'patient',
      entityId: view.id,
      data: { code: view.code, fullName: view.fullName },
    });
    return view;
  }

  async update(
    id: string,
    dto: UpdatePatientDto,
    actorId: string,
  ): Promise<PatientView> {
    const before = toView(await this.find(id));
    if (dto.homeBranchId) await this.assertBranchExists(dto.homeBranchId);
    const { companyId, companyName, ...rest } = dto;
    const fields = definedFields(rest);
    const company = await this.companyLink({ companyId, companyName }, actorId);
    const birthDate = toBirthDate(dto.birthDate);

    const row = (await this.prisma.patient.update({
      where: { id },
      data: {
        ...fields,
        ...company,
        ...(birthDate !== undefined ? { birthDate } : {}),
      },
      select: patientSelect,
    })) as PatientRow;
    const after = toView(row);

    // The login shows the same name as the file.
    if (after.account && dto.fullName && dto.fullName !== before.fullName) {
      await this.prisma.user.update({
        where: { id: after.account.id },
        data: { fullName: dto.fullName },
      });
    }

    const changes = diff(before, after);
    if (Object.keys(changes).length) {
      await this.audit.log({
        userId: actorId,
        action: 'patient.update',
        entity: 'patient',
        entityId: id,
        data: changes,
      });
    }
    return after;
  }

  /**
   * Path B, later: creates the patient's login with a one-time temporary password.
   * The login phone defaults to the file's contact number.
   */
  async givePortalAccess(
    id: string,
    dto: GivePortalAccessDto,
    actorId: string,
  ): Promise<{ patient: PatientView; temporaryPassword: string }> {
    const patient = toView(await this.find(id));
    if (patient.account) {
      throw new ConflictException({
        error: {
          code: 'already_has_account',
          message:
            'This patient already has a portal login. Use reset password instead.',
        },
      });
    }
    const phone = dto.phone ?? patient.phone;
    if (!phone) {
      throw fieldError(
        'phone',
        'Enter the mobile number the patient will log in with.',
      );
    }
    if (
      await this.prisma.user.findUnique({
        where: { phone },
        select: { id: true },
      })
    ) {
      throw phoneTaken();
    }
    if (
      dto.email &&
      (await this.prisma.user.findUnique({
        where: { email: dto.email },
        select: { id: true },
      }))
    ) {
      throw emailTaken();
    }

    const password = temporaryPassword();
    try {
      await this.prisma.user.create({
        data: {
          phone,
          email: dto.email ?? null,
          fullName: patient.fullName,
          role: 'patient',
          passwordHash: await hashPassword(password),
          mustChangePassword: true,
          patient: { connect: { id } },
        },
        select: { id: true },
      });
    } catch (error) {
      rethrowUserConflict(error);
    }

    if (!patient.phone) {
      await this.prisma.patient.update({ where: { id }, data: { phone } });
    }
    const view = toView(await this.find(id));
    await this.audit.log({
      userId: actorId,
      action: 'patient.portal_access',
      entity: 'patient',
      entityId: id,
      data: { phone, email: dto.email ?? null },
    });
    return { patient: view, temporaryPassword: password };
  }

  /** Staff reset, e.g. after checking the patient by phone call. Logs the patient out everywhere. */
  async resetPassword(
    id: string,
    actorId: string,
  ): Promise<{ temporaryPassword: string }> {
    const patient = toView(await this.find(id));
    if (!patient.account) {
      throw new ConflictException({
        error: {
          code: 'no_account',
          message:
            'This patient has no portal login yet. Use give portal access instead.',
        },
      });
    }
    const password = temporaryPassword();
    await this.prisma.user.update({
      where: { id: patient.account.id },
      data: {
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
      },
    });
    await this.tokens.revokeAllForUser(patient.account.id);
    await this.audit.log({
      userId: actorId,
      action: 'patient.reset_password',
      entity: 'patient',
      entityId: id,
    });
    return { temporaryPassword: password };
  }

  /** Staff record that the patient agreed to the Data Privacy Notice (e.g. on the paper form). */
  async recordConsent(id: string, actorId: string): Promise<PatientView> {
    await this.find(id);
    const row = (await this.prisma.patient.update({
      where: { id },
      data: consentData(actorId),
      select: patientSelect,
    })) as PatientRow;
    const view = toView(row);
    await this.audit.log({
      userId: actorId,
      action: 'patient.consent',
      entity: 'patient',
      entityId: id,
      data: { version: view.consent?.version ?? null },
    });
    return view;
  }

  // ── The patient's own file ──────────────────────────────────

  /** Staff notes stay internal: the patient's own view never includes them. */
  async getMine(userId: string): Promise<PatientView> {
    return { ...toView(await this.findByUser(userId)), notes: null };
  }

  async updateMine(
    userId: string,
    dto: UpdateMyPatientDto,
  ): Promise<PatientView> {
    const before = toView(await this.findByUser(userId));
    const { companyId, companyName, ...rest } = dto;
    const company = await this.companyLink({ companyId, companyName }, null);
    const row = (await this.prisma.patient.update({
      where: { id: before.id },
      data: { ...definedFields(rest), ...company },
      select: patientSelect,
    })) as PatientRow;
    const after = { ...toView(row), notes: null };
    const changes = diff({ ...before, notes: null }, after);
    if (Object.keys(changes).length) {
      await this.audit.log({
        userId,
        action: 'patient.update_self',
        entity: 'patient',
        entityId: before.id,
        data: changes,
      });
    }
    return after;
  }

  private async find(id: string): Promise<PatientRow> {
    const row = (await this.prisma.patient.findUnique({
      where: { id },
      select: patientSelect,
    })) as PatientRow | null;
    if (!row) throw notFound();
    return row;
  }

  private async findByUser(userId: string): Promise<PatientRow> {
    const row = (await this.prisma.patient.findUnique({
      where: { userId },
      select: patientSelect,
    })) as PatientRow | null;
    if (!row) {
      throw new ForbiddenException({
        error: {
          code: 'forbidden',
          message: 'Only patients have a patient file.',
        },
      });
    }
    return row;
  }

  /**
   * The company link from a form: companyId (from the company search) wins; a typed
   * companyName is matched to the list. Staff (actorId set) add a missing company on the
   * spot; a patient is asked to let the staff add it. null or "" clears the link.
   */
  private async companyLink(
    input: { companyId?: string | null; companyName?: string | null },
    actorId: string | null,
  ): Promise<{ companyId?: string | null; companyName?: string | null }> {
    // company_name (legacy column) always follows the link, for code that still reads it.
    const link = (c: CompanyRef | null) => ({
      companyId: c?.id ?? null,
      companyName: c?.name ?? null,
    });
    if (input.companyId !== undefined) {
      if (input.companyId === null) return link(null);
      return link(await this.companies.ref(input.companyId));
    }
    if (input.companyName === undefined) return {};
    if (input.companyName === null) return link(null);
    if (actorId) {
      return link(
        await this.companies.byNameOrCreate(input.companyName, actorId),
      );
    }
    const found = await this.companies.byName(input.companyName);
    if (!found) {
      throw companyFieldError(
        'companyName',
        'Your company is not on our list yet. Ask the clinic staff to add it.',
      );
    }
    return link(found);
  }

  private async assertBranchExists(id: string): Promise<void> {
    const found = await this.prisma.branch.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!found) throw fieldError('homeBranchId', 'This branch does not exist.');
  }
}

/** Search by name, phone, email or patient number. */
function searchConditions(raw: string): Prisma.PatientWhereInput[] {
  const text = raw.trim();
  const conditions: Prisma.PatientWhereInput[] = [
    { fullName: { contains: text, mode: 'insensitive' } },
    { user: { email: { contains: text, mode: 'insensitive' } } },
  ];
  const phone = phoneSearchDigits(text);
  if (phone) conditions.push({ phone: { contains: phone } });
  const no = /^(?:p-?)?0*(\d{1,9})$/i.exec(text);
  if (no) conditions.push({ patientNo: Number(no[1]) });
  return conditions;
}

const AUDITED = [
  'fullName',
  'phone',
  'birthDate',
  'sex',
  'address',
  'occupation',
  'companyName',
  'notes',
] as const;

/** A companyId no company has: "match nobody" for an unknown company name. */
const NO_MATCH = '00000000-0000-0000-0000-000000000000';

function diff(
  before: PatientView,
  after: PatientView,
): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of AUDITED) {
    if (before[key] !== after[key])
      out[key] = { from: before[key], to: after[key] };
  }
  if (before.homeBranch?.id !== after.homeBranch?.id) {
    out.homeBranch = {
      from: before.homeBranch?.code ?? null,
      to: after.homeBranch?.code ?? null,
    };
  }
  return out;
}
