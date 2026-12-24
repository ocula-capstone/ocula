import { signed } from '@/api/exams';

// The audit log in words: the "What" filter's choices (an action, or the start of several) and
// each action as the admin reads it.

export const ACTION_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'Everything' },
  { value: 'auth.', label: 'Sign-ins' },
  { value: 'user.', label: 'Staff accounts' },
  { value: 'user.reset_password', label: 'Staff password resets' },
  { value: 'patient.', label: 'Patient files and record views' },
  { value: 'patient.reset_password', label: 'Patient password resets' },
  { value: 'patient.view', label: 'Patient record views' },
  { value: 'appointment.', label: 'Visits' },
  { value: 'exam.', label: 'Exams' },
  { value: 'prescription.', label: 'Prescriptions' },
  { value: 'order.', label: 'Orders' },
  { value: 'payment.', label: 'Payments' },
  { value: 'refund.', label: 'Refunds' },
  { value: 'job_order.', label: 'Job orders' },
  { value: 'inventory.', label: 'Stock' },
  { value: 'product.', label: 'Items' },
  { value: 'schedule_change.', label: 'Doctors in' },
  { value: 'branch.', label: 'Branches' },
  { value: 'recall.', label: 'Recalls' },
  { value: 'company.', label: 'Companies' },
  { value: 'settings.', label: 'Clinic settings' },
];

const WORDS: Record<string, string> = {
  'auth.login': 'Signed in',
  'user.create': 'Created a staff account',
  'user.update': 'Changed a staff account',
  'user.enable': 'Enabled a staff account',
  'user.disable': 'Disabled a staff account',
  'branch.update': 'Changed a branch',
  'branch.booking_toggle': 'Turned online booking on or off',
  'recall.contacted': 'Contacted a patient for a recall',
  'recall.booked': 'Booked a recall visit',
  'recall.dismissed': 'Dismissed a recall',
  'user.reset_password': "Reset a staff member's password",
  'patient.create': 'Opened a patient file',
  'patient.update': 'Edited a patient file',
  'patient.update_self': 'Edited their own details',
  'patient.portal_access': 'Gave a patient an app login',
  'patient.reset_password': "Reset a patient's password",
  'patient.consent': 'Recorded the privacy consent',
  'patient.view': 'Viewed a patient record',
  'appointment.cancel': 'Cancelled a visit',
  'appointment.reschedule': 'Moved a visit',
  'appointment.no_show': 'Marked a no-show',
  'appointment.no_show_auto': 'Marked no-shows (nightly)',
  'appointment.no_show_undo': 'Undid a no-show',
  'appointment.field_check_in': 'Checked in a field visit',
  'exam.create': 'Started an exam',
  'exam.update': 'Changed exam readings',
  'exam.finalize': 'Finished an exam',
  'exam.delete': 'Deleted an exam',
  'exam.ocr': 'Read a slip photo',
  'exam.image_set': 'Attached a slip photo',
  'exam.image_remove': 'Removed a slip photo',
  'prescription.create': 'Saved a prescription',
  'prescription.update': 'Corrected a prescription',
  'order.create': 'Made an order',
  'order.update': 'Changed an order',
  'order.confirm': 'Confirmed an order',
  'order.cancel': 'Cancelled an order',
  'payment.create': 'Took a payment',
  'refund.create': 'Gave a refund',
  'job_order.create': 'Made a job order',
  'job_order.update': 'Changed a job order',
  'job_order.status': 'Moved a job order',
  'job_order.release': 'Handed over glasses',
  'inventory.receive': 'Received stock',
  'inventory.adjust': 'Counted stock',
  'inventory.transfer': 'Sent stock to the other branch',
  'inventory.reorder_level': 'Changed a reorder level',
  'product.create': 'Added an item',
  'product.update': 'Changed an item',
  'schedule_change.create': 'Changed the doctor in',
  'schedule_change.delete': 'Undid a doctor change',
  'settings.update': 'Changed the clinic settings',
  'company.create': 'Added a company',
  'company.rename': 'Renamed a company',
  'company.merge': 'Merged companies',
  'company.delete': 'Removed a company',
};

// "Reset a patient's password"; an action with no words yet shows as the server names it.
export const actionWords = (action: string) => WORDS[action] ?? action;

const FIELD_WORDS: Record<string, string> = {
  odSphere: 'OD sphere',
  odCylinder: 'OD cylinder',
  odAxis: 'OD axis',
  odAdd: 'OD add',
  osSphere: 'OS sphere',
  osCylinder: 'OS cylinder',
  osAxis: 'OS axis',
  osAdd: 'OS add',
  pd: 'PD',
  odVa: 'OD VA',
  osVa: 'OS VA',
  chiefComplaint: 'Complaint',
  diagnosis: 'Diagnosis',
  recommendations: 'Recommendations',
  type: 'Lens',
  expiresAt: 'Expires',
  notes: 'Notes',
  prescribedBy: 'Doctor',
  status: 'Status',
};
const LENS: Record<string, string> = { spectacles: 'Glasses', contact_lens: 'Contact lenses' };
const valueWords = (field: string, v: unknown) =>
  v === null || v === undefined || v === ''
    ? '—'
    : typeof v === 'number' && /Sphere|Cylinder|Add/.test(field)
      ? signed(v)
      : (LENS[String(v)] ?? String(v));

// What an edit changed, as the server logs it ({ field: { from, to } }): "OD sphere -1.25 → -1.50 ·
// Notes — → Wear for reading". Empty for any other data.
export function changeWords(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const changes = Object.entries(data).filter(
    ([, c]) => c !== null && typeof c === 'object' && 'from' in c && 'to' in c,
  );
  return changes
    .map(
      ([f, { from, to }]) => `${FIELD_WORDS[f] ?? f} ${valueWords(f, from)} → ${valueWords(f, to)}`,
    )
    .join(' · ');
}

// Where an entry's subject can be seen by the admin: the patient's record, or the page it was
// changed on. Orders, job orders and exams have no admin page, so they have no link.
export function entryLink(e: { entity: string; entityId: string | null }): string | null {
  if (e.entity === 'patient')
    return e.entityId ? `/admin/patients/${e.entityId}` : '/admin/patients';
  const pages: Record<string, string> = {
    user: '/admin/users',
    product: '/admin/inventory',
    appointment: '/admin/appointments',
    schedule_change: '/admin/branches',
    branch: '/admin/branches',
    company: '/admin/companies',
    settings: '/admin/settings',
  };
  return pages[e.entity] ?? null;
}
