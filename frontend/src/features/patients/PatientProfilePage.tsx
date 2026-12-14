import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { textLink } from '@/components/buttons';
import { ErrorState } from '@/components/EmptyState';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import type { BookingStart } from '@/features/appointments/booking';
import { StaffBookingModal } from '@/features/appointments/StaffBookingModal';
import { useAuth } from '@/features/auth/authContext';
import { FinalPrescriptionModal, OutsidePrescriptionModal } from '@/features/exams/ExamModals';
import { BillModal } from '@/features/orders/BillModal';
import { NewOrderModal } from '@/features/orders/NewOrderModal';
import { ReceiptPreview } from '@/features/orders/ReceiptPreview';
import { usePatientBills } from '@/features/orders/useBilling';
import { formatLastVisit } from '@/features/patients/format';
import {
  EditDetailsDialog,
  GiveLoginDialog,
  ResetPasswordDialog,
} from '@/features/patients/PatientDialogs';
import {
  Details,
  Exams,
  Orders,
  Prescriptions,
  Recalls,
  Visits,
} from '@/features/patients/PatientSections';
import { usePatientProfile } from '@/features/patients/usePatientProfile';
import { manilaToday } from '@/lib/dates';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Scan } from '@/types/clinic';

// The window open over the record, one at a time.
type Open =
  | { kind: 'edit' | 'login' | 'reset' | 'outside' | 'order' }
  | { kind: 'bill' | 'receipt'; orderId: string }
  | { kind: 'book'; start: BookingStart }
  | { kind: 'finish'; exam: Scan };

// One patient's whole file (GET /patients/:id/history), opened from the patient list: prescriptions,
// exams, visits, orders (staff only) and recalls from both branches, newest first. Staff book, edit
// the file, manage its login, make and open its orders and work its recalls; doctors finish draft exams; both add a
// prescription brought from another clinic. On a phone the
// sections stack, prescriptions first.
export function PatientProfilePage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const { data, error, refetch } = usePatientProfile(id);
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const orderId = open && 'orderId' in open ? open.orderId : '';
  const bill = usePatientBills(id, orderId !== '').find((b) => b.id === orderId);

  const back = (
    <Link to=".." relative="path" className={cn(textLink, 'self-start')}>
      ← Patient records
    </Link>
  );
  if (!data)
    return (
      <>
        {back}
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : (
          <p className="text-sm text-subtle">Loading the record…</p>
        )}
      </>
    );

  const { patient, summary } = data;
  const today = manilaToday();
  const isStaff = user?.role === 'staff';
  const isDoctor = user?.role === 'optometrist';
  const book = (start: BookingStart) => setOpen({ kind: 'book', start });

  return (
    <>
      {back}
      <PageHeader
        title={patient.name}
        description={[
          patient.code,
          plural(summary.visits, 'visit'),
          `Last visit: ${formatLastVisit(summary.lastVisit, today)}`,
        ].join(' · ')}
        actions={
          isStaff && (
            <PrimaryAction
              label="Book appointment"
              onClick={() => book({ day: today, patient: patient.name, patientId: patient.id })}
            />
          )
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Prescriptions
            profile={data}
            today={today}
            onAdd={isStaff || isDoctor ? () => setOpen({ kind: 'outside' }) : undefined}
          />
          <Exams
            profile={data}
            today={today}
            onFinish={isDoctor ? (exam) => setOpen({ kind: 'finish', exam }) : undefined}
          />
          <Visits visits={data.visits} today={today} />
          {data.orders && (
            <Orders
              profile={data}
              today={today}
              onAdd={isStaff ? () => setOpen({ kind: 'order' }) : undefined}
              onOpen={isStaff ? (orderId) => setOpen({ kind: 'bill', orderId }) : undefined}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Details
            profile={data}
            today={today}
            actions={
              isStaff
                ? {
                    onEdit: () => setOpen({ kind: 'edit' }),
                    onGiveLogin: () => setOpen({ kind: 'login' }),
                    onResetPassword: () => setOpen({ kind: 'reset' }),
                  }
                : undefined
            }
          />
          <Recalls profile={data} today={today} onBook={isStaff ? book : undefined} />
        </div>
      </div>

      {open?.kind === 'edit' && <EditDetailsDialog patient={patient} onClose={close} />}
      {open?.kind === 'login' && <GiveLoginDialog patient={patient} onClose={close} />}
      {open?.kind === 'reset' && <ResetPasswordDialog patient={patient} onClose={close} />}
      {open?.kind === 'outside' && (
        <OutsidePrescriptionModal patientId={patient.id} patient={patient.name} onClose={close} />
      )}
      {open?.kind === 'book' && <StaffBookingModal start={open.start} onClose={close} />}
      {open?.kind === 'order' && (
        <NewOrderModal
          forPatient={{ id: patient.id, code: patient.code, name: patient.name }}
          onClose={close}
        />
      )}
      {open?.kind === 'bill' && bill && (
        <BillModal
          bill={bill}
          onReceipt={() => setOpen({ kind: 'receipt', orderId: bill.id })}
          onClose={close}
        />
      )}
      {open?.kind === 'receipt' && bill && <ReceiptPreview bill={bill} onClose={close} />}
      {open?.kind === 'finish' && user && (
        <FinalPrescriptionModal
          scan={open.exam}
          // The exam's doctor, or the doctor signed in, is named on the prescription.
          doctors={[
            ...(open.exam.doctorId && open.exam.doctor
              ? [{ id: open.exam.doctorId, name: open.exam.doctor }]
              : []),
            ...(open.exam.doctorId === user.id ? [] : [{ id: user.id, name: user.fullName }]),
          ]}
          onClose={close}
        />
      )}
    </>
  );
}
