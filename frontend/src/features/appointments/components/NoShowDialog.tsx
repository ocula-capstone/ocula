import { Modal } from '@/components/common/Modal';
import { markNoShow } from '@/features/appointments/store';
import { cn } from '@/lib/utils';
import type { Appointment } from '@/types/clinic';

const button =
  'inline-flex h-11 items-center justify-center rounded-[10px] px-5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';

// "Mark as no-show?": one confirm, because a no-show cannot be taken back. Mount it only for the
// visit being marked.
export function NoShowDialog({ visit, onClose }: { visit: Appointment; onClose: () => void }) {
  return (
    <Modal
      open
      onOpenChange={(open) => !open && onClose()}
      title="Mark as no-show?"
      description={`${visit.patient}, ${visit.time}. This cannot be undone.`}
    >
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className={cn(button, 'border border-slate-300 bg-surface text-ink hover:bg-page')}
        >
          Keep visit
        </button>
        <button
          type="button"
          onClick={() => {
            markNoShow(visit.id);
            onClose();
          }}
          className={cn(button, 'bg-red-700 text-white hover:bg-red-800')}
        >
          Mark as no-show
        </button>
      </div>
    </Modal>
  );
}
