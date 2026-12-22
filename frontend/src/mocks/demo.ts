import { addDays, dateToDay, dayToDate, manilaToday } from '@/lib/dates';
import { formatDocNo } from '@/lib/format';
import type {
  Appointment,
  JobOrder,
  OpenSlot,
  PatientSummary,
  Recall,
  Reading,
  Scan,
  VisitStatus,
} from '@/types/clinic';

// The demo's own shapes: its bills and shelf, which the fake server turns into orders and products.
type ReceiptStatus = 'Paid' | 'Unpaid' | 'Partial';

export interface Receipt {
  id: string;
  patient: string;
  items: string;
  // Pesos, like the API's Decimal amounts; shown with formatPeso.
  amount: number;
  status: ReceiptStatus;
  // Days since the receipt was issued, for "oldest unpaid".
  ageDays: number;
}

export interface StockItem {
  sku: string;
  item: string;
  category: 'Frames' | 'Shades' | 'Lenses' | 'Contact lenses' | 'Solutions';
  qty: number;
  // At or below this count the item needs restocking.
  min: number;
}

// One of the test patient's past final exams, which the fake server adds to its exams.
export interface PastExam {
  id: string;
  patientId: string;
  day: string;
  time: string;
  doctor: string;
  // Branch code.
  branch: string;
  diagnosis: string;
  od: Reading;
  os: Reading;
  // The doctor's instructions on its prescription.
  notes?: string;
}

// The demo patients' home branch, by place.
type Branch = 'Pasay' | 'Taguig';

// Made-up people and records for trying the screens: every name and number here is invented. It is
// used only when the dev server runs with the mock switch on (the rows below); a real build never
// includes it. Every date is counted from today, so the screens look current whenever they open.

const JUN = 'Dr. Jun Bueza';
const DAISIE = 'Dr. Daisie Bueza';

// name, branch, days since the last visit, recall in N days from today (negative = overdue),
// balance, total visits
const PEOPLE: [string, Branch, number, number | null, number, number][] = [
  ['Maria Santos', 'Pasay', 0, 60, 0, 6],
  ['Jose Ramirez', 'Taguig', 1, -3, 0, 3],
  ['Ana Dela Cruz', 'Pasay', 3, 30, 1200, 8],
  ['Paolo Garcia', 'Taguig', 6, 0, 0, 2],
  ['Rosa Villanueva', 'Pasay', 9, -10, 3500, 11],
  ['Leo Santos', 'Taguig', 14, 7, 0, 1],
  ['Carmen Bautista', 'Pasay', 20, -21, 850, 5],
  ['Ben Aquino', 'Taguig', 28, null, 0, 4],
  ['Liza Mendoza', 'Pasay', 45, -35, 0, 7],
  ['Miguel Torres', 'Taguig', 80, 90, 2400, 9],
  ['Grace Navarro', 'Pasay', 120, null, 0, 2],
  ['Dino Castillo', 'Taguig', 200, -60, 0, 12],
  ['Pat Patient', 'Pasay', 30, null, 0, 10], // the signed-in test patient (patient@ocula.test)
];

export function buildDemo(now: Date = new Date()) {
  const today = manilaToday(now);
  const fromToday = (n: number) => addDays(today, n);
  // The n-th clinic day from today: the doctors' weekly hours are Monday to Friday only.
  const weekdaysAhead = (n: number): string => {
    let day = today;
    while (n > 0) {
      day = addDays(day, 1);
      if (dayToDate(day).getDay() % 6 !== 0) n--;
    }
    return day;
  };

  // Demo patients always have a phone, an email, a last visit and a home branch, stored the way the
  // API sends them ("+639175550101", "MRB Optical Clinic Pasay"); `place` keeps the short form.
  type DemoPatient = PatientSummary & {
    phone: string;
    email: string;
    lastVisit: string;
    branch: string;
    place: Branch;
  };
  const patients: DemoPatient[] = PEOPLE.map(([name, place, ago, recall, balance, visits], i) => ({
    id: formatDocNo('P', 1001 + i),
    code: formatDocNo('P', 1001 + i),
    name,
    phone: `+63917555${String(101 + i).padStart(4, '0')}`,
    email: `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`,
    lastVisit: fromToday(-ago),
    nextRecall: recall === null ? null : fromToday(recall),
    branch: `MRB Optical Clinic ${place}`,
    place,
    balance,
    visits,
  }));
  const who = (i: number) => patients[i];

  // [patient index, time, service, doctor, status, extra] for today, then the days after.
  type Row = [number, string, string, string | null, VisitStatus, Partial<Appointment>?];
  const todayRows: Row[] = [
    [0, '9:00 AM', 'Annual eye exam', JUN, 'Completed'],
    [1, '9:30 AM', 'Contact lens follow-up', DAISIE, 'Completed'],
    [2, '10:00 AM', 'Eye exam', JUN, 'Exam done'],
    [3, '10:30 AM', 'Eye exam', DAISIE, 'In exam'],
    [4, '11:00 AM', 'Frame fitting', null, 'Waiting'],
    [5, '11:30 AM', 'Glasses pickup', null, 'Waiting', { note: 'JO #1038' }],
    [6, '1:00 PM', 'Annual eye exam', JUN, 'Booked'],
    [7, '1:30 PM', 'Contact lens fitting', DAISIE, 'Booked'],
    [8, '2:00 PM', 'Eye exam', JUN, 'Booked'],
    [9, '2:30 PM', 'Frame fitting', null, 'Booked'],
    [10, '3:00 PM', 'Eye exam', DAISIE, 'No-show'],
    [
      11,
      '3:30 PM',
      'Glasses pickup',
      null,
      'Cancelled',
      { cancelledBy: 'patient', cancelledOn: fromToday(-1) },
    ],
  ];
  const laterRows: [number, Row[]][] = [
    [
      1,
      [
        [0, '9:00 AM', 'Contact lens follow-up', JUN, 'Booked'],
        [2, '10:00 AM', 'Frame fitting', DAISIE, 'Booked'],
        [5, '2:00 PM', 'Eye exam', JUN, 'Booked'],
      ],
    ],
    [
      2,
      [
        [1, '11:00 AM', 'Annual eye exam', DAISIE, 'Booked'],
        [4, '3:00 PM', 'Glasses pickup', null, 'Booked'],
      ],
    ],
    [
      3,
      [
        [3, '9:30 AM', 'Eye exam', JUN, 'Booked'],
        [6, '1:00 PM', 'Contact lens fitting', DAISIE, 'Booked'],
        [7, '4:00 PM', 'Eye exam', JUN, 'Booked'],
      ],
    ],
    // The test patient's own visit, in Dr. Jun's Pasay evening hours.
    [4, [[12, '5:00 PM', 'Annual eye exam', JUN, 'Booked']]],
    [
      5,
      [
        [8, '10:00 AM', 'Annual eye exam', DAISIE, 'Booked'],
        [9, '2:30 PM', 'Frame fitting', JUN, 'Booked'],
      ],
    ],
    [6, [[10, '11:00 AM', 'Eye exam', null, 'Booked']]],
  ];
  let n = 0;
  const visit = (day: string, [p, time, service, doctor, status, extra]: Row): Appointment => ({
    id: `demo-a${++n}`,
    patient: who(p).name,
    patientId: who(p).id,
    branch: who(p).place.toUpperCase(),
    day,
    time,
    service,
    doctor,
    status,
    ...extra,
  });
  const agenda: Appointment[] = [
    // An earlier no-show, so today's no-show makes two for the same patient.
    visit(fromToday(-3), [10, '9:30 AM', 'Eye exam', DAISIE, 'No-show']),
    ...todayRows.map((r) => visit(today, r)),
    ...laterRows.flatMap(([offset, rows]) => rows.map((r) => visit(weekdaysAhead(offset), r))),
  ];
  const openSlots: OpenSlot[] = ['12:00 PM', '12:30 PM', '4:30 PM', '5:00 PM'].map((time, i) => ({
    id: `demo-s${i + 1}`,
    day: today,
    time,
    minutes: 30,
  }));

  const REASONS = [
    'Annual eye exam',
    'Contact lens follow-up',
    'Glasses check',
    'Annual eye exam',
    'Eye exam',
  ];
  const recalls: Recall[] = patients.flatMap((p, i) => {
    if (p.nextRecall === null) return [];
    const daysOverdue = Math.round((Date.parse(today) - Date.parse(p.nextRecall)) / 86_400_000);
    return [
      {
        id: `demo-r${i + 1}`,
        patientId: p.id,
        patient: p.name,
        phone: p.phone,
        hasAccount: i % 3 === 0,
        reason: REASONS[i % REASONS.length],
        dueDate: p.nextRecall,
        daysOverdue,
        state: 'pending' as const,
        lastContactedOn: null,
      },
    ];
  });

  // patient index, items, pesos, status, days since issued
  const billRows: [number, string, number, Receipt['status'], number][] = [
    [0, 'Frame and single-vision lenses', 4800, 'Paid', 0],
    [1, 'Eye exam', 600, 'Paid', 1],
    [3, 'Contact lenses (3 months)', 2400, 'Paid', 2],
    [5, 'Blue-light lenses', 3500, 'Paid', 5],
    [4, 'Progressive lenses', 9800, 'Unpaid', 21],
    [9, 'Frame and transition lenses', 6200, 'Unpaid', 30],
    [6, 'Lens solution and case', 850, 'Unpaid', 8],
    [2, 'Eye exam and frame', 3100, 'Partial', 16],
    [7, 'Sunglasses (prescription)', 1900, 'Partial', 4],
    [8, 'Frame repair', 300, 'Partial', 12],
  ];
  const receipts: Receipt[] = billRows.map(([p, items, amount, status, ageDays], i) => ({
    id: formatDocNo('OR', 1101 + i),
    patient: who(p).name,
    items,
    amount,
    status,
    ageDays,
  }));

  // patient index, item, stage
  const jobRows: [number, string, JobOrder['stage']][] = [
    [0, 'Single-vision glasses', 'Ordered'],
    [1, 'Progressive glasses', 'Ordered'],
    [2, 'Blue-light glasses', 'Ordered'],
    [3, 'Single-vision glasses', 'In lab'],
    [4, 'Transition glasses', 'In lab'],
    [5, 'Sunglasses (prescription)', 'In lab'],
    [6, 'Progressive glasses', 'Ready'],
    [7, 'Single-vision glasses', 'Ready'],
    [8, 'Frame repair', 'Picked up'],
    [9, 'Contact lens order', 'Picked up'],
  ];
  const jobOrders: JobOrder[] = jobRows.map(([p, item, stage], i) => ({
    id: formatDocNo('JO', 1036 + i),
    patient: who(p).name,
    item,
    stage,
  }));

  const stock: StockItem[] = [
    ['FR-1001', 'Acetate round frame, black', 'Frames', 24, 10],
    ['FR-1002', 'Metal aviator frame, gold', 'Frames', 15, 8],
    ['FR-1003', 'Titanium rimless frame, silver', 'Frames', 4, 6],
    ['FR-1004', 'Kids flexible frame, blue', 'Frames', 0, 8],
    // Plain shades, sold and handed over at once (the server's shades category).
    ['SH-1005', 'Polarized shades, black', 'Shades', 10, 4],
    ['SH-1006', 'Aviator shades, brown', 'Shades', 6, 4],
    ['LN-2001', 'Single-vision lens 1.56 (pair)', 'Lenses', 40, 20],
    ['LN-2002', 'Progressive lens 1.60 (pair)', 'Lenses', 12, 5],
    ['LN-2003', 'Blue-light lens 1.56 (pair)', 'Lenses', 2, 5],
    ['CL-3001', 'Monthly clear contact lens, −2.00', 'Contact lenses', 30, 10],
    ['CL-3002', 'Daily disposable contact lens, 30 pack', 'Contact lenses', 18, 6],
    ['CL-3003', 'Toric monthly contact lens', 'Contact lenses', 0, 4],
    ['SO-4001', 'Multi-purpose solution, 360 ml', 'Solutions', 26, 8],
    ['SO-4002', 'Saline solution, 120 ml', 'Solutions', 9, 6],
  ].map(([sku, item, category, qty, min]) => ({ sku, item, category, qty, min }) as StockItem);

  const reading = (s: string, c: string, a: string): Reading => [s, c, a];
  const READINGS: [Reading, Reading][] = [
    [reading('-1.25', '-0.50', '180'), reading('-1.50', '-0.25', '175')],
    [reading('-2.00', '-0.75', '90'), reading('-2.25', '-0.50', '85')],
    [reading('+0.75', '-0.25', '10'), reading('+1.00', '-0.25', '170')],
    [reading('-3.50', '-1.00', '175'), reading('-3.25', '-1.25', '5')],
    [reading('-0.50', '0.00', '0'), reading('-0.75', '-0.25', '160')],
  ];
  const SCAN_TIMES = [
    '9:05 AM',
    '9:20 AM',
    '9:42 AM',
    '10:10 AM',
    '10:25 AM',
    '10:50 AM',
    '11:15 AM',
    '11:40 AM',
    '12:20 PM',
    '12:45 PM',
  ];
  const scans: Scan[] = SCAN_TIMES.map((time, i) => ({
    id: `SC-${String(101 + i).padStart(4, '0')}`,
    patient: who(i).name,
    branch: i % 3 === 0 ? 'TAGUIG' : 'PASAY',
    time,
    od: READINGS[i % READINGS.length][0],
    os: READINGS[i % READINGS.length][1],
    status: i >= 6 ? 'Needs review' : 'Exam done',
  }));

  // The test patient's own records: an exam every six months for five years.
  const [y, m, d] = today.split('-').map(Number);
  const DIAGNOSES = [
    'Mild myopia, stable since the last visit.',
    'Slight change in astigmatism; new lenses advised.',
    'Early presbyopia; reading add recommended.',
    'Myopia increased slightly in both eyes.',
    'Healthy eyes; no change in prescription.',
  ];
  const me = patients.find((x) => x.name === 'Pat Patient')!.id;
  const myExams: PastExam[] = Array.from({ length: 10 }, (_, k) => {
    const [od, os] = READINGS[k % READINGS.length];
    return {
      id: `demo-e${k + 1}`,
      patientId: me,
      day: dateToDay(new Date(y, m - 1 - 6 * (k + 1), d)),
      time: '10:00 AM',
      doctor: k % 2 === 0 ? JUN : DAISIE,
      branch: k % 3 === 0 ? 'TAGUIG' : 'PASAY',
      diagnosis: DIAGNOSES[k % DIAGNOSES.length],
      od,
      os,
      notes: k === 0 ? 'Wear full time, including for reading.' : undefined,
    };
  });

  return {
    patients,
    agenda,
    openSlots,
    recalls,
    receipts,
    jobOrders,
    stock,
    scans,
    myExams,
  };
}

// shortcut: the data each screen shows until its API exists. It is empty in a real build. Run the
// dev server with VITE_USE_MOCKS=true (the same switch as the mock API) and demo.ts fills every
// screen with made-up patients, visits, bills, job orders, stock and scans you can filter and click
// through. Each feature phase replaces its block with an api/ call, a query hook and an MSW
// handler.

// Fake rows only while developing with mocks on. In a production build `import.meta.env.DEV` is
// false, so this is always null and the demo module is dropped from the bundle.
const demo = import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === 'true' ? buildDemo() : null;

export const recalls: Recall[] = demo?.recalls ?? [];

export const patients: PatientSummary[] = demo?.patients ?? [];

// Appointments page: every booked visit (each carries its own day) and the free gaps between them.
export const agenda: Appointment[] = demo?.agenda ?? [];
export const openSlots: OpenSlot[] = demo?.openSlots ?? [];
// The optometrists who can be booked, by full name.
export const doctors: string[] = ['Dr. Jun Bueza', 'Dr. Daisie Bueza'];

export const receipts: Receipt[] = demo?.receipts ?? [];

export const jobOrders: JobOrder[] = demo?.jobOrders ?? [];

export const scans: Scan[] = demo?.scans ?? [];

export const stock: StockItem[] = demo?.stock ?? [];

// The test patient's past exams, added to the fake server's exams.
export const myExams: PastExam[] = demo?.myExams ?? [];
