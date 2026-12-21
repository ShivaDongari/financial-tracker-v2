import { useMemo, useState } from 'react'
import { useData } from '../data/DataProvider'
import { RecurringBill } from '../types'
import { billStatus, DueStatus } from '../calc/dues'
import { cardStatementDue } from '../calc/cards'
import { detectRecurring, RecurringCandidate } from '../calc/recurring'
import { putRecurring, removeRecurring } from '../data/repo'
import { money, shortDate, todayISO } from '../lib/format'
import { categoryMeta } from '../lib/categories'
import { BillForm } from '../components/BillForm'
import { BillDetailModal } from '../components/BillDetailModal'

export function BillsPage() {
  const { uid, accounts, transactions, recurring, accountsById } = useData()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<RecurringBill | null>(null)
  const [suggesting, setSuggesting] = useState<Partial<RecurringBill> | null>(null)
  const [detail, setDetail] = useState<RecurringBill | null>(null)
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  const today = todayISO()
  const thisMonth = today.slice(0, 7)

  // Toggle "no bill this month" (e.g. a free/waived month) for the current month.
  function toggleSkipThisMonth(b: RecurringBill) {
    const cur = b.skipMonths ?? []
    const next = cur.includes(thisMonth) ? cur.filter(m => m !== thisMonth) : [...cur, thisMonth]
    putRecurring(uid, { ...b, skipMonths: next })
  }

  const rows = useMemo(
    () => recurring
      .map(b => billStatus(b, transactions, today))
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0)),
    [recurring, transactions, today])

  // ISS-10: suggest recurring bills detected in the ledger but not yet set up.
  const suggestions = useMemo(
    () => detectRecurring(transactions, recurring).filter(c => !dismissed.has(c.key)).slice(0, 8),
    [transactions, recurring, dismissed])

  // Credit-card statement payments, surfaced as bills (derived from the ledger).
  const cardDues = useMemo(
    () => accounts
      .filter(a => a.type === 'credit_card' && !a.archived && a.dueDay)
      .map(a => ({ account: a, due: cardStatementDue(a, transactions, today) }))
      .filter(x => x.due.status !== 'none')
      .sort((a, b) => ((a.due.dueDate ?? '') < (b.due.dueDate ?? '') ? -1 : (a.due.dueDate ?? '') > (b.due.dueDate ?? '') ? 1 : 0)),
    [accounts, transactions, today])

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink">Recurring bills <span className="text-sm text-faint">({recurring.length})</span></h2>
        <button className="btn" onClick={() => setAdding(true)}>+ Add bill</button>
      </div>

      <p className="max-w-2xl text-sm text-muted">
        Define your regular bills once. We mark each one paid automatically when a matching transaction
        turns up — whether you typed it or imported a statement — so "What's due soon" stays honest.
      </p>

      {suggestions.length > 0 && (
        <div className="rounded-2xl border border-accent/30 bg-accent/5 p-4">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-sm font-semibold text-ink">✨ Detected recurring charges</span>
            <span className="text-xs text-faint">from your transactions — add the ones you want to track</span>
          </div>
          <div className="mt-2 divide-y divide-track">
            {suggestions.map(c => (
              <SuggestionRow
                key={c.key}
                c={c}
                account={accountsById[c.accountId]?.name ?? '—'}
                onAdd={() => setSuggesting({
                  name: c.name, matchText: c.matchText, accountId: c.accountId,
                  amount: c.amount, dayOfMonth: c.dayOfMonth, category: c.category,
                })}
                onDismiss={() => setDismissed(prev => new Set(prev).add(c.key))}
              />
            ))}
          </div>
        </div>
      )}

      {recurring.length === 0 ? (
        <div className="card p-8 text-center">
          <div className="mb-2 text-3xl">🧾</div>
          <p className="font-semibold text-ink">No recurring bills yet</p>
          <p className="mt-1 text-sm text-muted">Add rent, subscriptions, utilities… or prefill one from a recent transaction.</p>
          <button className="btn mt-4" onClick={() => setAdding(true)}>+ Add your first bill</button>
        </div>
      ) : (
        <div className="card divide-y divide-track overflow-hidden !p-0">
          {rows.map(st => {
            const b = st.bill
            const m = categoryMeta(b.category)
            return (
              <div key={b.id} className="flex items-center gap-3 px-4 py-3">
                <button type="button" onClick={() => setDetail(b)} className="flex min-w-0 items-center gap-3 text-left" title="See this bill's history">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: m.color }}>{m.icon}</span>
                  <div className="min-w-0">
                    <div className="font-medium text-ink hover:text-accent">{b.name} {b.active === false && <span className="text-xs text-faint">(paused)</span>}</div>
                    <div className="text-xs text-faint">matches "{b.matchText}" · {accountsById[b.accountId]?.name ?? '—'} · due day {b.dayOfMonth}</div>
                  </div>
                </button>
                <div className="ml-auto flex items-center gap-4">
                  <div className="text-right">
                    <div className="font-semibold tabular-nums text-ink">{money(b.amount)}</div>
                    {st.status === 'paid' && st.matched && (
                      <div className={`text-[11px] ${st.amountDiffers ? 'text-neg' : 'text-faint'}`}>
                        paid {money(st.matched.amount)}{st.amountDiffers ? ' ⚠' : ''}
                      </div>
                    )}
                  </div>
                  <StatusChip status={st.status} dueDate={st.dueDate} />
                  <div className="flex items-center gap-3">
                    {st.status === 'skipped' ? (
                      <button onClick={() => toggleSkipThisMonth(b)} className="text-xs text-muted hover:text-ink" title="Treat this month as due again">Unskip</button>
                    ) : st.status !== 'paid' && (
                      <button onClick={() => toggleSkipThisMonth(b)} className="text-xs text-muted hover:text-ink" title="No bill this month (e.g. a free or waived month)">Skip month</button>
                    )}
                    <button onClick={() => setEditing(b)} className="text-xs text-muted hover:text-ink">Edit</button>
                    <button onClick={() => { if (confirm(`Delete bill "${b.name}"?`)) removeRecurring(uid, b.id) }} className="text-xs text-neg hover:opacity-80">Delete</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {cardDues.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold text-ink">Card payments <span className="text-sm text-faint">({cardDues.length})</span></h2>
          <p className="max-w-2xl text-sm text-muted">
            Each credit card's statement, as a bill. The amount due and due date are derived from
            the ledger; it's marked paid when payments since the statement closed cover it.
          </p>
          <div className="card divide-y divide-track overflow-hidden !p-0">
            {cardDues.map(({ account, due }) => (
              <div key={account.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: 'var(--accent)' }}>💳</span>
                <div className="min-w-0">
                  <div className="font-medium text-ink">{account.name} payment</div>
                  <div className="text-xs text-faint">
                    {account.institution ? account.institution + ' · ' : ''}
                    {due.statementCloseDate ? `statement closed ${shortDate(due.statementCloseDate)}` : 'current balance'}
                    {due.minimum != null ? ` · min ${due.minimumEstimated ? '~' : ''}${money(due.minimum)}${due.minimumEstimated ? ' est' : ''}` : ''}
                  </div>
                </div>
                <div className="ml-auto flex items-center gap-4">
                  <div className="text-right">
                    <div className="font-semibold tabular-nums text-ink">{money(due.statement)}</div>
                    {due.status === 'paid'
                      ? <div className="text-[11px] text-faint">paid {money(due.paidToward)}</div>
                      : due.paidToward > 0 && <div className="text-[11px] text-faint">paid {money(due.paidToward)} so far</div>}
                  </div>
                  {due.dueDate && <StatusChip status={due.status as DueStatus} dueDate={due.dueDate} />}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {adding && <BillForm uid={uid} accounts={accounts} transactions={transactions} onClose={() => setAdding(false)} />}
      {editing && <BillForm uid={uid} accounts={accounts} transactions={transactions} existing={editing} onClose={() => setEditing(null)} />}
      {suggesting && <BillForm uid={uid} accounts={accounts} transactions={transactions} prefill={suggesting} onClose={() => setSuggesting(null)} />}
      {detail && <BillDetailModal bill={detail} transactions={transactions} accountName={accountsById[detail.accountId]?.name ?? '—'} onClose={() => setDetail(null)} />}
    </div>
  )
}

function SuggestionRow({ c, account, onAdd, onDismiss }: {
  c: RecurringCandidate; account: string; onAdd: () => void; onDismiss: () => void
}) {
  const m = categoryMeta(c.category)
  return (
    <div className="flex items-center gap-3 py-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-white" style={{ background: m.color }}>{m.icon}</span>
      <div className="min-w-0">
        <div className="font-medium text-ink">{c.name} <span className="font-normal text-faint">~{money(c.amount)}</span></div>
        <div className="text-xs text-faint">seen {c.count}× across {c.months} months · {account} · ~day {c.dayOfMonth}</div>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button className="btn !px-3 !py-1.5 text-xs" onClick={onAdd}>+ Add</button>
        <button className="text-xs text-muted hover:text-ink" onClick={onDismiss}>Dismiss</button>
      </div>
    </div>
  )
}

function StatusChip({ status, dueDate }: { status: DueStatus; dueDate: string }) {
  const map = {
    paid: { cls: 'badge-up', label: 'Paid' },
    upcoming: { cls: 'chip-tag', label: `Due ${shortDate(dueDate)}` },
    overdue: { cls: 'badge-down', label: `Overdue ${shortDate(dueDate)}` },
    skipped: { cls: 'chip-tag opacity-70', label: 'Skipped' },
  }[status]
  return <span className={`badge ${map.cls} w-[108px] justify-center`}>{map.label}</span>
}
