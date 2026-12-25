import { useState } from 'react';
import { FormField, FormTextArea } from '@/components/FormField';
import { Modal } from '@/components/Modal';
import { correctionBody } from '@/api/exams';
import { DoctorMenu, FormFooter, RxTermsFields } from '@/features/exams/ExamModals';
import { ReadingFields } from '@/features/exams/ReadingFields';
import {
  correctionStart,
  prescriberChoices,
  toSaved,
  type Correction,
} from '@/features/exams/rules';
import { useCorrection, useRefusal } from '@/features/exams/useExams';
import { usePublicDoctors } from '@/features/schedules/useDoctorHours';
import type { ExamText } from '@/types/clinic';

const TITLE = { exam: 'Edit exam', prescription: 'Edit prescription' };
const EXAM_TEXT: [keyof ExamText, string][] = [
  ['odVa', 'Right eye (OD) VA'],
  ['osVa', 'Left eye (OS) VA'],
  ['chiefComplaint', 'Chief complaint'],
  ['diagnosis', 'Diagnosis'],
  ['recommendations', 'Recommendations'],
];

// Edit on a final exam or a prescription (optometrists and the admin): the boxes start as saved,
// each change is marked, and only what changed is sent (nothing changed: Save stays off). Mount it
// only while open.
export function CorrectionModal({
  correction,
  patient,
  onClose,
}: {
  correction: Correction;
  patient: string;
  onClose: () => void;
}) {
  const saved = correctionStart(correction);
  const [edited, setEdited] = useState(saved);
  const { error, boxes, refused } = useRefusal();
  const correct = useCorrection();
  const { doctors } = usePublicDoctors();
  const body = correctionBody(correction.kind, saved, { ...edited, ...toSaved(edited) });
  return (
    <Modal onClose={onClose} title={TITLE[correction.kind]} description={patient}>
      <div className="flex flex-col gap-5">
        <ReadingFields
          value={edited}
          machine={saved}
          errors={boxes}
          onChange={(r) => setEdited({ ...edited, ...r })}
        />
        {correction.kind === 'exam' && (
          <div className="grid gap-4 sm:grid-cols-2">
            {EXAM_TEXT.map(([key, label]) => (
              <FormField
                key={key}
                label={label}
                name={key}
                value={edited[key]}
                error={boxes[key]}
                onChange={(e) => setEdited({ ...edited, [key]: e.target.value })}
              />
            ))}
          </div>
        )}
        {correction.kind === 'prescription' && (
          <>
            <RxTermsFields
              value={edited}
              error={boxes.expiresAt}
              onChange={(t) => setEdited({ ...edited, ...t })}
            />
            <FormTextArea
              label="Notes"
              name="notes"
              value={edited.notes}
              error={boxes.notes}
              onChange={(e) => setEdited({ ...edited, notes: e.target.value })}
            />
            <DoctorMenu
              label="Prescribed by"
              doctors={prescriberChoices(correction.record, doctors)}
              value={edited.prescribedById}
              onChange={(prescribedById) => setEdited({ ...edited, prescribedById })}
            />
          </>
        )}
      </div>
      <FormFooter
        error={error}
        label={correct.isPending ? 'Saving…' : 'Save changes'}
        disabled={Object.keys(body).length === 0 || correct.isPending}
        onCancel={onClose}
        onSave={() =>
          correct.mutate({ correction, body }, { onSuccess: onClose, onError: refused })
        }
      />
    </Modal>
  );
}
