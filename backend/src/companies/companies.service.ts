import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { Page, pageArgs } from '../common/pagination.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { cleanCompanyName, companyKey } from './company-name.js';
import { ListCompaniesQueryDto } from './companies.dto.js';

/** How a company appears on patients, appointments and search results. */
export interface CompanyRef {
  id: string;
  name: string;
}

export interface CompanyView extends CompanyRef {
  /** Patients linked to this company. */
  patientCount: number;
  createdBy: { id: string; fullName: string } | null;
  createdAt: Date;
  updatedAt: Date;
}

const companySelect = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, fullName: true } },
} as const;

type CompanyRow = Omit<CompanyView, 'patientCount'>;

const notFound = () =>
  new NotFoundException({
    error: { code: 'not_found', message: 'Company not found.' },
  });

export const companyFieldError = (field: string, message: string) =>
  new UnprocessableEntityException({
    error: {
      code: 'validation_failed',
      message: 'Please check the highlighted fields.',
      fields: { [field]: message },
    },
  });

const companyExists = (existing: CompanyRef) =>
  new ConflictException({
    error: {
      code: 'company_exists',
      message: `${existing.name} is already on the list.`,
      fields: { name: `${existing.name} is already on the list.` },
      existing,
    },
  });

/**
 * Companies (employers) for field work. Admin manages the list; staff may add a missing one
 * on site. Names that differ only in case, spaces or punctuation count as the same company.
 */
@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListCompaniesQueryDto): Promise<Page<CompanyView>> {
    const where: Prisma.CompanyWhereInput = query.search
      ? { name: { contains: query.search, mode: 'insensitive' } }
      : {};
    const page = (items: CompanyView[], total: number) => ({
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
    });

    if (query.sort === 'patients') {
      const rows = (await this.prisma.company.findMany({
        where,
        select: companySelect,
        orderBy: { name: 'asc' },
      })) as CompanyRow[];
      const counts = await this.patientCounts(rows.map((r) => r.id));
      const items = rows
        .map((r) => ({ ...r, patientCount: counts.get(r.id) ?? 0 }))
        .sort(
          (a, b) =>
            b.patientCount - a.patientCount || a.name.localeCompare(b.name),
        );
      const { skip, take } = pageArgs(query);
      return page(items.slice(skip, skip + take), items.length);
    }

    const [rows, total] = await Promise.all([
      this.prisma.company.findMany({
        where,
        select: companySelect,
        orderBy: { name: 'asc' },
        ...pageArgs(query),
      }) as Promise<CompanyRow[]>,
      this.prisma.company.count({ where }),
    ]);
    const counts = await this.patientCounts(rows.map((r) => r.id));
    return page(
      rows.map((r) => ({ ...r, patientCount: counts.get(r.id) ?? 0 })),
      total,
    );
  }

  async get(id: string): Promise<CompanyView> {
    const row = await this.find(id);
    const counts = await this.patientCounts([id]);
    return { ...row, patientCount: counts.get(id) ?? 0 };
  }

  /** Public sign-up search: up to 5 names containing the text, names starting with it first. */
  async search(text: string): Promise<CompanyRef[]> {
    const rows = (await this.prisma.company.findMany({
      where: { name: { contains: text, mode: 'insensitive' } },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
      take: 20,
    })) as CompanyRef[];
    const lower = text.toLowerCase();
    const starts = (c: CompanyRef) =>
      c.name.toLowerCase().startsWith(lower) ? 0 : 1;
    return rows
      .sort((a, b) => starts(a) - starts(b) || a.name.localeCompare(b.name))
      .slice(0, 5)
      .map((c) => ({ id: c.id, name: c.name }));
  }

  /** Admin, or staff on site. 409 company_exists (with `existing`) when it is already listed. */
  async create(rawName: string, actorId: string): Promise<CompanyView> {
    const name = cleanCompanyName(rawName);
    const nameKey = this.keyOf(name);
    const existing = await this.findByKey(nameKey);
    if (existing) throw companyExists(existing);
    let row: CompanyRow;
    try {
      row = (await this.prisma.company.create({
        data: { name, nameKey, createdById: actorId },
        select: companySelect,
      })) as CompanyRow;
    } catch (error) {
      // Two people adding the same company at once.
      const raced = await this.findByKey(nameKey);
      if (raced) throw companyExists(raced);
      throw error;
    }
    await this.audit.log({
      userId: actorId,
      action: 'company.create',
      entity: 'company',
      entityId: row.id,
      data: { name },
    });
    return { ...row, patientCount: 0 };
  }

  async rename(
    id: string,
    rawName: string,
    actorId: string,
  ): Promise<CompanyView> {
    const before = await this.find(id);
    const name = cleanCompanyName(rawName);
    const nameKey = this.keyOf(name);
    const other = await this.findByKey(nameKey);
    if (other && other.id !== id) throw companyExists(other);
    await this.prisma.$transaction([
      this.prisma.company.update({
        where: { id },
        data: { name, nameKey },
      }),
      // Legacy patients.company_name follows the company's name.
      this.prisma.patient.updateMany({
        where: { companyId: id },
        data: { companyName: name },
      }),
    ]);
    if (before.name !== name) {
      await this.audit.log({
        userId: actorId,
        action: 'company.rename',
        entity: 'company',
        entityId: id,
        data: { from: before.name, to: name },
      });
    }
    return this.get(id);
  }

  /** Admin: fold a duplicate into the company to keep. Its patients and field visits move over. */
  async merge(
    id: string,
    intoId: string,
    actorId: string,
  ): Promise<CompanyView> {
    if (id === intoId) {
      throw companyFieldError('intoId', 'Choose a different company to keep.');
    }
    const from = await this.find(id);
    const into = (await this.prisma.company.findUnique({
      where: { id: intoId },
      select: { id: true, name: true },
    })) as CompanyRef | null;
    if (!into)
      throw companyFieldError('intoId', 'This company does not exist.');

    const [patients] = (await this.prisma.$transaction([
      this.prisma.patient.updateMany({
        where: { companyId: id },
        data: { companyId: intoId, companyName: into.name },
      }),
      this.prisma.appointment.updateMany({
        where: { companyId: id },
        data: { companyId: intoId },
      }),
      this.prisma.company.delete({ where: { id } }),
    ])) as [{ count: number }, { count: number }, unknown];
    await this.audit.log({
      userId: actorId,
      action: 'company.merge',
      entity: 'company',
      entityId: intoId,
      data: {
        from: from.name,
        fromId: id,
        into: into.name,
        patients: patients.count,
      },
    });
    return this.get(intoId);
  }

  /** Admin: only a company with no patients and no field visits can be deleted. */
  async remove(id: string, actorId: string): Promise<void> {
    const company = await this.find(id);
    const [patients, visits] = await Promise.all([
      this.prisma.patient.count({ where: { companyId: id } }),
      this.prisma.appointment.count({ where: { companyId: id } }),
    ]);
    if (patients > 0 || visits > 0) {
      throw new ConflictException({
        error: {
          code: 'company_in_use',
          message:
            'This company has patients or field visits. Merge it into another company instead.',
        },
      });
    }
    await this.prisma.company.delete({ where: { id } });
    await this.audit.log({
      userId: actorId,
      action: 'company.delete',
      entity: 'company',
      entityId: id,
      data: { name: company.name },
    });
  }

  // ── For patients, sign-up and field work ────────────────────

  /** The company with this id, or a 422 on `field`. */
  async ref(id: string, field = 'companyId'): Promise<CompanyRef> {
    const row = (await this.prisma.company.findUnique({
      where: { id },
      select: { id: true, name: true },
    })) as CompanyRef | null;
    if (!row) throw companyFieldError(field, 'Choose a company from the list.');
    return { id: row.id, name: row.name };
  }

  /** The listed company with this name (ignoring case and punctuation), or null. */
  async byName(name: string): Promise<CompanyRef | null> {
    const key = companyKey(name);
    return key ? this.findByKey(key) : null;
  }

  /** Staff typing a name: the listed company, or a new one added on the spot. */
  async byNameOrCreate(name: string, actorId: string): Promise<CompanyRef> {
    const found = await this.byName(name);
    if (found) return found;
    try {
      const created = await this.create(name, actorId);
      return { id: created.id, name: created.name };
    } catch (error) {
      if (error instanceof ConflictException) {
        const raced = await this.byName(name);
        if (raced) return raced;
      }
      throw error;
    }
  }

  // ── Helpers ─────────────────────────────────────────────────

  private keyOf(name: string): string {
    const key = companyKey(name);
    if (!key) throw companyFieldError('name', 'Enter the company name.');
    return key;
  }

  private async findByKey(nameKey: string): Promise<CompanyRef | null> {
    const row = (await this.prisma.company.findUnique({
      where: { nameKey },
      select: { id: true, name: true },
    })) as CompanyRef | null;
    return row ? { id: row.id, name: row.name } : null;
  }

  private async find(id: string): Promise<CompanyRow> {
    const row = (await this.prisma.company.findUnique({
      where: { id },
      select: companySelect,
    })) as CompanyRow | null;
    if (!row) throw notFound();
    return row;
  }

  private async patientCounts(ids: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (ids.length === 0) return counts;
    const rows = (await this.prisma.patient.findMany({
      where: { companyId: { in: ids } },
      select: { companyId: true },
    })) as { companyId: string }[];
    for (const r of rows)
      counts.set(r.companyId, (counts.get(r.companyId) ?? 0) + 1);
    return counts;
  }
}
