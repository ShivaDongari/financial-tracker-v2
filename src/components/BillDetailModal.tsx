// ISS-23 — per-bill detail: the month-by-month paid/missed timeline (with the amount paid each
// month, which drifts vs the expected figure) and every transaction that ever matched the rule.
import { useMemo } from 'react'
import { RecurringBill, Transaction } from '../types'
import { billHistory } from '../calc/dues'
import { categoryMeta } from '../lib/categories'
import { money, shortDate, monthLabel, todayISO } from '../lib/format'
import { Modal } from './Modal'

export function BillDetailModal({ bill, transactions, accountName, onClose }: {
  bill: RecurringBill; transactions: Transaction[]; accountName: string; onClose: () => void
}) {
  const h = useMemo(() => billHistory(bill, transactions, todayISO()), [bill, transactions])
  const m = categoryMeta(bill.category)
  const drift = h.avgPaid !== undefined && Math.abs(h.avgPaid - bill.amount) > bill.amount * 0.15

  return (
    <Modal title={bill.name} onClose={onClose}>
      <div className="mb-3 flex items-center gap-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: m.color }}>{m.icon}</span>
        <span className="text-[12px] text-muted">matches "{bill.matchText}" · {accountName} · due day {bill.dayOfMonth}</span>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2 text-center">
        <Tile label="Expected" value={money(bill.amount)} />
        <Tile label="Typical paid" value={h.avgPaid !== undefined ? money(h.avgPaid) : '—'} tone={drift ? 'warn' : undefined} />
        <Tile label="Track record" value={`${h.paidCount} paid · ${h.missedCount} missed`} small />
      </div>

      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">Month by month</div>
      <div className="card mb-4 divide-y divide-track overflow-hidden !p-0 text-sm">
        {h.months.map(mo => (
          <div key={mo.ym} className="flex items-center justify-between px-3 py-2">
            <span className="text-ink">{monthLabel(mo.ym)}</span>
            {mo.paid ? (
              <span className="tabular-nums text-ink">
                {money(mo.amount!)}
                {mo.amountDiffers && <span className="ml-1 text-[11px] text-neg" title={`expected ${money(bill.amount)}`}>⚠ off</span>}
              </span>
            ) : mo.upcoming ? (
              <span className="text-[12px] text-faint">upcoming · due {shortDate(mo.dueDate)}</span>
            ) : mo.skipped ? (
              <span className="text-[12px] text-faint">skipped · no bill</span>
            ) : (
              <span className="text-[12px] font-medium text-neg">missed</span>
            )}
          </div>
        ))}
      </div>

      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">
        Matched transactions {h.matches.length > 0 && <span className="font-normal normal-case">· {h.matches.length}</span>}
      </div>
      {h.matches.length === 0 ? (
        <div className="card p-4 text-center text-[13px] text-faint">No matching transactions yet — nothing in the ledger has matched "{bill.matchText}".</div>
      ) : (
        <div className="card max-h-[32vh] divide-y divide-track overflow-y-auto !p-0 text-sm">
          {h.matches.map(t => (
            <div key={t.id} className="flex items-center justify-between px-3 py-2">
              <span className="min-w-0 pr-2">
                <span className="block truncate text-ink">{t.description || '(no description)'}</span>
                <span className="block text-[11px] text-faint">{shortDate(t.date)}{t.pending ? ' · pending' : ''}</span>
              </span>
              <span className="shrink-0 tabular-nums font-medium text-ink">{money(t.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}

function Tile({ label, value, tone, small }: { label: string; value: string; tone?: 'warn'; small?: boolean }) {
  return (
    <div className="rounded-xl border border-track p-2.5" style={{ background: 'var(--chip)' }}>
      <div className="text-[10px] font-semibold uppercase tracking-wide text-faint">{label}</div>
      <div className={`${small ? 'text-[12px]' : 'text-[15px]'} mt-0.5 font-bold tabular-nums ${tone === 'warn' ? 'text-neg' : 'text-ink'}`}>{value}</div>
    </div>
  )
}
