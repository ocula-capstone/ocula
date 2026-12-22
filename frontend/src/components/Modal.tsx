import { Dialog } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { dangerButton, outlineButton } from '@/components/buttons';
import { cn } from '@/lib/utils';

// A padded box in the middle of the screen over a dimmed page. Focus stays inside it; Escape, the
// close button or a click outside call `onClose`. Mount it only while it is open. For a task that
// needs the desk's full attention. Printed (a receipt or the EOD report preview), only its content
// goes on paper.
const ON_PAPER =
  'print:static print:max-h-none print:w-auto print:max-w-none print:translate-x-0 print:translate-y-0 print:overflow-visible print:rounded-none print:border-0 print:p-0 print:shadow-none';

export function Modal({
  onClose,
  title,
  description,
  className,
  flush,
  compact,
  children,
}: {
  onClose: () => void;
  title: string;
  description?: string;
  className?: string;
  // No padding around the content: the caller lays out its own sections edge to edge under a
  // ruled header.
  flush?: boolean;
  // No visible header: the content brings its own heading, and only the close button shows. The
  // title stays for screen readers.
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open, { reason, event }) =>
        // The second click of a double click that opened it lands outside it: not a close.
        !open && !(reason === 'outside-press' && (event as MouseEvent).detail > 1) && onClose()
      }
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-navy-900/50 print:hidden transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none" />
        <Dialog.Popup
          className={cn(
            'fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-line bg-surface shadow-xl outline-none transition-[opacity,scale] duration-150 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none',
            !flush && 'p-5 lg:p-6',
            ON_PAPER,
            className,
          )}
        >
          {compact && (
            <>
              <Dialog.Title className="sr-only">{title}</Dialog.Title>
              <Dialog.Close
                aria-label="Close"
                className="absolute top-3 right-3 z-10 grid size-11 print:hidden place-items-center rounded-lg text-subtle outline-none hover:bg-page hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link lg:size-9"
              >
                <X aria-hidden className="size-5" />
              </Dialog.Close>
            </>
          )}
          {!compact && (
            <div
              className={cn(
                'flex items-start justify-between gap-4 print:hidden',
                flush ? 'border-b border-line px-6 py-5' : 'mb-4',
              )}
            >
              <div>
                <Dialog.Title className="text-lg font-bold text-ink">{title}</Dialog.Title>
                {description && (
                  <Dialog.Description className="mt-1 text-sm text-subtle">
                    {description}
                  </Dialog.Description>
                )}
              </div>
              <Dialog.Close
                aria-label="Close"
                className={cn(
                  'grid size-11 shrink-0 place-items-center rounded-lg text-subtle outline-none hover:bg-page hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-link lg:size-9',
                  !flush && '-mt-1 -mr-2',
                )}
              >
                <X aria-hidden className="size-5" />
              </Dialog.Close>
            </div>
          )}
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// The buttons under a modal's content, at the right.
export function ModalFooter({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex flex-wrap justify-end gap-2">{children}</div>;
}

// A question before a step that cannot be taken back ("Cancel this visit?"): Keep, or the red
// confirm. `children` go above the buttons (a reason to pick or type). The caller closes it after
// confirming, or keeps it open to show the outcome.
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  keepLabel = 'Keep',
  disabled,
  onConfirm,
  onClose,
  children,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  keepLabel?: string;
  // The confirm cannot be pressed yet (nothing picked, or the request is on its way).
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Modal title={title} description={description} onClose={onClose}>
      {children}
      <ModalFooter>
        <button type="button" onClick={onClose} className={outlineButton}>
          {keepLabel}
        </button>
        <button type="button" disabled={disabled} onClick={onConfirm} className={dangerButton}>
          {confirmLabel}
        </button>
      </ModalFooter>
    </Modal>
  );
}
