import { useMemo, useState } from 'react'
import { Account, Transaction } from '../types'
import { listCounterparties, renameCounterpartyTxs } from '../lib/counterparties'
import { peopleBalances } from '../calc/balances'
import { money } from '../lib/format'
import { putTransactions } from '../data/repo'
import { Modal, field, btn, btnGhost } from './Modal'

/** A person's net chip: green when they owe you, coral when you owe them. */
function BalanceChip({ amount }: { amount?: number }) {
  if (amount == null || amount === 0) return null
  return (
    <span className={`shrink-0 text-xs font-semibold tabular-nums ${amount > 0 ? 'text-pos' : 'text-neg'}`}>
      {amount > 0 ? `owes you ${money(amount)}` : `you owe ${money(-amount)}`}
    </span>
  )
}

/**
 * ISS-6 follow-up: per-person balances (who owes you / whom you owe, rolled up across the
 * Borrowed, Lent and Settle-up accounts) + rename a counterparty across every transaction at
 * once, or merge spelling variants by renaming one to match another. Writes only affected txs.
 */
export function CounterpartiesModal({ uid, accounts, transactions, onClose }: {
  uid: string; accounts: Account[]; transactions: Transaction[]; onClose: () => void
}) {
  const stats = useMemo(() => listCounterparties(transactions), [transactions])
  const names = useMemo(() => new Set(stats.map(s => s.name)), [stats])
  const people = useMemo(() => peopleBalances(accounts, transactions), [accounts, transactions])
  const bal = useMemo(() => new Map(people.map(p => [p.counterparty, p.amount])), [people])
  const owedToYou = people.filter(p => p.amount > 0).reduce((s, p) => s + p.amount, 0)
  const youOwe = people.filter(p => p.amount < 0).reduce((s, p) => s - p.amount, 0)
  const [editing, setEditing] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)

  function start(name: string) { setEditing(name); setValue(name) }

  async function save(from: string) {
    const changed = renameCounterpartyTxs(transactions, from, value)
    if (changed.length === 0) { setEditing(null); return }
    setBusy(true)
    try {
      await putTransactions(uid, changed)
      setEditing(null)
    } finally {
      setBusy(false)
    }
  }

  const target = value.trim()
  const affected = editing ? renameCounterpartyTxs(transactions, editing, value).length : 0
  const willMerge = !!editing && !!target && target !== editing && names.has(target)

  return (
    <Modal title="People / counterparties" onClose={onClose}>
      {stats.length === 0 ? (
        <p className="text-sm text-muted">
          No counterparties yet. Tag transactions with a person or source (the “Counterparty” field)
          and they’ll show up here to rename or merge.
        </p>
      ) : (
        <>
          {(owedToYou > 0 || youOwe > 0) && (
            <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--chip)' }}>
              <span className="text-muted">Owed to you <span className="font-semibold tabular-nums text-pos">{money(owedToYou)}</span></span>
              <span className="text-muted">You owe <span className="font-semibold tabular-nums text-neg">{money(youOwe)}</span></span>
            </div>
          )}
          <p className="mb-3 text-xs text-faint">
            Balances roll up money owed across your Borrowed, Lent &amp; Settle-up accounts. Rename a
            person across all their transactions, or rename one to an existing name to merge them.
          </p>
          <div className="max-h-[50vh] space-y-1 overflow-y-auto">
            {stats.map(s => (
              <div key={s.name} className="rounded-lg px-2 py-1.5 hover:bg-[var(--chip)]">
                {editing === s.name ? (
                  <>
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        className={`${field} flex-1`}
                        value={value}
                        onChange={e => setValue(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') save(s.name)
                          if (e.key === 'Escape') setEditing(null)
                        }}
                      />
                      <button className={btn} disabled={busy} onClick={() => save(s.name)}>
                        {busy ? 'Saving…' : 'Save'}
                      </button>
                      <button className="text-xs text-muted hover:text-ink" onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                    {willMerge && <p className="mt-1 text-xs text-amber-500">Will merge into existing “{target}”.</p>}
                    <p className="mt-1 text-xs text-faint">Updates {affected} transaction{affected === 1 ? '' : 's'}.</p>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-sm text-ink">{s.name} <span className="text-xs text-faint">· {s.count} tx</span></span>
                    <div className="flex shrink-0 items-center gap-3">
                      <BalanceChip amount={bal.get(s.name)} />
                      <button className="text-xs text-muted hover:text-ink" onClick={() => start(s.name)}>Rename</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
      <div className="mt-4 flex justify-end">
        <button className={btnGhost} onClick={onClose}>Done</button>
      </div>
    </Modal>
  )
}
