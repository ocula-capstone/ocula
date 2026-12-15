import { errorMessage } from '@/api/client';
import { primaryButton } from '@/components/buttons';
import { useAuth } from '@/features/auth/authContext';
import { useCheckDay, useDayCheck } from '@/features/reports/useDayCheck';
import { formatManilaTime, formatShortDate, manilaDayKey } from '@/lib/dates';

// Above a day's report: who checked it and when, or "Not checked yet" with Checked. Staff do not
// print the sheet, so this is the day's check. A day not saved yet is saved first (staff and the
// admin); a doctor can check it once it is saved (at 9 PM, or by staff).
export function CheckedBar({ branchId, date }: { branchId: string; date: string }) {
  const { user } = useAuth();
  const { saved, isLoading, error } = useDayCheck(branchId, date);
  const check = useCheckDay();
  const canSave = user?.role === 'admin' || user?.role === 'staff';
  const by = saved?.checkedBy;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
      <p role="status" className="text-sm text-ink">
        {isLoading
          ? 'Loading the check…'
          : error
            ? errorMessage(error)
            : by && saved?.checkedAt
              ? `Checked by ${by.fullName}, ${formatShortDate(manilaDayKey(saved.checkedAt))}, ${formatManilaTime(saved.checkedAt)}`
              : !saved && !canSave
                ? 'Not checked yet. Staff can check it today; it is saved for you at 9 PM.'
                : 'Not checked yet'}
      </p>
      {!isLoading && !error && !by && (saved || canSave) && (
        <button
          type="button"
          disabled={check.isPending}
          onClick={() => check.mutate({ branchId, date, saved })}
          className={primaryButton}
        >
          {check.isPending ? 'Saving…' : 'Checked'}
        </button>
      )}
      {check.error && (
        <p role="alert" className="w-full text-sm text-danger-ink">
          {errorMessage(check.error)}
        </p>
      )}
    </div>
  );
}
