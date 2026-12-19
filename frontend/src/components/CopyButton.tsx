import { useState } from 'react';
import { outlineButton } from '@/components/buttons';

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
