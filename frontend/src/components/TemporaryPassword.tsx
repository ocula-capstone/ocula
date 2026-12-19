import { primaryButton } from '@/components/buttons';
import { CopyButton } from '@/components/CopyButton';
import { ModalFooter } from '@/components/Modal';

// The one-time password to hand to a patient or a staff member. The server never shows it again.
// They must change it when they first sign in, except a new staff account when the clinic settings
// turn that off (`mustChange`).
export function TemporaryPassword({
  name,
  password,
  mustChange = true,
  onClose,
}: {
  name: string;
  password: string;
  mustChange?: boolean;
  onClose: () => void;
}) {
  return (
    <>
      <p className="text-sm text-subtle">
        Give this one-time password to {name}. It is shown only once
        {mustChange ? ', and they must change it when they first sign in.' : '.'}
      </p>
      <p className="mt-4 rounded-xl bg-page p-4 text-center font-mono text-2xl font-bold tracking-wider text-ink select-all">
        {password}
      </p>
      <ModalFooter>
        <CopyButton text={password} />
        <button type="button" onClick={onClose} className={primaryButton}>
          Done
        </button>
      </ModalFooter>
    </>
  );
}
