import { useMemo, useState } from 'react'
import { useData } from '../data/DataProvider'
import { RecurringBill } from '../types'
import { billStatus, DueStatus } from '../calc/dues'
import { removeRecurring } from '../data/repo'
import { money, shortDate, todayISO } from '../lib/format'
import { categoryMeta } from '../lib/categories'
import { BillForm } from '../components/BillForm'

export function BillsPage() {
  const { uid, accounts, transactions, recurring, accountsById } = useData()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<RecurringBill | null>(null)
  const today = todayISO()

  const rows = useMemo(
    () => recurring
      .map(b => billStatus(b, transactions, today))
      .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0)),
    [recurring, transactions, today])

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
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: m.color }}>{m.icon}</span>
                <div className="min-w-0">
                  <div className="font-medium text-ink">{b.name} {b.active === false && <span className="text-xs text-faint">(paused)</span>}</div>
                  <div className="text-xs text-faint">matches "{b.matchText}" · {accountsById[b.accountId]?.name ?? '—'} · due day {b.dayOfMonth}</div>
                </div>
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
                    <button onClick={() => setEditing(b)} className="text-xs text-muted hover:text-ink">Edit</button>
                    <button onClick={() => { if (confirm(`Delete bill "${b.name}"?`)) removeRecurring(uid, b.id) }} className="text-xs text-neg hover:opacity-80">Delete</button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {adding && <BillForm uid={uid} accounts={accounts} transactions={transactions} onClose={() => setAdding(false)} />}
      {editing && <BillForm uid={uid} accounts={accounts} transactions={transactions} existing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function StatusChip({ status, dueDate }: { status: DueStatus; dueDate: string }) {
  const map = {
    paid: { cls: 'badge-up', label: 'Paid' },
    upcoming: { cls: 'chip-tag', label: `Due ${shortDate(dueDate)}` },
    overdue: { cls: 'badge-down', label: `Overdue ${shortDate(dueDate)}` },
  }[status]
  return <span className={`badge ${map.cls} w-[108px] justify-center`}>{map.label}</span>
}
