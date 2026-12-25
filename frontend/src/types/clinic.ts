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
  // The Manila day staff last called or messaged them, and who.
  lastContactedOn: string | null;
  contactedBy?: string;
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
  // The employer's name for a company patient (field work); missing or null for everyone else.
  company?: string | null;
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

// An employer the clinic visits for field work. Times are ISO.
export interface Company {
  id: string;
  name: string;
  patientCount: number;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string;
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
  // The doctor's instructions for the patient.
  notes: string | null;
  // The branch of the exam it came from, by code ("PASAY"); none for an outside one or the patient's
  // own copy.
  branch?: string;
  // The doctor named on it, in the staff record only.
  doctorId?: string;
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

// One product's stock at one branch (GET /inventory). `low`: at or below its reorder level.
export interface StockRow {
  productId: string;
  sku: string;
  name: string;
  category: ProductCategory;
  price: number;
  branchId: string;
  quantity: number;
  reorderLevel: number;
  low: boolean;
}

// A product as an order picks it: its price and the stock at the branch.
export interface ProductChoice {
  id: string;
  name: string;
  // Shades are 'frame' on the server.
  category: ProductCategory;
  price: number;
  // Pieces on the shelf at the branch; null for what has no stock (a service such as the exam).
  inStock: number | null;
  // Typed in New order's Others (what was done and its amount): no product on the server.
  typed?: boolean;
}

export type PaymentMethod = 'cash' | 'gcash' | 'card' | 'salary_deduction';
// Senior and PWD stay apart (BIR); a peso discount with no type is saved as other.
export type DiscountType = 'senior' | 'pwd' | 'promo' | 'other';
// The lens type and options a patient picks for a lens item: a choice, with no price of its own.
export type LensOption =
  | 'single_vision'
  | 'double_vista'
  | 'progressive'
  | 'reading'
  | 'photochromic'
  | 'transition'
  | 'anti_radiation'
  | 'anti_uv'
  | 'blue_cut';

// Money moved on an order: a payment taken, or a refund given back.
interface MoneyLine {
  id: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  day: string;
  by: string | null;
}

// An order as Billing shows it: who, what was bought, every payment and refund. `paid` (from
// PatientOrder) is what was paid less what was refunded.
export interface Bill extends PatientOrder {
  patient: string;
  patientId: string;
  branchId: string;
  items: {
    name: string;
    category: ProductCategory;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    lensOptions: LensOption[];
  }[];
  subtotal: number;
  discount: number;
  discountType: DiscountType | null;
  // The senior or PWD ID number, or the promo code.
  discountReference: string | null;
  // What the server has no field for: the patient brought their own frame.
  notes: string | null;
  payments: MoneyLine[];
  refunds: (MoneyLine & { reason: string })[];
  refunded: number;
  // The Manila day it was cancelled, for a cancelled order.
  cancelledOn: string | null;
}

export type JobStage = 'Ordered' | 'In lab' | 'Ready' | 'Picked up';

export interface JobOrder {
  id: string;
  patient: string;
  item: string;
  stage: JobStage | 'Cancelled';
  // From the server: the patient's record, what is still owed at pickup, and the call fields as on
  // Appointment (a login means the app told them the glasses are ready).
  patientId?: string;
  balance?: number;
  hasAccount?: boolean;
  lastContactedOn?: string;
  contactedBy?: string;
  // The Manila day the glasses were handed over.
  pickedUpOn?: string;
  // A frame repair, at the repair shop rather than the lab.
  repair?: boolean;
  // When it was ordered, and when it last moved (sent, made ready): ISO times from the server.
  orderedAt?: string;
  movedAt?: string;
  // From the server too: its order (paid from the board at pickup) and the patient's phone for the
  // call button.
  orderId?: string;
  phone?: string | null;
}

// One eye: sphere, cylinder, axis.
export type Reading = [sphere: string, cylinder: string, axis: string];
// The reading add for each eye.
export type AddPair = [od: string, os: string];

export interface Scan {
  id: string;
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
  // What was written beside the numbers (empty when nothing was).
  text?: ExamText;
}

// An exam's written part: the complaint, each eye's visual acuity, the diagnosis and advice.
export type ExamText = Record<
  'chiefComplaint' | 'odVa' | 'osVa' | 'diagnosis' | 'recommendations',
  string
>;

// One of the signed-in patient's final exams (GET /me/exams): the Manila day, the branch code and
// the doctor's notes for them.
export interface Exam {
  id: string;
  day: string;
  doctor: string;
  branch: string;
  diagnosis: string | null;
  recommendations: string | null;
  od: Reading;
  os: Reading;
  add: AddPair;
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

// The end-of-day revenue report (GET /reports/revenue), worked out live when opened: admin, staff
// and doctors. Amounts in pesos.
export type ProductCategory =
  'frame' | 'shades' | 'lens' | 'contact_lens' | 'accessory' | 'solution' | 'service';

export interface RevenueReport {
  // "EOD-PASAY-20261214".
  reportNo: string;
  branch: { id: string; code: string; name: string };
  // "YYYY-MM-DD", Manila.
  date: string;
  generatedAt: string;
  // Who opened it (null: the nightly job).
  generatedBy: string | null;
  sales: {
    gross: number;
    discounts: number;
    net: number;
    orders: number;
    // Orders cancelled, and money given back, that day.
    cancelled: { count: number; amount: number };
    refunds: { count: number; amount: number };
  };
  // One row per product and price (before discounts); the screen groups them by category.
  // A line typed in Others has no product: productId and category are null, name is what was done.
  items: {
    productId: string | null;
    name: string;
    category: ProductCategory | null;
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

// One clinic branch, as GET /branches returns it.
export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string | null;
  phone: string | null;
  onlineBookingEnabled: boolean;
  // "17:00" in Manila: the clinic closes, and visits never checked in become no-shows.
  closingTime: string;
}

// The short form carried inside a user (login and GET /auth/me).
export type BranchRef = Pick<Branch, 'id' | 'code' | 'name'>;
