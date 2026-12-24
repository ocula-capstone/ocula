import { useState } from 'react';
import { Modal } from '@/components/Modal';
import { correctionBody } from '@/api/exams';
import { FormFooter, RxTermsFields } from '@/features/exams/ExamModals';
import { ReadingFields } from '@/features/exams/ReadingFields';
import { correctionStart, toSaved, type Correction } from '@/features/exams/rules';
import { useCorrection, useRefusal } from '@/features/exams/useExams';

const TITLE = { exam: 'Edit exam', prescription: 'Edit prescription' };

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
        {correction.kind === 'prescription' && (
          <RxTermsFields
            value={edited}
            error={boxes.expiresAt}
            onChange={(t) => setEdited({ ...edited, ...t })}
          />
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
