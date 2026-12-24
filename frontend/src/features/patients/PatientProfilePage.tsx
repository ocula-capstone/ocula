import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { outlineButton, textLink } from '@/components/buttons';
import { ErrorState, Loading } from '@/components/Panel';
import { PageHeader, PrimaryAction } from '@/components/PageHeader';
import { Prescriptions } from '@/components/Prescriptions';
import type { BookingStart } from '@/features/appointments/booking';
import { StaffBookingModal } from '@/features/appointments/BookingModal';
import { useAuth } from '@/features/auth/authContext';
import {
  correctsRecords,
  examinesPatients,
  managesPatients,
  worksFrontDesk,
  formatLastVisit,
} from '@/features/patients/rules';
import { CorrectionModal } from '@/features/exams/CorrectionModal';
import { FinalPrescriptionModal, OutsidePrescriptionModal } from '@/features/exams/ExamModals';
import type { Correction } from '@/features/exams/rules';
import { BillModal } from '@/features/orders/BillModal';
import { NewOrderModal } from '@/features/orders/NewOrderModal';
import { useOpenBill } from '@/features/orders/useOrders';
import {
  EditDetailsDialog,
  GiveLoginDialog,
  ResetPasswordDialog,
} from '@/features/patients/PatientDialogs';
import { Details, Exams, Orders, Recalls, Visits } from '@/features/patients/PatientSections';
import { usePatientProfile } from '@/features/patients/usePatientList';
import { manilaToday } from '@/lib/dates';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Scan } from '@/types/clinic';

// The window open over the record, one at a time (an order opens in its own, from useOpenBill).
type Open =
  | { kind: 'edit' | 'login' | 'reset' | 'outside' | 'order' }
  | { kind: 'book'; start: BookingStart }
  | { kind: 'finish'; exam: Scan }
  | { kind: 'correct'; correction: Correction };

// One patient's whole file (GET /patients/:id/history), opened from the patient list:
// prescriptions, exams, visits, orders (staff only) and recalls from both branches, newest first.
// Staff book, edit the file, manage its login, make and open its orders and work its recalls;
// doctors finish draft exams; both add a prescription brought from another clinic; doctors and the
// admin correct final exams and prescriptions; staff and the admin print the record. On a phone the
// sections stack, prescriptions first.
export function PatientProfilePage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const { data, error, refetch } = usePatientProfile(id);
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const { bill, openBill, closeBill } = useOpenBill();

  const back = (
    <Link to=".." relative="path" className={cn(textLink, 'self-start print:hidden')}>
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
          <Loading>Loading the record…</Loading>
        )}
      </>
    );

  const { patient, summary } = data;
  const today = manilaToday();
  const isStaff = worksFrontDesk(user?.role);
  const isDoctor = examinesPatients(user?.role);
  const managesFile = managesPatients(user?.role);
  const corrects = correctsRecords(user?.role);
  const correct = (correction: Correction) => setOpen({ kind: 'correct', correction });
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
          managesFile && (
            <div className="flex gap-2 print:hidden">
              {/* A patient's request for their data (Data Privacy Act): the page prints as the copy. */}
              <button type="button" onClick={() => window.print()} className={outlineButton}>
                Print record
              </button>
              {isStaff && (
                <PrimaryAction
                  label="Book appointment"
                  onClick={() => book({ day: today, patient: patient.name, patientId: patient.id })}
                />
              )}
            </div>
          )
        }
      />
      {/* Printed, the record keeps its facts and drops every button. */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] print:[&_button]:hidden">
        <div className="flex min-w-0 flex-col gap-4">
          <Prescriptions
            prescriptions={data.prescriptions}
            current={data.summary.currentPrescriptionId}
            today={today}
            onAdd={isStaff || isDoctor ? () => setOpen({ kind: 'outside' }) : undefined}
            onEdit={corrects ? (record) => correct({ kind: 'prescription', record }) : undefined}
          />
          <Exams
            profile={data}
            today={today}
            onFinish={isDoctor ? (exam) => setOpen({ kind: 'finish', exam }) : undefined}
            onEdit={corrects ? (record) => correct({ kind: 'exam', record }) : undefined}
          />
          <Visits visits={data.visits} today={today} />
          {data.orders && (
            <Orders
              profile={data}
              today={today}
              onAdd={isStaff ? () => setOpen({ kind: 'order' }) : undefined}
              onOpen={isStaff ? openBill : undefined}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Details
            profile={data}
            today={today}
            actions={
              managesFile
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
      {bill && <BillModal bill={bill} onClose={closeBill} />}
      {open?.kind === 'correct' && (
        <CorrectionModal correction={open.correction} patient={patient.name} onClose={close} />
      )}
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
