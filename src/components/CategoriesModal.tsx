import { useMemo, useState } from 'react'
import { Transaction } from '../types'
import { listCategoriesInUse, recategorizeTxs } from '../lib/categoryAdmin'
import { putTransactions } from '../data/repo'
import { Modal, field, btn, btnGhost } from './Modal'

/**
 * ISS-17: manage categories — rename across all transactions, merge (rename to an existing
 * name), or remove (clear the category so its transactions become uncategorized). Writes only
 * the affected transactions.
 */
export function CategoriesModal({ uid, transactions, onClose }: {
  uid: string; transactions: Transaction[]; onClose: () => void
}) {
  const stats = useMemo(() => listCategoriesInUse(transactions), [transactions])
  const names = useMemo(() => new Set(stats.map(s => s.name)), [stats])
  const [editing, setEditing] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)

  function start(name: string) { setEditing(name); setValue(name) }

  async function save(from: string) {
    const changed = recategorizeTxs(transactions, from, value)
    if (changed.length === 0) { setEditing(null); return }
    setBusy(true)
    try { await putTransactions(uid, changed); setEditing(null) } finally { setBusy(false) }
  }

  async function remove(name: string, count: number) {
    if (!confirm(`Remove the “${name}” category from ${count} transaction${count === 1 ? '' : 's'}? They become uncategorized — nothing is deleted.`)) return
    const changed = recategorizeTxs(transactions, name, '')
    setBusy(true)
    try { await putTransactions(uid, changed) } finally { setBusy(false) }
  }

  const target = value.trim()
  const affected = editing ? recategorizeTxs(transactions, editing, value).length : 0
  const willMerge = !!editing && !!target && target !== editing && names.has(target)

  return (
    <Modal title="Categories" onClose={onClose}>
      {stats.length === 0 ? (
        <p className="text-sm text-muted">
          No categories in use yet. Tag an expense or income with a category and it’ll appear here
          to rename, merge or remove.
        </p>
      ) : (
        <>
          <p className="mb-3 text-xs text-faint">
            Rename a category across all its transactions. Rename one to an existing name to merge.
            Remove clears it (its transactions become uncategorized).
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
                    <span className="flex items-center gap-2 text-sm text-ink">
                      <span
                        className="flex h-5 w-5 items-center justify-center rounded-full text-[11px]"
                        style={{ background: s.color + '33', color: s.color }}
                      >{s.icon}</span>
                      {s.name}
                      <span className="text-xs text-faint">· {s.count} tx{s.preset ? ' · preset' : ''}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <button className="text-xs text-muted hover:text-ink" onClick={() => start(s.name)}>Rename</button>
                      <button className="text-xs text-neg hover:opacity-80" disabled={busy} onClick={() => remove(s.name, s.count)}>Remove</button>
                    </span>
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
