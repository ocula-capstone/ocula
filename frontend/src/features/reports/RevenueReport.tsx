import { BadgePercent, HandCoins, ShoppingBag, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';
import { Panel } from '@/components/Panel';
import { StatCard } from '@/components/StatCard';
import {
  changeWords,
  DISCOUNT_LINE,
  formatPercent,
  quantityWords,
  categoryTotals,
  discountRate,
  percent,
  checkedWords,
  savesDayCheck,
} from '@/features/reports/rules';
import { dayToDate, formatManilaTime } from '@/lib/dates';
import { METHOD } from '@/lib/format';
import { formatPeso, formatPesoShort } from '@/lib/money';
import { cn } from '@/lib/utils';
import type { RevenueReport as Report } from '@/types/clinic';
import { errorMessage } from '@/api/client';
import { primaryButton } from '@/components/buttons';
import { useAuth } from '@/features/auth/authContext';
import { useCheckDay, useDayCheck } from '@/features/reports/useRevenueReport';

// The end-of-day revenue report itself: header, summary cards, the seven sections and the sign-off.
// Shown on the admin's Reports page and in the dashboard's EOD preview, and printed as it is.

const fullDay = new Intl.DateTimeFormat('en-US', { dateStyle: 'full' });
// An amount added or taken off, signed on the amount itself: "+₱4,200.00", "−₱1,500.00".
const added = (amount: number) => `+${formatPeso(amount)}`;
const deducted = (amount: number) => `−${formatPeso(amount)}`;

export function RevenueReport({ report: r, actions }: { report: Report; actions?: ReactNode }) {
  const categories = categoryTotals(r.items, r.sales.gross);
  const itemCount = r.items.reduce((n, i) => n + i.quantity, 0);
  const { aging } = r.receivables;
  return (
    <div className="space-y-4 text-ink print:space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs text-subtle">
            {r.branch.name} · {r.reportNo}
          </p>
          <h2 className="text-2xl font-bold tracking-tight">End-of-day revenue report</h2>
          <p className="text-sm text-subtle">
            {fullDay.format(dayToDate(r.date))} · Generated {formatManilaTime(r.generatedAt)}
            {r.generatedBy ? ` by ${r.generatedBy}` : ' by the nightly job'}
          </p>
        </div>
        {actions && <div className="flex gap-2 print:hidden">{actions}</div>}
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
        <StatCard
          label="Net sales"
          icon={ShoppingBag}
          value={formatPesoShort(r.sales.net)}
          inlineNote={`${r.sales.orders} orders${r.sales.orders ? ` · avg ${formatPesoShort(Math.round(r.sales.net / r.sales.orders))}` : ''}`}
        />
        <StatCard
          label="Collections"
          icon={Wallet}
          value={formatPesoShort(r.collections.total)}
          inlineNote={`${r.collections.count} payments`}
        />
        <StatCard
          label="Discounts"
          icon={BadgePercent}
          value={formatPesoShort(r.sales.discounts)}
          inlineNote={`${formatPercent(discountRate(r.sales))} of gross sales`}
        />
        <StatCard
          label="Unpaid balances"
          icon={HandCoins}
          value={formatPesoShort(r.receivables.closing)}
          inlineNote={`${changeWords(r.receivables.closing - r.receivables.opening)} today`}
          warm
        />
      </div>

      <Section title="1. Sales by category">
        <Rows
          head={['Category', 'Qty', 'Amount', '% of sales']}
          rows={[
            ...categories.map((c) => ({
              cells: [
                c.label,
                quantityWords(c.category, c.quantity),
                formatPeso(c.amount),
                formatPercent(c.share),
              ],
            })),
            { cells: ['Gross sales', '', formatPeso(r.sales.gross), '100%'] },
            { cells: ['Discounts', '', deducted(r.sales.discounts), ''] },
            { cells: ['Net sales', '', formatPeso(r.sales.net), ''], kind: 'total' },
          ]}
        />
      </Section>

      <Section title="2. Sales by item" flows>
        <Rows
          head={['Item', 'Qty', 'Unit price', 'Amount']}
          rows={[
            ...categories.flatMap((c) => [
              { cells: [c.label, c.quantity, '', formatPeso(c.amount)], kind: 'group' as const },
              ...c.items.map((i) => ({
                cells: [i.name, i.quantity, formatPeso(i.unitPrice), formatPeso(i.amount)],
                kind: 'item' as const,
              })),
            ]),
            { cells: ['Gross sales', itemCount, '', formatPeso(r.sales.gross)], kind: 'total' },
          ]}
        />
      </Section>

      <div className="grid items-start gap-4 lg:grid-cols-2 print:grid-cols-2">
        <Section title="3. Discounts given">
          <Rows
            head={['Type', 'Orders', 'Amount']}
            rows={[
              ...r.discountsByType.map((d) => ({
                cells: [DISCOUNT_LINE[d.type], d.count, formatPeso(d.amount)],
              })),
              {
                cells: [
                  `Total · ${formatPercent(discountRate(r.sales))} rate`,
                  r.discountsByType.reduce((n, d) => n + d.count, 0),
                  formatPeso(r.sales.discounts),
                ],
                kind: 'total',
              },
            ]}
          />
        </Section>
        <Section title="4. Collections by payment method">
          <Rows
            head={['Method', 'Count', 'Amount', '%']}
            rows={[
              ...r.collections.byMethod.map((m) => ({
                cells: [
                  METHOD[m.method],
                  m.count,
                  formatPeso(m.amount),
                  formatPercent(percent(m.amount, r.collections.total)),
                ],
              })),
              {
                cells: ['Total', r.collections.count, formatPeso(r.collections.total), '100%'],
                kind: 'total',
              },
            ]}
          />
        </Section>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2 print:grid-cols-2">
        <Section
          title="5. Unpaid patient balances"
          hint="Money patients still owe the clinic for their orders. This is not the clinic's cash."
        >
          <Rows
            head={['', 'Amount']}
            rows={[
              { cells: ['Owed by patients at opening', formatPeso(r.receivables.opening)] },
              {
                cells: ["New unpaid amounts from today's orders", added(r.receivables.newCredit)],
              },
              {
                cells: ['Old balances paid today', deducted(r.receivables.collectedOnEarlier)],
              },
              {
                cells: ['Owed by patients at closing', formatPeso(r.receivables.closing)],
                kind: 'total',
              },
            ]}
          />
          {/* How long the closing amount has been owed; the oldest is collected first. */}
          <div className="mt-4">
            <Rows
              head={['How long it has been unpaid', 'Amount']}
              rows={[
                { cells: ['Less than 30 days', formatPeso(aging.current)] },
                { cells: ['31–60 days', formatPeso(aging.days31to60)] },
                { cells: ['61–90 days', formatPeso(aging.days61to90)] },
                { cells: ['Over 90 days', formatPeso(aging.over90)], kind: 'alert' },
              ]}
            />
          </div>
        </Section>
        <Section title="6. Cancellations and refunds">
          <Rows
            head={['', 'Amount']}
            rows={[
              {
                cells: [
                  `Cancelled orders (${r.sales.cancelled.count}), excluded from sales`,
                  formatPeso(r.sales.cancelled.amount),
                ],
              },
              {
                cells: [`Refunds (${r.sales.refunds.count})`, formatPeso(r.sales.refunds.amount)],
              },
            ]}
          />
        </Section>
      </div>

      <div className="grid grid-cols-2 gap-10 rounded-2xl border border-line bg-surface p-5 pt-10 break-inside-avoid">
        <Signature label="Prepared by (staff)" />
        <Signature label="Reviewed by (admin)" />
      </div>
    </div>
  );
}

// A section of the report. On paper a short one stays whole; a long one (`flows`) may continue on
// the next page, so no page is left half empty. `hint` is one line under the title saying what the
// section covers.
function Section({
  title,
  hint,
  flows,
  children,
}: {
  title: string;
  hint?: string;
  flows?: boolean;
  children: ReactNode;
}) {
  return (
    <Panel title={title} className={flows ? undefined : 'break-inside-avoid'}>
      {hint && <p className="mb-2 text-xs text-subtle">{hint}</p>}
      {children}
    </Panel>
  );
}

type Row = { cells: (string | number)[]; kind?: 'group' | 'item' | 'total' | 'alert' };

// A report table: the first column is the label, every other column a number (right-aligned). Group
// rows are bold, item rows indented, the total bold on a stronger rule, and an alert row red.
function Rows({ head, rows }: { head?: string[]; rows: Row[] }) {
  const cell = (i: number) => (i === 0 ? 'text-left' : 'pl-3 text-right tabular-nums');
  return (
    // A narrow phone scrolls the table inside its card instead of the whole page.
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        {head && (
          <thead>
            <tr className="border-b border-line text-xs text-subtle">
              {head.map((h, i) => (
                <th key={h} className={cn('py-2 font-medium', cell(i))}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((row, r) => (
            <tr
              key={r}
              className={cn(
                'border-b border-line last:border-0',
                row.kind === 'group' && 'font-semibold',
                row.kind === 'total' && 'border-t-2 border-t-ink font-bold',
                row.kind === 'alert' && 'font-semibold text-danger-ink',
              )}
            >
              {row.cells.map((value, i) => (
                <td
                  key={i}
                  className={cn('py-2', cell(i), i === 0 && row.kind === 'item' && 'pl-4')}
                >
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Signature({ label }: { label: string }) {
  return (
    <div>
      <div className="border-b border-ink" />
      <p className="mt-2 text-xs text-subtle">{label}</p>
    </div>
  );
}

// Above a day's report: who checked it and when, or "Not checked yet" with Checked. Staff do not
// print the sheet, so this is the day's check. A day not saved yet is saved first (staff and the
// admin); a doctor can check it once it is saved (at 9 PM, or by staff).
export function CheckedBar({ branchId, date }: { branchId: string; date: string }) {
  const { user } = useAuth();
  const { saved, isLoading, error } = useDayCheck(branchId, date);
  const check = useCheckDay();
  const canSave = savesDayCheck(user?.role);
  const by = saved?.checkedBy;
  const status = isLoading
    ? 'Loading the check…'
    : error
      ? errorMessage(error)
      : !saved && !canSave
        ? 'Not checked yet. Staff can check it today; it is saved for you at 9 PM.'
        : checkedWords(by, saved?.checkedAt);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
      <p role="status" className="text-sm text-ink">
        {status}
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
