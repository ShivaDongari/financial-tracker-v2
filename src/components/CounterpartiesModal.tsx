import { useMemo, useState } from 'react'
import { Transaction } from '../types'
import { listCounterparties, renameCounterpartyTxs } from '../lib/counterparties'
import { putTransactions } from '../data/repo'
import { Modal, field, btn, btnGhost } from './Modal'

/**
 * ISS-6 follow-up: rename a counterparty across every transaction at once, or merge spelling
 * variants by renaming one to match another. Writes only the affected transactions.
 */
export function CounterpartiesModal({ uid, transactions, onClose }: {
  uid: string; transactions: Transaction[]; onClose: () => void
}) {
  const stats = useMemo(() => listCounterparties(transactions), [transactions])
  const names = useMemo(() => new Set(stats.map(s => s.name)), [stats])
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
          <p className="mb-3 text-xs text-faint">
            Rename a person/source across all their transactions. Rename one to an existing name to merge them.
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
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-ink">{s.name} <span className="text-xs text-faint">· {s.count} tx</span></span>
                    <button className="text-xs text-muted hover:text-ink" onClick={() => start(s.name)}>Rename</button>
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
