import { useState } from 'react';
import { outlineButton, primaryButton } from '@/components/buttons';
import { ModalFooter } from '@/components/Modal';

// Copies `text` and says so. No clipboard on plain http, and the browser may refuse: keep the text
// selectable on screen beside it.
export function CopyButton({
  text,
  label = 'Copy',
  copiedLabel = 'Copied',
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard
          ?.writeText(text)
          .then(() => setCopied(true))
          .catch(() => {})
      }
      className={outlineButton}
    >
      {copied ? copiedLabel : label}
    </button>
  );
}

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
