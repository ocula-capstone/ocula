// The clinic's day-to-day records as the screens use them. The API phases will align these
// with the backend contract; until then the demo rows in src/mocks/demo.ts fill them.

export type VisitStatus =
  | 'Pending'
  | 'Booked'
  | 'Waiting'
  | 'In exam'
  | 'Exam done'
  | 'Completed'
  | 'No-show'
  | 'Cancelled';

export interface Appointment {
  id: string;
  patient: string;
  // The patient record's id ("P-001284"); missing for rows made before the record is saved.
  patientId?: string;
  // The branch the visit is at, by code ("PASAY"); a time is only taken within its own branch.
  branch: string;
  // The Manila calendar day, "YYYY-MM-DD", and the time as the desk reads it, "5:45 PM".
  day: string;
  time: string;
  service: string;
  // null until a doctor is picked ("Any doctor").
  doctor: string | null;
  // The doctor's id on the server, so a reschedule or rebook starts on the same doctor.
  doctorId?: string;
  // Anything extra the desk wants to see under the service, e.g. "JO #1038".
  note?: string;
  status: VisitStatus;
  // For a cancelled visit: who cancelled it, and the day it was cancelled ("YYYY-MM-DD").
  cancelledBy?: 'patient' | 'clinic' | 'other';
  cancelledOn?: string;
  // For the To call list: the patient's phone, whether they have a login (the app reminds them),
  // and the last call about this visit (Manila day and who called).
  phone?: string;
  hasAccount?: boolean;
  lastContactedOn?: string;
  contactedBy?: string;
}

// One bookable time with one doctor, from the doctors' schedules on the server. `startsAt` (ISO) is
// sent back as is when booking it.
export interface Slot {
  startsAt: string;
  // "9:30 AM", Manila.
  time: string;
  doctorId: string;
  doctor: string;
  available: boolean;
}

// A free bookable gap in a day's schedule.
export interface OpenSlot {
  id: string;
  branch: string;
  day: string;
  time: string;
  minutes: number;
}

// Where a recall stands on the server: still to do (pending), told by the app or a call (notified),
// a visit booked (booked), or closed without one (dismissed).
export type RecallState = 'pending' | 'notified' | 'booked' | 'dismissed';

// A patient due for a checkup, as GET /recalls sends it.
export interface Recall {
  id: string;
  patientId: string;
  patient: string;
  phone: string | null;
  // The patient has a login, so the server tells them in the app.
  hasAccount: boolean;
  reason: string;
  // The Manila day the checkup is due ("YYYY-MM-DD"), and how many days ago that was (negative when
  // still ahead).
  dueDate: string;
  daysOverdue: number;
  state: RecallState;
  // The Manila day staff last called or messaged them.
  lastContactedOn: string | null;
}

// One patient as the patient list shows it (built from GET /patients).
export interface PatientSummary {
  // The record's id, used in links and requests.
  id: string;
  // "P-001284", the number staff read and say.
  code: string;
  name: string;
  // The contact number as the API stores it ("+639175550101"), or null when none is on file.
  phone: string | null;
  // The Manila day of the last visit they checked in for ("YYYY-MM-DD"), or null before any.
  lastVisit: string | null;
  // The Manila day of the next open recall ("YYYY-MM-DD"), or null when none is planned.
  nextRecall: string | null;
  // The home branch's full name ("MRB Optical Clinic Pasay"), or null when none is set.
  branch: string | null;
  // Pesos still owed; 0 when nothing is due.
  balance: number;
  // Total visits to the clinic so far.
  visits: number;
}

// One patient's whole file, both branches, newest first (GET /patients/:id/history). Doctors get
// orders and balance as null (no access to money).
export interface PatientProfile {
  patient: PatientDetails;
  summary: {
    visits: number;
    // Manila days ("YYYY-MM-DD").
    lastVisit: string | null;
    nextRecall: string | null;
    balance: number | null;
    // The newest prescription that has not expired.
    currentPrescriptionId: string | null;
  };
  visits: Appointment[];
  exams: Scan[];
  prescriptions: Prescription[];
  orders: PatientOrder[] | null;
  recalls: Recall[];
}

export interface PatientDetails {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  birthDate: string | null;
  sex: 'Male' | 'Female' | null;
  address: string | null;
  occupation: string | null;
  company: string | null;
  notes: string | null;
  // The home branch's full name.
  branch: string | null;
  // The portal login, or null when the patient has none.
  account: { email: string | null; phone: string | null; isActive: boolean } | null;
}

export interface Prescription {
  id: string;
  // Manila day it was issued, and the day it expires (null: no expiry set).
  day: string;
  expiresOn: string | null;
  isExpired: boolean;
  // Brought in from another clinic (not from one of our exams).
  outside: boolean;
  contactLens: boolean;
  doctor: string | null;
  od: Reading;
  os: Reading;
  add: AddPair;
  pd: string;
}

export interface PatientOrder {
  id: string;
  code: string;
  status: 'Draft' | 'Confirmed' | 'Completed' | 'Cancelled';
  // Manila day it was made.
  day: string;
  total: number;
  paid: number;
  balance: number;
  // Where the glasses are, or null when the order has no job order.
  job: JobStage | 'Cancelled' | null;
}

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

export type JobStage = 'Ordered' | 'In lab' | 'Ready' | 'Picked up';

export interface JobOrder {
  id: string;
  patient: string;
  item: string;
  stage: JobStage | 'Cancelled';
  // "today", "Nov 28": when the lab promised it.
  due: string;
  // Running late at the lab.
  delayed?: boolean;
  // From the server: the patient's record, what is still owed at pickup, and the call fields as on
  // Appointment (a login means the app told them the glasses are ready).
  patientId?: string;
  balance?: number;
  hasAccount?: boolean;
  lastContactedOn?: string;
  contactedBy?: string;
}

// One eye: sphere, cylinder, axis.
export type Reading = [sphere: string, cylinder: string, axis: string];
// The reading add for each eye.
export type AddPair = [od: string, os: string];

export interface Scan {
  id: string;
  // The visit this reading belongs to, once a reading was added to one.
  visitId?: string;
  patient: string;
  // The branch the scan was taken at, by code ("PASAY").
  branch: string;
  // The Manila day it was taken ("YYYY-MM-DD"), for an exam from the server.
  day?: string;
  time: string;
  od: Reading;
  os: Reading;
  add?: AddPair;
  pd?: string;
  status: 'Needs review' | 'Exam done';
  // The optometrist responsible for the exam (named on its prescription unless another is chosen).
  doctorId?: string;
  doctor?: string;
  // A photo of the machine slip is attached.
  hasPhoto?: boolean;
}

export interface StockItem {
  sku: string;
  item: string;
  category: 'Frames' | 'Lenses' | 'Contact lenses' | 'Solutions';
  qty: number;
  // At or below this count the item needs restocking.
  min: number;
}

export interface Exam {
  id: string;
  date: string;
  doctor: string;
  branch: string;
  diagnosis: string;
  rx: { eye: string; reading: Reading }[];
  pd: string;
}

// One of the signed-in person's notifications (GET /me/notifications). `type` is the server's, e.g.
// "appointment_confirmed"; `at` is when it was sent (ISO).
export interface Notice {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  at: string;
}

// The end-of-day revenue report (GET /reports/revenue, proposed to Renz): admin, staff and doctors.
// Amounts in pesos.
export type ProductCategory =
  'frame' | 'lens' | 'contact_lens' | 'accessory' | 'solution' | 'service';
export type PaymentMethod = 'cash' | 'gcash' | 'card';
export type DiscountType = 'senior' | 'pwd' | 'promo' | 'other';

export interface RevenueReport {
  reportNo: string;
  branch: { id: string; name: string };
  // "YYYY-MM-DD", Manila.
  date: string;
  generatedAt: string;
  // null when the nightly job made it.
  generatedBy: string | null;
  sales: {
    gross: number;
    discounts: number;
    net: number;
    orders: number;
    cancelled: { count: number; amount: number };
    refunds: number;
  };
  // One row per product and price (before discounts); the screen groups them by category.
  items: {
    productId: string;
    name: string;
    category: ProductCategory;
    quantity: number;
    unitPrice: number;
    amount: number;
  }[];
  discountsByType: { type: DiscountType; count: number; amount: number }[];
  collections: {
    total: number;
    count: number;
    byMethod: { method: PaymentMethod; count: number; amount: number }[];
  };
  receivables: {
    opening: number;
    newCredit: number;
    collectedOnEarlier: number;
    closing: number;
    aging: { current: number; days31to60: number; days61to90: number; over90: number };
  };
}
