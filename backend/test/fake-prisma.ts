import { randomUUID } from 'node:crypto';

/**
 * A small in-memory stand-in for PrismaService, covering only the queries the app uses so far.
 * Lets the e2e tests run the real controllers, guards and services without a database.
 * It ignores `select` (services map rows to their own response shapes) and supports the
 * `where` forms used in the code: equality, { in }, { not }, { contains, mode }, OR,
 * and users' `branches: { some: { branchId } }`.
 */
export interface UserRow {
  id: string;
  email: string | null;
  phone: string | null;
  passwordHash: string;
  fullName: string;
  role: 'admin' | 'staff' | 'optometrist' | 'patient';
  mustChangePassword: boolean;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

interface RefreshRow {
  id: string;
  userId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedBy: string | null;
  userAgent?: string;
}

interface ResetRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface LoginChallengeRow {
  id: string;
  userId: string;
  codeHash: string;
  attempts: number;
  sendCount: number;
  lastSentAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface TrustedDeviceRow {
  id: string;
  userId: string;
  tokenHash: string;
  userAgent: string | null;
  expiresAt: Date;
  lastUsedAt: Date | null;
  createdAt: Date;
}

export interface BranchRow {
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  onlineBookingEnabled: boolean;
  closingTime: string;
}

export interface AuditRow {
  id: string;
  userId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  data: unknown;
  createdAt: Date;
}

interface SettingsRow {
  id: string;
  recallIntervalMonths: number;
  recallWindowDays: number;
  travelMinutes: number;
  lowStockThreshold: number;
  forcePasswordChange: boolean;
  updatedById: string | null;
  updatedAt: Date;
}

type Where = Record<string, unknown>;

/** Like Prisma, fields set to undefined are left unchanged. */
const assignDefined = (row: object, data: object) =>
  Object.assign(
    row,
    Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)),
  );

const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !(v instanceof Date);

function matchValue(value: unknown, condition: unknown): boolean {
  if (!isObject(condition))
    return value instanceof Date && condition instanceof Date
      ? value.getTime() === condition.getTime()
      : value === condition;
  if ('in' in condition) return (condition.in as unknown[]).includes(value);
  if ('notIn' in condition)
    return !(condition.notIn as unknown[]).includes(value);
  if ('not' in condition) return value !== condition.not;
  if ('equals' in condition) {
    return condition.mode === 'insensitive'
      ? (typeof value === 'string' ? value : '').toLowerCase() ===
          String(condition.equals).toLowerCase()
      : value === condition.equals;
  }
  if ('startsWith' in condition) {
    return (
      typeof value === 'string' &&
      value.startsWith(String(condition.startsWith))
    );
  }
  if (
    'gte' in condition ||
    'lte' in condition ||
    'lt' in condition ||
    'gt' in condition
  ) {
    const v = value instanceof Date ? value.getTime() : Number(value);
    const t = (k: string) => {
      const x = condition[k];
      return x instanceof Date ? x.getTime() : (x as number | undefined);
    };
    const [gte, lte, lt, gt] = [t('gte'), t('lte'), t('lt'), t('gt')];
    return (
      (gte === undefined || v >= gte) &&
      (lte === undefined || v <= lte) &&
      (lt === undefined || v < lt) &&
      (gt === undefined || v > gt)
    );
  }
  if ('contains' in condition) {
    const needle = String(condition.contains);
    const hay = typeof value === 'string' ? value : '';
    return condition.mode === 'insensitive'
      ? hay.toLowerCase().includes(needle.toLowerCase())
      : hay.includes(needle);
  }
  return value === condition;
}

function makeMatcher(
  relations: Record<
    string,
    (row: Record<string, unknown>, cond: Where) => boolean
  > = {},
) {
  const matches = (row: object, where: Where = {}): boolean =>
    Object.entries(where).every(([key, condition]) => {
      if (key === 'OR')
        return (condition as Where[]).some((w) => matches(row, w));
      if (key === 'AND')
        return (condition as Where[]).every((w) => matches(row, w));
      if (key in relations)
        return relations[key](
          row as Record<string, unknown>,
          condition as Where,
        );
      return matchValue((row as Record<string, unknown>)[key], condition);
    });
  return matches;
}

function uniqueError(field: string) {
  return Object.assign(new Error('Unique constraint'), {
    name: 'PrismaClientKnownRequestError',
    code: 'P2002',
    meta: { target: [field] },
  });
}

export function createFakePrisma() {
  const users: UserRow[] = [];
  const refreshTokens: RefreshRow[] = [];
  const patients: (Record<string, unknown> & {
    id: string;
    userId: string | null;
  })[] = [];
  const rateLimits: {
    key: string;
    count: number;
    windowStart: Date;
    lockedUntil: Date | null;
  }[] = [];
  const passwordResetTokens: ResetRow[] = [];
  const loginChallenges: LoginChallengeRow[] = [];
  const trustedDevices: TrustedDeviceRow[] = [];
  const branches: BranchRow[] = [];
  const userBranches: { userId: string; branchId: string }[] = [];
  const auditLogs: AuditRow[] = [];
  const settings: SettingsRow[] = [];
  const defaultSettings = (): SettingsRow => ({
    id: 'default',
    recallIntervalMonths: 12,
    recallWindowDays: 30,
    travelMinutes: 30,
    lowStockThreshold: 3,
    forcePasswordChange: true,
    updatedById: null,
    updatedAt: new Date(),
  });

  const plain = makeMatcher();
  const userMatches = makeMatcher({
    branches: (row, cond) => {
      const some = (cond as { some?: { branchId?: string } }).some;
      return userBranches.some(
        (ub) => ub.userId === row.id && ub.branchId === some?.branchId,
      );
    },
  });

  /** A user row with its branches attached, like Prisma's nested select. */
  const withBranches = (u: UserRow) => ({
    ...u,
    branches: userBranches
      .filter((ub) => ub.userId === u.id)
      .map((ub) => ({
        branchId: ub.branchId,
        branch: branches.find((b) => b.id === ub.branchId)!,
      }))
      .sort((a, b) => a.branch.name.localeCompare(b.branch.name)),
  });

  const patientMatches = makeMatcher({
    user: (row, cond) => {
      const u = users.find((x) => x.id === row.userId);
      return Boolean(u && plain(u, cond));
    },
  });

  const companies: {
    id: string;
    name: string;
    nameKey: string;
    createdById: string | null;
    createdAt: Date;
    updatedAt: Date;
  }[] = [];
  const companyRef = (id: unknown) => {
    const c = companies.find((x) => x.id === id);
    return c ? { id: c.id, name: c.name } : null;
  };

  const withPatientRelations = (p: (typeof patients)[number]) => {
    const u = users.find((x) => x.id === p.userId);
    return {
      ...p,
      companyId: p.companyId ?? null,
      company: companyRef(p.companyId),
      homeBranch: (() => {
        const b = branches.find((x) => x.id === p.homeBranchId);
        return b ? { id: b.id, code: b.code, name: b.name } : null;
      })(),
      user: u
        ? { id: u.id, email: u.email, phone: u.phone, isActive: u.isActive }
        : null,
      consentAt: p.consentAt ?? null,
      consentVersion: p.consentVersion ?? null,
      consentRecordedBy: (() => {
        const r = users.find((x) => x.id === p.consentRecordedById);
        return r ? { id: r.id, fullName: r.fullName } : null;
      })(),
    };
  };

  const schedules: (Record<string, unknown> & {
    id: string;
    optometristId: string;
    branchId: string;
  })[] = [];
  const appointments: (Record<string, unknown> & {
    id: string;
    patientId: string;
    branchId: string;
    optometristId: string | null;
    startsAt: Date;
  })[] = [];

  const scheduleMatches = makeMatcher({
    optometrist: (row, cond) => {
      const u = users.find((x) => x.id === row.optometristId);
      return Boolean(u && plain(u, cond));
    },
  });

  const withScheduleRelations = (row: (typeof schedules)[number]) => {
    const u = users.find((x) => x.id === row.optometristId)!;
    const b = branches.find((x) => x.id === row.branchId)!;
    return {
      ...row,
      optometrist: { id: u.id, fullName: u.fullName },
      branch: { id: b.id, code: b.code, name: b.name },
    };
  };

  const withAppointmentRelations = (row: (typeof appointments)[number]) => {
    const b = branches.find((x) => x.id === row.branchId)!;
    const u = users.find((x) => x.id === row.optometristId);
    const p = patients.find((x) => x.id === row.patientId)!;
    return {
      ...row,
      branch: { id: b.id, code: b.code, name: b.name },
      optometrist: u ? { id: u.id, fullName: u.fullName } : null,
      companyId: row.companyId ?? null,
      company: companyRef(row.companyId),
      lastContactedAt: row.lastContactedAt ?? null,
      lastContactedBy: userRef(row.lastContactedById),
      patient: {
        id: p.id,
        patientNo: p.patientNo,
        fullName: p.fullName,
        phone: p.phone ?? null,
        userId: p.userId,
      },
    };
  };

  type Row = Record<string, unknown> & { id: string };
  const eyeExams: (Row & {
    patientId: string;
    branchId: string;
    optometristId: string;
    appointmentId: string | null;
    examinedAt: Date;
  })[] = [];
  const prescriptions: (Row & {
    patientId: string;
    examId: string | null;
    issuedById: string | null;
    issuedAt: Date;
  })[] = [];

  /** Newest first; on equal times the later insert wins (stable sort over a reversed copy). */
  const newestFirst = <T extends Row>(rows: T[], key: keyof T) =>
    [...rows]
      .reverse()
      .sort((a, b) => (b[key] as Date).getTime() - (a[key] as Date).getTime());

  const userRef = (id: unknown) => {
    const u = users.find((x) => x.id === id);
    return u ? { id: u.id, fullName: u.fullName } : null;
  };
  const patientRef = (id: unknown) => {
    const p = patients.find((x) => x.id === id)!;
    return {
      id: p.id,
      patientNo: p.patientNo,
      fullName: p.fullName,
      userId: p.userId,
    };
  };

  const withRxRelations = (r: (typeof prescriptions)[number]) => ({
    ...r,
    patient: patientRef(r.patientId),
    issuedBy: userRef(r.issuedById),
    prescribedBy: userRef(
      (r as { prescribedById?: string | null }).prescribedById ?? null,
    ),
  });

  const withExamRelations = (e: (typeof eyeExams)[number]) => {
    const b = branches.find((x) => x.id === e.branchId)!;
    return {
      ...e,
      patient: patientRef(e.patientId),
      branch: { id: b.id, code: b.code, name: b.name },
      optometrist: userRef(e.optometristId),
      verifiedBy: userRef(e.verifiedById),
      createdBy: userRef(
        (e as { createdById?: string | null }).createdById ?? null,
      ),
      updatedBy: userRef(
        (e as { updatedById?: string | null }).updatedById ?? null,
      ),
      prescriptions: newestFirst(
        prescriptions.filter((r) => r.examId === e.id),
        'issuedAt',
      ).map(withRxRelations),
    };
  };

  const products: (Row & { sku: string; name: string; category: string })[] =
    [];
  const inventoryItems: (Row & {
    productId: string;
    branchId: string;
    quantity: number;
    reorderLevel: number;
    updatedAt: Date;
  })[] = [];
  const stockMovements: (Row & {
    productId: string;
    branchId: string;
    createdById: string | null;
    createdAt: Date;
  })[] = [];

  const branchRef = (id: unknown) => {
    const b = branches.find((x) => x.id === id)!;
    return { id: b.id, code: b.code, name: b.name };
  };
  const productMatches = makeMatcher();
  const inventoryMatches = makeMatcher({
    product: (row, cond) => {
      const p = products.find((x) => x.id === row.productId);
      return Boolean(p && productMatches(p, cond));
    },
  });
  const withInventoryRelations = (r: (typeof inventoryItems)[number]) => ({
    ...r,
    product: { ...products.find((x) => x.id === r.productId)! },
    branch: branchRef(r.branchId),
  });
  /** Prisma's { increment } / { decrement } on number fields. */
  const applyNumberOps = (row: Record<string, unknown>, data: object) => {
    for (const [k, v] of Object.entries(data)) {
      if (isObject(v) && 'increment' in v)
        row[k] = (row[k] as number) + (v.increment as number);
      else if (isObject(v) && 'decrement' in v)
        row[k] = (row[k] as number) - (v.decrement as number);
      else if (v !== undefined) row[k] = v;
    }
  };
  const compoundKey = (where: Where) =>
    (where.productId_branchId as { productId: string; branchId: string }) ??
    where;
  const findInventory = (where: Where) => {
    const key = compoundKey(where);
    return inventoryItems.find(
      (r) => r.productId === key.productId && r.branchId === key.branchId,
    );
  };

  const orders: (Row & {
    orderNo: number;
    patientId: string;
    branchId: string;
    status: string;
    createdAt: Date;
  })[] = [];
  const orderItems: (Row & { orderId: string; productId: string | null })[] =
    [];
  const payments: (Row & {
    orderId: string;
    paidAt: Date;
    receivedById: string | null;
  })[] = [];
  const refunds: (Row & {
    orderId: string;
    refundedAt: Date;
    refundedById: string | null;
  })[] = [];
  const paymentMatches = makeMatcher({
    order: (row, cond) => {
      const o = orders.find((x) => x.id === row.orderId);
      return Boolean(o && makeMatcher()(o, cond));
    },
  });
  const eodReports: (Row & {
    branchId: string;
    reportDate: Date;
    generatedById: string | null;
  })[] = [];
  const withEodRelations = (e: (typeof eodReports)[number]) => ({
    ...e,
    branch: branchRef(e.branchId),
    generatedBy: userRef(e.generatedById),
    checkedAt: (e.checkedAt as Date | null | undefined) ?? null,
    checkedBy: userRef((e.checkedById as string | null | undefined) ?? null),
  });
  const jobOrders: (Row & {
    jobNo: number;
    orderId: string;
    branchId: string;
    status: string;
    createdAt: Date;
  })[] = [];
  let nextOrderNo = 1;
  let nextJobNo = 1;

  const withOrderRelations = (o: (typeof orders)[number]) => {
    const p = patients.find((x) => x.id === o.patientId)!;
    const job = jobOrders.find((j) => j.orderId === o.id);
    return {
      ...o,
      patient: {
        id: p.id,
        patientNo: p.patientNo,
        fullName: p.fullName,
        phone: p.phone ?? null,
        userId: p.userId,
      },
      branch: branchRef(o.branchId),
      createdBy: userRef(o.createdById),
      items: orderItems
        .filter((i) => i.orderId === o.id)
        .map((i) => {
          const pr = products.find((x) => x.id === i.productId);
          return {
            ...i,
            product: pr
              ? { id: pr.id, sku: pr.sku, name: pr.name, category: pr.category }
              : null,
          };
        }),
      payments: payments
        .filter((x) => x.orderId === o.id)
        .sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())
        .map((x) => ({ ...x, receivedBy: userRef(x.receivedById) })),
      refunds: refunds
        .filter((x) => x.orderId === o.id)
        .sort((a, b) => a.refundedAt.getTime() - b.refundedAt.getTime())
        .map((x) => ({ ...x, refundedBy: userRef(x.refundedById) })),
      jobOrder: job
        ? {
            ...job,
            lastContactedAt: job.lastContactedAt ?? null,
            lastContactedBy: userRef(job.lastContactedById),
          }
        : null,
    };
  };

  const notifications: (Row & {
    userId: string;
    readAt: Date | null;
    createdAt: Date;
  })[] = [];

  const scheduleChanges: (Row & {
    date: Date;
    branchId: string;
    optometristId: string;
    replacesId: string;
    movedAppointmentIds: string[];
  })[] = [];
  const withChangeRelations = (c: (typeof scheduleChanges)[number]) => ({
    ...c,
    branch: branchRef(c.branchId),
    optometrist: userRef(c.optometristId),
    replaces: userRef(c.replacesId),
  });

  const recalls: (Row & {
    patientId: string;
    branchId: string | null;
    dueDate: Date;
    status: string;
  })[] = [];
  const recallMatches = makeMatcher({
    patient: (row, cond) => {
      const p = patients.find((x) => x.id === row.patientId);
      return Boolean(p && makeMatcher()(p, cond));
    },
  });
  const withRecallRelations = (r: (typeof recalls)[number]) => {
    const p = patients.find((x) => x.id === r.patientId)!;
    return {
      ...r,
      patient: {
        id: p.id,
        patientNo: p.patientNo,
        fullName: p.fullName,
        phone: p.phone ?? null,
        userId: p.userId ?? null,
        user: p.userId
          ? { email: users.find((u) => u.id === p.userId)?.email ?? null }
          : null,
      },
      lastContactedBy: userRef((r.lastContactedById as string | null) ?? null),
      branch: r.branchId ? branchRef(r.branchId) : null,
    };
  };

  type NestedBranches = {
    deleteMany?: object;
    create?: { branchId: string }[];
  };
  const applyBranches = (userId: string, nested?: NestedBranches) => {
    if (!nested) return;
    if (nested.deleteMany) {
      for (let i = userBranches.length - 1; i >= 0; i--) {
        if (userBranches[i].userId === userId) userBranches.splice(i, 1);
      }
    }
    for (const { branchId } of nested.create ?? [])
      userBranches.push({ userId, branchId });
  };

  const fake = {
    users,
    refreshTokens,
    patients,
    passwordResetTokens,
    loginChallenges,
    trustedDevices,
    branches,
    userBranches,
    auditLogs,
    settings,

    /** Test helper: add a branch directly. */
    addBranch(
      row: Pick<BranchRow, 'id' | 'code' | 'name'> & Partial<BranchRow>,
    ) {
      const branch: BranchRow = {
        address: null,
        phone: null,
        onlineBookingEnabled: true,
        closingTime: '17:00',
        ...row,
      };
      branches.push(branch);
      return branch;
    },

    clinicSetting: {
      upsert: async ({ where }: { where: Where }) => {
        let row = settings.find((r) => plain(r, where));
        if (!row) {
          row = defaultSettings();
          settings.push(row);
        }
        return { ...row };
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Partial<SettingsRow>;
      }) => {
        const row = settings.find((r) => plain(r, where));
        if (!row) throw new Error('not found');
        assignDefined(row, { ...data, updatedAt: new Date() });
        return { ...row };
      },
    },

    auditLog: {
      create: async ({
        data,
      }: {
        data: Omit<AuditRow, 'id' | 'createdAt'>;
      }) => {
        const row: AuditRow = {
          id: randomUUID(),
          createdAt: new Date(),
          ...data,
          data: data.data ?? null,
        };
        auditLogs.push(row);
        return row;
      },
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        auditLogs
          .filter((a) => plain(a, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(skip, take === undefined ? undefined : skip + take)
          .map((a) => {
            const u = users.find((x) => x.id === a.userId);
            return {
              ...a,
              user: u
                ? {
                    id: u.id,
                    fullName: u.fullName,
                    email: u.email,
                    role: u.role,
                  }
                : null,
            };
          }),
      count: async ({ where }: { where?: Where } = {}) =>
        auditLogs.filter((a) => plain(a, where)).length,
    },
    $queryRaw: async () => [{ ok: 1 }],
    $disconnect: async () => undefined,
    // Array form runs the queries; callback form passes this fake as the transaction client.
    // (No rollback here: tests check that nothing is written before a failing step.)
    $transaction: async (
      arg: Promise<unknown>[] | ((tx: unknown) => Promise<unknown>),
    ): Promise<unknown> =>
      typeof arg === 'function' ? arg(fake) : Promise.all(arg),

    /** Test helper: add a user directly. */
    addUser(
      row: Partial<UserRow> & Pick<UserRow, 'email' | 'passwordHash' | 'role'>,
      branchIds: string[] = [],
    ) {
      const user: UserRow = {
        id: randomUUID(),
        fullName: row.email ?? 'Someone',
        phone: null,
        mustChangePassword: false,
        isActive: true,
        lastLoginAt: null,
        createdAt: new Date(),
        ...row,
      };
      users.push(user);
      branchIds.forEach((branchId) =>
        userBranches.push({ userId: user.id, branchId }),
      );
      return user;
    },

    branch: {
      findMany: async ({ where }: { where?: Where } = {}) =>
        branches
          .filter((b) => plain(b, where))
          .sort((a, b) => a.name.localeCompare(b.name)),
      findUnique: async ({ where }: { where: Where }) => {
        const b = branches.find((row) => plain(row, where));
        return b ? { ...b } : null;
      },
      count: async ({ where }: { where?: Where } = {}) =>
        branches.filter((b) => plain(b, where)).length,
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Partial<BranchRow>;
      }) => {
        const row = branches.find((b) => plain(b, where));
        if (!row) throw new Error('not found');
        assignDefined(row, data);
        return { ...row };
      },
    },

    user: {
      findUnique: async ({ where }: { where: Where }) => {
        const u = users.find((row) => userMatches(row, where));
        return u ? withBranches(u) : null;
      },
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        users
          .filter((u) => userMatches(u, where))
          .sort((a, b) => a.fullName.localeCompare(b.fullName))
          .slice(skip, take === undefined ? undefined : skip + take)
          .map(withBranches),
      count: async ({ where }: { where?: Where } = {}) =>
        users.filter((u) => userMatches(u, where)).length,
      create: async ({
        data,
      }: {
        data: Partial<UserRow> & {
          patient?: unknown;
          branches?: NestedBranches;
        };
      }) => {
        if (data.email && users.some((u) => u.email === data.email))
          throw uniqueError('email');
        if (data.phone && users.some((u) => u.phone === data.phone))
          throw uniqueError('phone');
        const { patient, branches: nested, ...rest } = data;
        const row = {
          id: randomUUID(),
          email: null,
          phone: null,
          mustChangePassword: false,
          isActive: true,
          lastLoginAt: null,
          createdAt: new Date(),
          ...rest,
        } as UserRow;
        users.push(row);
        if (patient) {
          const nested = patient as {
            create?: Record<string, unknown>;
            connect?: { id: string };
          };
          if (nested.connect) {
            const existing = patients.find((p) => p.id === nested.connect!.id);
            if (existing) existing.userId = row.id;
          } else {
            patients.push({
              id: randomUUID(),
              patientNo: patients.length + 1,
              ...nested.create,
              userId: row.id,
            });
          }
        }
        applyBranches(row.id, nested);
        return withBranches(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Partial<UserRow> & { branches?: NestedBranches };
      }) => {
        const row = users.find((u) => userMatches(u, where));
        if (!row) throw new Error('not found');
        const { branches: nested, ...rest } = data;
        if (
          rest.email &&
          users.some((u) => u.email === rest.email && u.id !== row.id)
        ) {
          throw uniqueError('email');
        }
        if (
          rest.phone &&
          users.some((u) => u.phone === rest.phone && u.id !== row.id)
        ) {
          throw uniqueError('phone');
        }
        assignDefined(row, rest);
        applyBranches(row.id, nested);
        return withBranches(row);
      },
    },

    patient: {
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        patients
          .filter((p) => patientMatches(p, where))
          .sort((a, b) => String(a.fullName).localeCompare(String(b.fullName)))
          .slice(skip, take === undefined ? undefined : skip + take)
          .map(withPatientRelations),
      count: async ({ where }: { where?: Where } = {}) =>
        patients.filter((p) => patientMatches(p, where)).length,
      findUnique: async ({ where }: { where: Where }) => {
        const p = patients.find((row) => plain(row, where));
        return p ? withPatientRelations(p) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          patientNo: patients.length + 1,
          userId: null,
          phone: null,
          birthDate: null,
          sex: null,
          address: null,
          occupation: null,
          companyId: null,
          companyName: null,
          homeBranchId: null,
          notes: null,
          consentAt: null,
          consentVersion: null,
          consentRecordedById: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        patients.push(row);
        return withPatientRelations(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const row = patients.find((p) => plain(p, where));
        if (!row) throw new Error('not found');
        assignDefined(row, { ...data, updatedAt: new Date() });
        return withPatientRelations(row);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const rows = patients.filter((p) => patientMatches(p, where));
        for (const r of rows)
          assignDefined(r, { ...data, updatedAt: new Date() });
        return { count: rows.length };
      },
    },

    companies,
    company: {
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      } = {}) =>
        companies
          .filter((c) => plain(c, where))
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(skip, take === undefined ? undefined : skip + take)
          .map((c) => ({ ...c, createdBy: userRef(c.createdById) })),
      count: async ({ where }: { where?: Where } = {}) =>
        companies.filter((c) => plain(c, where)).length,
      findUnique: async ({ where }: { where: Where }) => {
        const c = companies.find((x) => plain(x, where));
        return c ? { ...c, createdBy: userRef(c.createdById) } : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (companies.some((c) => c.nameKey === data.nameKey))
          throw uniqueError('name_key');
        const row = {
          id: randomUUID(),
          createdById: null,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        } as (typeof companies)[number];
        companies.push(row);
        return { ...row, createdBy: userRef(row.createdById) };
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const row = companies.find((c) => plain(c, where));
        if (!row) throw new Error('not found');
        if (
          data.nameKey &&
          companies.some((c) => c.nameKey === data.nameKey && c.id !== row.id)
        )
          throw uniqueError('name_key');
        assignDefined(row, { ...data, updatedAt: new Date() });
        return { ...row, createdBy: userRef(row.createdById) };
      },
      delete: async ({ where }: { where: Where }) => {
        const i = companies.findIndex((c) => plain(c, where));
        if (i < 0) throw new Error('not found');
        return companies.splice(i, 1)[0];
      },
    },

    schedules,
    appointments,

    userBranch: {
      findMany: async ({ where }: { where?: Where } = {}) =>
        userBranches.filter((ub) => plain(ub, where)),
    },

    optometristSchedule: {
      findMany: async ({ where }: { where?: Where } = {}) =>
        schedules
          .filter((r) => scheduleMatches(r, where))
          .sort(
            (a, b) =>
              Number(a.dayOfWeek) - Number(b.dayOfWeek) ||
              (a.startTime as Date).getTime() - (b.startTime as Date).getTime(),
          )
          .map(withScheduleRelations),
      findUnique: async ({ where }: { where: Where }) => {
        const r = schedules.find((x) => plain(x, where));
        return r ? withScheduleRelations(r) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          isActive: true,
          slotMinutes: 30,
          ...data,
        } as unknown as (typeof schedules)[number];
        schedules.push(row);
        return withScheduleRelations(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const r = schedules.find((x) => plain(x, where));
        if (!r) throw new Error('not found');
        assignDefined(r, data);
        return withScheduleRelations(r);
      },
      delete: async ({ where }: { where: Where }) => {
        const i = schedules.findIndex((x) => plain(x, where));
        if (i < 0) throw new Error('not found');
        return schedules.splice(i, 1)[0];
      },
      count: async ({ where }: { where?: Where } = {}) =>
        schedules.filter((r) => scheduleMatches(r, where)).length,
    },

    scheduleChanges,
    scheduleChange: {
      findMany: async ({ where }: { where?: Where } = {}) =>
        scheduleChanges
          .filter((c) => plain(c, where))
          .sort((a, b) => a.date.getTime() - b.date.getTime())
          .map(withChangeRelations),
      findFirst: async ({ where }: { where?: Where } = {}) => {
        const c = scheduleChanges.find((x) => plain(x, where));
        return c ? withChangeRelations(c) : null;
      },
      findUnique: async ({ where }: { where: Where }) => {
        const c = scheduleChanges.find((x) => plain(x, where));
        return c ? withChangeRelations(c) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          reason: null,
          movedAppointmentIds: [],
          createdById: null,
          createdAt: new Date(),
          ...data,
        } as unknown as (typeof scheduleChanges)[number];
        scheduleChanges.push(row);
        return withChangeRelations(row);
      },
      delete: async ({ where }: { where: Where }) => {
        const i = scheduleChanges.findIndex((x) => plain(x, where));
        if (i < 0) throw new Error('not found');
        return scheduleChanges.splice(i, 1)[0];
      },
    },

    appointment: {
      findMany: async ({
        where,
        skip = 0,
        take,
        orderBy,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
        orderBy?: { startsAt?: 'asc' | 'desc' };
      }) =>
        appointments
          .filter((r) => plain(r, where))
          .sort(
            (a, b) =>
              (a.startsAt.getTime() - b.startsAt.getTime()) *
              (orderBy?.startsAt === 'desc' ? -1 : 1),
          )
          .slice(skip, take === undefined ? undefined : skip + take)
          .map(withAppointmentRelations),
      count: async ({ where }: { where?: Where } = {}) =>
        appointments.filter((r) => plain(r, where)).length,
      findUnique: async ({ where }: { where: Where }) => {
        const r = appointments.find((x) => plain(x, where));
        return r ? withAppointmentRelations(r) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          optometristId: null,
          reason: null,
          notes: null,
          cancelReason: null,
          cancelledBy: null,
          cancelledAt: null,
          createdAt: new Date(),
          ...data,
        } as unknown as (typeof appointments)[number];
        appointments.push(row);
        return withAppointmentRelations(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const r = appointments.find((x) => plain(x, where));
        if (!r) throw new Error('not found');
        Object.assign(r, data);
        return withAppointmentRelations(r);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const rows = appointments.filter((x) => plain(x, where));
        for (const r of rows) Object.assign(r, data);
        return { count: rows.length };
      },
    },

    eyeExams,
    prescriptions,

    eyeExam: {
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        newestFirst(
          eyeExams.filter((e) => plain(e, where)),
          'examinedAt',
        )
          .slice(skip, take === undefined ? undefined : skip + take)
          .map(withExamRelations),
      count: async ({ where }: { where?: Where } = {}) =>
        eyeExams.filter((e) => plain(e, where)).length,
      findUnique: async ({ where }: { where: Where }) => {
        const e = eyeExams.find((x) => plain(x, where));
        return e ? withExamRelations(e) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (
          data.appointmentId &&
          eyeExams.some((e) => e.appointmentId === data.appointmentId)
        ) {
          throw uniqueError('appointment_id');
        }
        const now = new Date();
        const row = {
          id: randomUUID(),
          appointmentId: null,
          examinedAt: now,
          status: 'draft',
          source: 'manual',
          chiefComplaint: null,
          odSphere: null,
          odCylinder: null,
          odAxis: null,
          odAdd: null,
          odVa: null,
          osSphere: null,
          osCylinder: null,
          osAxis: null,
          osAdd: null,
          osVa: null,
          pd: null,
          diagnosis: null,
          recommendations: null,
          ocrImagePath: null,
          ocrRaw: null,
          verifiedById: null,
          verifiedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        } as unknown as (typeof eyeExams)[number];
        eyeExams.push(row);
        return withExamRelations(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const e = eyeExams.find((x) => plain(x, where));
        if (!e) throw new Error('not found');
        assignDefined(e, { ...data, updatedAt: new Date() });
        return withExamRelations(e);
      },
      delete: async ({ where }: { where: Where }) => {
        const i = eyeExams.findIndex((x) => plain(x, where));
        if (i < 0) throw new Error('not found');
        return { ...eyeExams.splice(i, 1)[0] };
      },
    },

    prescription: {
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        newestFirst(
          prescriptions.filter((r) => plain(r, where)),
          'issuedAt',
        )
          .slice(skip, take === undefined ? undefined : skip + take)
          .map(withRxRelations),
      count: async ({ where }: { where?: Where } = {}) =>
        prescriptions.filter((r) => plain(r, where)).length,
      findUnique: async ({ where }: { where: Where }) => {
        const r = prescriptions.find((x) => plain(x, where));
        return r ? withRxRelations(r) : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const row = {
          id: randomUUID(),
          examId: null,
          issuedById: null,
          type: 'spectacles',
          notes: null,
          issuedAt: now,
          expiresAt: null,
          createdAt: now,
          ...data,
        } as unknown as (typeof prescriptions)[number];
        prescriptions.push(row);
        return withRxRelations(row);
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const r = prescriptions.find((x) => plain(x, where));
        if (!r) throw new Error('not found');
        assignDefined(r, data);
        return withRxRelations(r);
      },
    },

    products,
    inventoryItems,
    stockMovements,

    product: {
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        products
          .filter((p) => productMatches(p, where))
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(skip, take === undefined ? undefined : skip + take)
          .map((p) => ({ ...p })),
      count: async ({ where }: { where?: Where } = {}) =>
        products.filter((p) => productMatches(p, where)).length,
      findUnique: async ({ where }: { where: Where }) => {
        const p = products.find((x) => plain(x, where));
        return p ? { ...p } : null;
      },
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (products.some((p) => p.sku === data.sku)) throw uniqueError('sku');
        const now = new Date();
        const row = {
          id: randomUUID(),
          brand: null,
          cost: null,
          isActive: true,
          description: null,
          frameModel: null,
          frameColor: null,
          frameSize: null,
          frameMaterial: null,
          frameShape: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        } as unknown as (typeof products)[number];
        products.push(row);
        return { ...row };
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const p = products.find((x) => plain(x, where));
        if (!p) throw new Error('not found');
        if (
          data.sku !== undefined &&
          products.some((x) => x.sku === data.sku && x.id !== p.id)
        )
          throw uniqueError('sku');
        assignDefined(p, { ...data, updatedAt: new Date() });
        return { ...p };
      },
    },

    inventoryItem: {
      findMany: async ({ where }: { where?: Where } = {}) =>
        inventoryItems
          .filter((r) => inventoryMatches(r, where))
          .map(withInventoryRelations),
      findUnique: async ({ where }: { where: Where }) => {
        const r = findInventory(where);
        return r ? withInventoryRelations(r) : null;
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: Where;
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        let r = findInventory(where);
        if (r) {
          applyNumberOps(r, update);
          r.updatedAt = new Date();
        } else {
          r = {
            id: randomUUID(),
            quantity: 0,
            reorderLevel: 0,
            updatedAt: new Date(),
            ...create,
          } as unknown as (typeof inventoryItems)[number];
          inventoryItems.push(r);
        }
        return withInventoryRelations(r);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const rows = inventoryItems.filter((r) => inventoryMatches(r, where));
        for (const r of rows) {
          applyNumberOps(r, data);
          r.updatedAt = new Date();
        }
        return { count: rows.length };
      },
    },

    stockMovement: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          reason: null,
          orderId: null,
          createdById: null,
          createdAt: new Date(),
          ...data,
        } as unknown as (typeof stockMovements)[number];
        stockMovements.push(row);
        return { ...row };
      },
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        newestFirst(
          stockMovements.filter((m) => plain(m, where)),
          'createdAt',
        )
          .slice(skip, take === undefined ? undefined : skip + take)
          .map((m) => {
            const p = products.find((x) => x.id === m.productId)!;
            return {
              ...m,
              product: { id: p.id, sku: p.sku, name: p.name },
              branch: branchRef(m.branchId),
              createdBy: userRef(m.createdById),
            };
          }),
      count: async ({ where }: { where?: Where } = {}) =>
        stockMovements.filter((m) => plain(m, where)).length,
    },

    orders,
    orderItems,
    payments,
    jobOrders,

    order: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const row = {
          id: randomUUID(),
          orderNo: nextOrderNo++,
          status: 'draft',
          prescriptionId: null,
          notes: null,
          createdById: null,
          confirmedAt: null,
          cancelledAt: null,
          discountType: null,
          discountReference: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        } as unknown as (typeof orders)[number];
        orders.push(row);
        return { ...row };
      },
      findUnique: async ({ where }: { where: Where }) => {
        const o = orders.find((x) => plain(x, where));
        return o ? withOrderRelations(o) : null;
      },
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        newestFirst(
          orders.filter((o) => plain(o, where)),
          'createdAt',
        )
          .slice(skip, take === undefined ? undefined : skip + take)
          .map(withOrderRelations),
      count: async ({ where }: { where?: Where } = {}) =>
        orders.filter((o) => plain(o, where)).length,
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const rows = orders.filter((o) => plain(o, where));
        for (const o of rows)
          assignDefined(o, { ...data, updatedAt: new Date() });
        return { count: rows.length };
      },
    },

    orderItem: {
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        for (const d of data)
          orderItems.push({
            id: randomUUID(),
            lensOptions: [],
            description: null,
            ...d,
          } as unknown as (typeof orderItems)[number]);
        return { count: data.length };
      },
      deleteMany: async ({ where }: { where: Where }) => {
        const keep = orderItems.filter((i) => !plain(i, where));
        const removed = orderItems.length - keep.length;
        orderItems.splice(0, orderItems.length, ...keep);
        return { count: removed };
      },
    },

    refunds,
    refund: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          reference: null,
          refundedById: null,
          refundedAt: new Date(Date.now() + refunds.length),
          ...data,
        } as unknown as (typeof refunds)[number];
        refunds.push(row);
        return { ...row };
      },
      findMany: async ({ where }: { where?: Where } = {}) =>
        refunds.filter((x) => paymentMatches(x, where)).map((x) => ({ ...x })),
    },

    payment: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          reference: null,
          receivedById: null,
          paidAt: new Date(Date.now() + payments.length),
          ...data,
        } as unknown as (typeof payments)[number];
        payments.push(row);
        return { ...row };
      },
      findMany: async ({ where }: { where?: Where } = {}) =>
        payments.filter((x) => paymentMatches(x, where)).map((x) => ({ ...x })),
    },

    eodReports,
    eodReport: {
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { branchId_reportDate: { branchId: string; reportDate: Date } };
        create: Record<string, unknown>;
        update: Record<string, unknown>;
      }) => {
        const key = where.branchId_reportDate;
        let row = eodReports.find(
          (e) =>
            e.branchId === key.branchId &&
            e.reportDate.getTime() === key.reportDate.getTime(),
        );
        if (row) Object.assign(row, update);
        else {
          row = {
            id: randomUUID(),
            ...create,
          } as unknown as (typeof eodReports)[number];
          eodReports.push(row);
        }
        return withEodRelations(row);
      },
      findMany: async ({ where }: { where?: Where } = {}) =>
        eodReports
          .filter((e) => plain(e, where))
          .sort((a, b) => b.reportDate.getTime() - a.reportDate.getTime())
          .map(withEodRelations),
      findUnique: async ({ where }: { where: Where }) => {
        const e = eodReports.find((x) => plain(x, where));
        return e ? withEodRelations(e) : null;
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const e = eodReports.find((x) => plain(x, where));
        if (!e) throw new Error('not found');
        Object.assign(e, data);
        return withEodRelations(e);
      },
    },

    jobOrder: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        if (jobOrders.some((j) => j.orderId === data.orderId))
          throw uniqueError('orderId');
        const now = new Date();
        const row = {
          id: randomUUID(),
          jobNo: nextJobNo++,
          status: 'pending',
          prescriptionId: null,
          lab: null,
          promisedAt: null,
          releasedAt: null,
          notes: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        } as unknown as (typeof jobOrders)[number];
        jobOrders.push(row);
        return { ...row };
      },
      findUnique: async ({ where }: { where: Where }) => {
        const j = jobOrders.find((x) => plain(x, where));
        return j ? { ...j } : null;
      },
      findMany: async ({
        where,
        orderBy,
        skip = 0,
        take,
      }: {
        where?: Where;
        orderBy?: unknown;
        skip?: number;
        take?: number;
      }) => {
        let rows = newestFirst(
          jobOrders.filter((j) => plain(j, where)),
          'createdAt',
        );
        // sort=releasedAt: last released first, not released at the end.
        if (Array.isArray(orderBy) && 'releasedAt' in orderBy[0]) {
          const at = (j: (typeof rows)[number]) =>
            (j.releasedAt as Date | null | undefined)?.getTime() ?? -Infinity;
          rows = [...rows].sort((a, b) => at(b) - at(a));
        }
        return rows
          .slice(skip, take === undefined ? undefined : skip + take)
          .map((j) => ({ ...j }));
      },
      count: async ({ where }: { where?: Where } = {}) =>
        jobOrders.filter((j) => plain(j, where)).length,
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const j = jobOrders.find((x) => plain(x, where));
        if (!j) throw new Error('not found');
        assignDefined(j, { ...data, updatedAt: new Date() });
        return { ...j };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const rows = jobOrders.filter((j) => plain(j, where));
        for (const j of rows)
          assignDefined(j, { ...data, updatedAt: new Date() });
        return { count: rows.length };
      },
    },

    notifications,
    notification: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: randomUUID(),
          data: null,
          readAt: null,
          // Strictly increasing so "newest first" is stable in tests.
          createdAt: new Date(Date.now() + notifications.length),
          ...data,
        } as unknown as (typeof notifications)[number];
        notifications.push(row);
        return { ...row };
      },
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        for (const d of data)
          notifications.push({
            id: randomUUID(),
            data: null,
            readAt: null,
            createdAt: new Date(Date.now() + notifications.length),
            ...d,
          } as unknown as (typeof notifications)[number]);
        return { count: data.length };
      },
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
      }) =>
        newestFirst(
          notifications.filter((n) => plain(n, where)),
          'createdAt',
        )
          .slice(skip, take === undefined ? undefined : skip + take)
          .map((n) => ({ ...n })),
      count: async ({ where }: { where?: Where } = {}) =>
        notifications.filter((n) => plain(n, where)).length,
      findUnique: async ({ where }: { where: Where }) => {
        const n = notifications.find((x) => plain(x, where));
        return n ? { ...n } : null;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const rows = notifications.filter((n) => plain(n, where));
        for (const n of rows) Object.assign(n, data);
        return { count: rows.length };
      },
    },

    recalls,
    recall: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const row = {
          id: randomUUID(),
          branchId: null,
          status: 'pending',
          riskScore: null,
          lastContactedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        } as unknown as (typeof recalls)[number];
        recalls.push(row);
        return { ...row };
      },
      findMany: async ({
        where,
        skip = 0,
        take,
        orderBy,
      }: {
        where?: Where;
        skip?: number;
        take?: number;
        orderBy?: { dueDate?: 'asc' | 'desc' };
      } = {}) =>
        recalls
          .filter((r) => recallMatches(r, where))
          .sort(
            (a, b) =>
              (a.dueDate.getTime() - b.dueDate.getTime()) *
              (orderBy?.dueDate === 'desc' ? -1 : 1),
          )
          .slice(skip, take === undefined ? undefined : skip + take)
          .map(withRecallRelations),
      count: async ({ where }: { where?: Where } = {}) =>
        recalls.filter((r) => recallMatches(r, where)).length,
      findUnique: async ({ where }: { where: Where }) => {
        const r = recalls.find((x) => plain(x, where));
        return r ? withRecallRelations(r) : null;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Record<string, unknown>;
      }) => {
        const rows = recalls.filter((r) => recallMatches(r, where));
        for (const r of rows) Object.assign(r, data, { updatedAt: new Date() });
        return { count: rows.length };
      },
    },

    rateLimits,

    rateLimit: {
      findUnique: async ({ where }: { where: Where }) =>
        rateLimits.find((r) => plain(r, where)) ?? null,
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: Where;
        create: (typeof rateLimits)[number];
        update: Partial<(typeof rateLimits)[number]>;
      }) => {
        const row = rateLimits.find((r) => plain(r, where));
        if (row) return assignDefined(row, update);
        rateLimits.push({ ...create });
        return create;
      },
      deleteMany: async ({ where }: { where: Where }) => {
        const before = rateLimits.length;
        for (let i = rateLimits.length - 1; i >= 0; i--) {
          if (plain(rateLimits[i], where)) rateLimits.splice(i, 1);
        }
        return { count: before - rateLimits.length };
      },
    },

    passwordResetToken: {
      findUnique: async ({ where }: { where: Where }) =>
        passwordResetTokens.find((t) => plain(t, where)) ?? null,
      create: async ({ data }: { data: Omit<ResetRow, 'id' | 'usedAt'> }) => {
        const row: ResetRow = { id: randomUUID(), usedAt: null, ...data };
        passwordResetTokens.push(row);
        return row;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Partial<ResetRow>;
      }) => {
        const rows = passwordResetTokens.filter((t) => plain(t, where));
        rows.forEach((r) => Object.assign(r, data));
        return { count: rows.length };
      },
    },

    loginChallenge: {
      findUnique: async ({ where }: { where: Where }) => {
        const row = loginChallenges.find((c) => plain(c, where));
        return row ? { ...row } : null;
      },
      create: async ({
        data,
      }: {
        data: Pick<
          LoginChallengeRow,
          'id' | 'userId' | 'codeHash' | 'expiresAt'
        > &
          Partial<LoginChallengeRow>;
      }) => {
        const now = new Date();
        const row: LoginChallengeRow = {
          attempts: 0,
          sendCount: 1,
          lastSentAt: now,
          usedAt: null,
          createdAt: now,
          ...data,
        };
        loginChallenges.push(row);
        return { ...row };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Partial<LoginChallengeRow>;
      }) => {
        const rows = loginChallenges.filter((c) => plain(c, where));
        rows.forEach((r) => assignDefined(r, data));
        return { count: rows.length };
      },
      deleteMany: async ({ where }: { where: Where }) => {
        const before = loginChallenges.length;
        for (let i = loginChallenges.length - 1; i >= 0; i--) {
          if (plain(loginChallenges[i], where)) loginChallenges.splice(i, 1);
        }
        return { count: before - loginChallenges.length };
      },
    },

    trustedDevice: {
      findUnique: async ({ where }: { where: Where }) => {
        const row = trustedDevices.find((d) => plain(d, where));
        return row ? { ...row } : null;
      },
      create: async ({
        data,
      }: {
        data: Pick<TrustedDeviceRow, 'userId' | 'tokenHash' | 'expiresAt'> &
          Partial<TrustedDeviceRow>;
      }) => {
        const row: TrustedDeviceRow = {
          id: randomUUID(),
          userAgent: null,
          lastUsedAt: null,
          createdAt: new Date(),
          ...data,
        };
        trustedDevices.push(row);
        return { ...row };
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Partial<TrustedDeviceRow>;
      }) => {
        const row = trustedDevices.find((d) => plain(d, where));
        if (!row) throw new Error('not found');
        assignDefined(row, data);
        return { ...row };
      },
      deleteMany: async ({ where }: { where: Where }) => {
        const before = trustedDevices.length;
        for (let i = trustedDevices.length - 1; i >= 0; i--) {
          if (plain(trustedDevices[i], where)) trustedDevices.splice(i, 1);
        }
        return { count: before - trustedDevices.length };
      },
    },

    refreshToken: {
      findUnique: async ({
        where,
        include,
      }: {
        where: Where;
        include?: { user?: unknown };
      }) => {
        const row = refreshTokens.find((t) => plain(t, where));
        if (!row) return null;
        return include?.user
          ? { ...row, user: users.find((u) => u.id === row.userId) }
          : { ...row };
      },
      count: async ({ where }: { where?: Where } = {}) =>
        refreshTokens.filter((t) => plain(t, where)).length,
      create: async ({
        data,
      }: {
        data: Omit<RefreshRow, 'id' | 'revokedAt' | 'replacedBy'>;
      }) => {
        const row: RefreshRow = {
          id: randomUUID(),
          revokedAt: null,
          replacedBy: null,
          ...data,
        };
        refreshTokens.push(row);
        return row;
      },
      update: async ({
        where,
        data,
      }: {
        where: Where;
        data: Partial<RefreshRow>;
      }) => {
        const row = refreshTokens.find((t) => plain(t, where));
        if (!row) throw new Error('not found');
        Object.assign(row, data);
        return row;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Where;
        data: Partial<RefreshRow>;
      }) => {
        const rows = refreshTokens.filter((t) => plain(t, where));
        rows.forEach((r) => Object.assign(r, data));
        return { count: rows.length };
      },
    },
  };
  return fake;
}

export type FakePrisma = ReturnType<typeof createFakePrisma>;
