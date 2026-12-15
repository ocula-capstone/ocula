/**
 * Demo data for STAGING only: test accounts, fake patients, products with stock, the clinic's
 * real weekly doctor hours, a few appointments and one order. Safe to run twice (it skips what
 * already exists; the two clinic doctors' weekly hours are reset to the list below every run).
 *
 *   npm run db:seed:demo -- --confirm-staging
 *
 * Accounts use DEMO_PASSWORD from .env (at least 12 characters). If it is unset, a random one is
 * made and printed once. Share it with the team privately, never in a group chat or a commit.
 * Their emails come from DEMO_INBOX in .env, a real Gmail inbox the team can open: each account
 * gets a plus address on it (team@gmail.com → team+demo.staff@gmail.com), so staff and doctors
 * receive their sign-in codes there. Re-running moves existing demo accounts to these addresses.
 * Everything it creates is marked "[demo]" (or uses DEMO-/demo. names) so it is easy to find.
 * Never run this against the production database.
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import {
  clinicDateOf,
  clinicInstant,
  minutesToTime,
} from '../src/common/clinic-time.js';
import { hashPassword } from '../src/common/password.js';

if (!process.argv.includes('--confirm-staging')) {
  console.error(
    'This adds fake data. Run it only against STAGING:\n  npm run db:seed:demo -- --confirm-staging',
  );
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL }),
});

const MARK = '[demo]';

/** team@gmail.com + demo.staff → team+demo.staff@gmail.com; without DEMO_INBOX, demo.staff@ocula.test. */
const inbox = process.env.DEMO_INBOX?.trim().toLowerCase();
const inboxParts = inbox
  ? /^([^@\s+]+)(?:\+[^@\s]*)?@([^@\s]+\.[^@\s]+)$/.exec(inbox)
  : null;
if (inbox && !inboxParts) {
  console.error(`DEMO_INBOX must be one email address, like team@gmail.com.`);
  process.exit(1);
}
const demoEmail = (tag: string) =>
  inboxParts ? `${inboxParts[1]}+${tag}@${inboxParts[2]}` : `${tag}@ocula.test`;
const DAY = 24 * 60 * 60 * 1000;

const accounts = [
  {
    tag: 'demo.staff',
    phone: '+639170000001',
    fullName: 'Demo Staff (Pasay)',
    role: 'staff',
    branches: ['PASAY'],
  },
  {
    tag: 'demo.staff.taguig',
    phone: '+639170000002',
    fullName: 'Demo Staff (Taguig)',
    role: 'staff',
    branches: ['TAGUIG'],
  },
  {
    tag: 'demo.doctor',
    phone: '+639170000003',
    fullName: 'Dr. Demo Optometrist',
    role: 'optometrist',
    branches: ['PASAY', 'TAGUIG'],
  },
  {
    tag: 'demo.jun',
    phone: '+639170000005',
    fullName: 'Dr. Jun Bueza',
    role: 'optometrist',
    branches: ['PASAY', 'TAGUIG'],
  },
  {
    tag: 'demo.daisie',
    phone: '+639170000006',
    fullName: 'Dr. Daisie Bueza',
    role: 'optometrist',
    branches: ['PASAY', 'TAGUIG'],
  },
  {
    tag: 'demo.patient',
    phone: '+639170000004',
    fullName: 'Demo Patient',
    role: 'patient',
    branches: [],
  },
] as const;

const patientFiles = [
  {
    fullName: 'Maria Santos',
    phone: '+639171110001',
    birthDate: '1988-03-14',
    sex: 'female',
    branch: 'PASAY',
  },
  {
    fullName: 'Jose Reyes',
    phone: '+639171110002',
    birthDate: '1975-07-02',
    sex: 'male',
    branch: 'PASAY',
  },
  {
    fullName: 'Ana Cruz',
    phone: '+639171110003',
    birthDate: '2012-11-20',
    sex: 'female',
    branch: 'PASAY',
  },
  {
    fullName: 'Ramon Bautista',
    phone: '+639171110004',
    birthDate: '1960-01-30',
    sex: 'male',
    branch: 'TAGUIG',
  },
  {
    fullName: 'Liza Garcia',
    phone: '+639171110005',
    birthDate: '1995-05-09',
    sex: 'female',
    branch: 'TAGUIG',
  },
  {
    fullName: 'Paolo Mendoza',
    phone: '+639171110006',
    birthDate: '2001-09-17',
    sex: 'male',
    branch: 'TAGUIG',
  },
] as const;

const products = [
  {
    sku: 'DEMO-FR-001',
    name: 'Classic Square Frame',
    category: 'frame',
    brand: 'Demo Optics',
    price: 2500,
    cost: 1200,
    frameColor: 'Black',
    frameSize: '52-18-140',
    frameMaterial: 'Acetate',
    frameShape: 'Square',
    stock: 8,
  },
  {
    sku: 'DEMO-FR-002',
    name: 'Round Metal Frame',
    category: 'frame',
    brand: 'Demo Optics',
    price: 3200,
    cost: 1500,
    frameColor: 'Gold',
    frameSize: '49-20-145',
    frameMaterial: 'Metal',
    frameShape: 'Round',
    stock: 5,
  },
  {
    sku: 'DEMO-FR-003',
    name: 'Kids Flex Frame',
    category: 'frame',
    brand: 'Demo Kids',
    price: 1800,
    cost: 800,
    frameColor: 'Blue',
    frameSize: '44-16-125',
    frameMaterial: 'TR90',
    frameShape: 'Rectangle',
    stock: 2,
  },
  {
    sku: 'DEMO-LN-SV',
    name: 'Single Vision Lens (pair)',
    category: 'lens',
    brand: 'Demo Lens',
    price: 1500,
    cost: 600,
    stock: 0, // lenses are not stocked
  },
  {
    sku: 'DEMO-LN-PG',
    name: 'Progressive Lens (pair)',
    category: 'lens',
    brand: 'Demo Lens',
    price: 6500,
    cost: 3000,
    stock: 0, // lenses are not stocked
  },
  {
    sku: 'DEMO-CL-30',
    name: 'Monthly Contact Lenses (6 pcs)',
    category: 'contact_lens',
    brand: 'Demo Vision',
    price: 1900,
    cost: 1000,
    stock: 12,
  },
  {
    sku: 'DEMO-SOL-360',
    name: 'Multi-purpose Solution 360ml',
    category: 'solution',
    brand: 'Demo Care',
    price: 450,
    cost: 220,
    stock: 20,
  },
  {
    sku: 'DEMO-SVC-EXAM',
    name: 'Comprehensive Eye Exam',
    category: 'service',
    brand: null,
    price: 500,
    cost: null,
    stock: 0,
  },
  {
    sku: 'DEMO-SVC-REPAIR',
    name: 'Frame repair',
    category: 'service',
    brand: null,
    price: 300,
    cost: null,
    stock: 0,
  },
] as const;

async function main() {
  const branches = await prisma.branch.findMany({
    select: { id: true, code: true },
  });
  const branchId = (code: string) => {
    const b = branches.find(
      (x: { id: string; code: string }) => x.code === code,
    );
    if (!b)
      throw new Error(`Branch ${code} not found. Run npm run db:seed first.`);
    return b.id;
  };

  // ── Accounts ──
  let password = process.env.DEMO_PASSWORD;
  let generated = false;
  if (!password || password.length < 12) {
    password = randomBytes(9).toString('base64url');
    generated = true;
  }
  const hash = await hashPassword(password);
  const ids: Record<string, string> = {};
  for (const a of accounts) {
    const email = demoEmail(a.tag);
    // Found by phone, which never changes, so a new DEMO_INBOX updates the email in place.
    const existing = await prisma.user.findUnique({
      where: { phone: a.phone },
    });
    if (existing) {
      ids[a.tag] = existing.id;
      if (existing.email === email) {
        console.log(`Account ${email}: already exists (password unchanged).`);
        continue;
      }
      const taken = await prisma.user.findUnique({ where: { email } });
      if (taken) {
        console.warn(
          `Account ${a.phone}: ${email} belongs to another account, email left as ${existing.email}.`,
        );
        continue;
      }
      await prisma.user.update({ where: { id: existing.id }, data: { email } });
      console.log(
        `Account ${a.phone}: email ${existing.email} → ${email} (password unchanged).`,
      );
      continue;
    }
    const user = await prisma.user.create({
      data: {
        email,
        phone: a.phone,
        fullName: a.fullName,
        role: a.role,
        passwordHash: hash,
        mustChangePassword: false,
        branches: {
          create: a.branches.map((code) => ({ branchId: branchId(code) })),
        },
      },
    });
    ids[a.tag] = user.id;
    if (a.role === 'patient') {
      await prisma.patient.create({
        data: {
          userId: user.id,
          fullName: a.fullName,
          phone: a.phone,
          birthDate: new Date('1992-06-15T00:00:00Z'),
          homeBranchId: branchId('PASAY'),
          notes: MARK,
        },
      });
    }
    console.log(`Account ${email}: created (${a.role}).`);
  }
  const doctorId = ids['demo.doctor'];
  const staffId = ids['demo.staff'];

  // ── Patient files (no login) ──
  for (const f of patientFiles) {
    const exists = await prisma.patient.findFirst({
      where: { fullName: f.fullName, notes: MARK },
    });
    if (exists) continue;
    await prisma.patient.create({
      data: {
        fullName: f.fullName,
        phone: f.phone,
        birthDate: new Date(`${f.birthDate}T00:00:00Z`),
        sex: f.sex,
        homeBranchId: branchId(f.branch),
        notes: MARK,
      },
    });
  }
  console.log(`Patient files: ${patientFiles.length} ready.`);

  // ── Products + stock at both branches ──
  const { lowStockThreshold } = (await prisma.clinicSetting.findFirst()) ?? {
    lowStockThreshold: 3,
  };
  const productIds: Record<string, string> = {};
  for (const p of products) {
    const { stock, ...data } = p;
    const row = await prisma.product.upsert({
      where: { sku: p.sku },
      update: {},
      create: { ...data, description: MARK },
    });
    productIds[p.sku] = row.id;
    if (stock === 0) continue;
    for (const code of ['PASAY', 'TAGUIG']) {
      const key = { productId: row.id, branchId: branchId(code) };
      const has = await prisma.inventoryItem.findUnique({
        where: { productId_branchId: key },
      });
      if (has) continue;
      await prisma.inventoryItem.create({
        data: { ...key, quantity: stock, reorderLevel: lowStockThreshold },
      });
      await prisma.stockMovement.create({
        data: {
          ...key,
          type: 'receive',
          quantityChange: stock,
          reason: `${MARK} opening stock`,
          createdById: staffId,
        },
      });
    }
  }
  console.log(
    `Products: ${products.length} ready (stocked ones at both branches).`,
  );

  // ── The clinic's real weekly hours (sent by the clinic Dec 8), 30-minute slots ──
  // Reset every run for the two clinic doctors. The Pasay morning (9–10) is the default and
  // can be changed in /schedules; Pasay evenings only fill when someone books.
  const jun = ids['demo.jun'];
  const daisie = ids['demo.daisie'];
  const MON_FRI = [1, 2, 3, 4, 5];
  const hours: [string, string, number[], string, string][] = [
    [jun, 'PASAY', MON_FRI, '09:00', '10:00'],
    [jun, 'TAGUIG', [1, 3, 5], '09:00', '17:00'],
    [jun, 'TAGUIG', [2, 4], '15:30', '17:00'],
    [jun, 'PASAY', MON_FRI, '17:00', '18:30'],
    [daisie, 'TAGUIG', [2, 4], '09:00', '17:00'],
    [daisie, 'PASAY', MON_FRI, '17:00', '18:30'],
  ];
  const clock = (hhmm: string) =>
    minutesToTime(Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)));
  await prisma.optometristSchedule.deleteMany({
    where: { optometristId: { in: [jun, daisie] } },
  });
  for (const [optometristId, code, days, start, end] of hours) {
    for (const dayOfWeek of days) {
      await prisma.optometristSchedule.create({
        data: {
          optometristId,
          branchId: branchId(code),
          dayOfWeek,
          startTime: clock(start),
          endTime: clock(end),
          slotMinutes: 30,
        },
      });
    }
  }
  // The old demo doctor's hours would show up next to the real ones, so switch them off.
  await prisma.optometristSchedule.updateMany({
    where: { optometristId: doctorId },
    data: { isActive: false },
  });
  await prisma.clinicSetting.updateMany({ data: { travelMinutes: 30 } });
  console.log(
    'Schedule: Dr. Jun Bueza and Dr. Daisie Bueza, the clinic hours (Mon–Fri); travel time 30 min. Dr. Demo Optometrist has no open hours.',
  );

  // ── A few appointments over the next days (skipped if demo ones exist) ──
  const files = await prisma.patient.findMany({
    where: { notes: MARK },
    select: { id: true, fullName: true, userId: true },
    orderBy: { fullName: 'asc' },
  });
  const hasAppointments = await prisma.appointment.findFirst({
    where: { notes: MARK },
  });
  if (!hasAppointments) {
    const plan: {
      file: number;
      inDays: number;
      at: number;
      status: 'pending' | 'confirmed';
      source: 'online' | 'staff';
    }[] = [
      { file: 0, inDays: 1, at: 9 * 60, status: 'confirmed', source: 'staff' },
      { file: 1, inDays: 1, at: 10 * 60, status: 'pending', source: 'online' },
      { file: 2, inDays: 2, at: 14 * 60, status: 'confirmed', source: 'staff' },
      { file: 3, inDays: 3, at: 11 * 60, status: 'pending', source: 'online' },
    ];
    for (const p of plan) {
      let day = clinicDateOf(new Date(Date.now() + p.inDays * DAY));
      // Skip Sundays (no schedule).
      if (new Date(`${day}T00:00:00Z`).getUTCDay() === 0)
        day = clinicDateOf(new Date(Date.now() + (p.inDays + 1) * DAY));
      const startsAt = clinicInstant(day, p.at);
      await prisma.appointment.create({
        data: {
          patientId: files[p.file % files.length].id,
          branchId: branchId('PASAY'),
          optometristId: doctorId,
          status: p.status,
          source: p.source,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 30 * 60_000),
          reason: 'Comprehensive Eye Exam',
          notes: MARK,
          createdById: staffId,
        },
      });
    }
  }
  console.log('Appointments: 4 upcoming at Pasay.');

  // ── One confirmed order with a downpayment and a job order at the lab ──
  const hasOrder = await prisma.order.findFirst({ where: { notes: MARK } });
  if (!hasOrder) {
    const buyer = files[0];
    const frame = 2500;
    const lens = 1500;
    const order = await prisma.order.create({
      data: {
        patientId: buyer.id,
        branchId: branchId('PASAY'),
        status: 'confirmed',
        subtotal: frame + lens,
        discount: 0,
        total: frame + lens,
        notes: MARK,
        createdById: staffId,
        items: {
          create: [
            {
              productId: productIds['DEMO-FR-001'],
              quantity: 1,
              unitPrice: frame,
              lineTotal: frame,
            },
            {
              productId: productIds['DEMO-LN-SV'],
              quantity: 1,
              unitPrice: lens,
              lineTotal: lens,
            },
          ],
        },
        payments: {
          create: [{ amount: 2000, method: 'cash', receivedById: staffId }],
        },
      },
    });
    // Only the frame has stock; the lens is ordered from the lab.
    for (const [sku, qty] of [['DEMO-FR-001', 1]] as const) {
      const key = { productId: productIds[sku], branchId: branchId('PASAY') };
      await prisma.inventoryItem.update({
        where: { productId_branchId: key },
        data: { quantity: { decrement: qty } },
      });
      await prisma.stockMovement.create({
        data: {
          ...key,
          type: 'sale',
          quantityChange: -qty,
          orderId: order.id,
          reason: MARK,
          createdById: staffId,
        },
      });
    }
    await prisma.jobOrder.create({
      data: {
        orderId: order.id,
        branchId: branchId('PASAY'),
        status: 'at_lab',
        lab: 'Demo Lab',
        promisedAt: clinicInstant(
          clinicDateOf(new Date(Date.now() + 5 * DAY)),
          0,
        ),
        notes: MARK,
      },
    });
  }
  console.log(
    'Order: 1 confirmed (₱4,000, ₱2,000 paid) with a job order at the lab.',
  );

  console.log('\nDemo logins (email or phone):');
  for (const a of accounts)
    console.log(`  ${a.role.padEnd(11)} ${demoEmail(a.tag)}  /  ${a.phone}`);
  if (!inboxParts)
    console.warn(
      '\nDEMO_INBOX is not set: demo staff and doctors use @ocula.test emails and cannot receive sign-in codes.',
    );
  if (generated) {
    console.log(
      `\nPassword for NEW demo accounts: ${password}\n(Shown once. Share it privately, or set DEMO_PASSWORD in .env next time.)`,
    );
  } else {
    console.log(
      '\nPassword for new demo accounts: the DEMO_PASSWORD in your .env.',
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
