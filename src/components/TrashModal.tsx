import { useMemo, useState } from 'react'
import { useData } from '../data/DataProvider'
import { restoreTransactions, purgeTrash, TRASH_RETENTION_DAYS } from '../data/repo'
import { money, shortDate } from '../lib/format'
import { Modal } from './Modal'

const RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000

/** Human "time left" until a trashed row auto-purges, from its deletedAt. */
function expiresIn(deletedAt: string): string {
  const left = Date.parse(deletedAt) + RETENTION_MS - Date.now()
  if (left <= 0) return 'expiring…'
  const h = Math.floor(left / (60 * 60 * 1000))
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h left`
  if (h >= 1) return `${h}h left`
  return `${Math.max(1, Math.floor(left / (60 * 1000)))}m left`
}

/**
 * Trash: transactions deleted in the last {TRASH_RETENTION_DAYS} days. Each can be restored back
 * into the ledger or permanently deleted; the whole trash can be restored or emptied at once.
 * Rows auto-purge after the retention window (handled in DataProvider).
 */
export function TrashModal({ onClose }: { onClose: () => void }) {
  const { uid, trash, accountsById } = useData()
  const [busy, setBusy] = useState(false)

  const items = useMemo(
    () => [...trash].sort((a, b) => (a.deletedAt < b.deletedAt ? 1 : a.deletedAt > b.deletedAt ? -1 : 0)),
    [trash])

  const label = (id?: string) => (id ? accountsById[id]?.name ?? '—' : '')
  const acct = (t: typeof items[number]) =>
    t.kind === 'transfer' ? `${label(t.fromAccountId)} → ${label(t.toAccountId)}` : label(t.accountId)

  async function restoreOne(id: string) {
    const it = trash.find(t => t.id === id); if (!it) return
    setBusy(true); try { await restoreTransactions(uid, [it]) } finally { setBusy(false) }
  }
  async function purgeOne(id: string) {
    if (!confirm('Permanently delete this transaction? This cannot be undone.')) return
    setBusy(true); try { await purgeTrash(uid, [id]) } finally { setBusy(false) }
  }
  async function restoreAll() {
    if (items.length === 0) return
    setBusy(true); try { await restoreTransactions(uid, items) } finally { setBusy(false) }
  }
  async function emptyTrash() {
    if (items.length === 0) return
    if (!confirm(`Permanently delete all ${items.length} transaction${items.length > 1 ? 's' : ''} in trash? This cannot be undone.`)) return
    setBusy(true); try { await purgeTrash(uid, items.map(t => t.id)) } finally { setBusy(false) }
  }

  return (
    <Modal title={`Trash (${items.length})`} onClose={onClose}>
      <p className="mb-3 text-xs text-muted">
        Deleted transactions are kept for {TRASH_RETENTION_DAYS} days, then permanently removed. Restore one to
        put it back in your ledger.
      </p>

      {items.length > 0 && (
        <div className="mb-3 flex items-center justify-end gap-4">
          <button disabled={busy} onClick={restoreAll} className="text-xs font-medium text-accent hover:opacity-80 disabled:opacity-50">Restore all</button>
          <button disabled={busy} onClick={emptyTrash} className="text-xs font-medium text-neg hover:opacity-80 disabled:opacity-50">Empty trash</button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="py-10 text-center text-sm text-faint">Trash is empty.</div>
      ) : (
        <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-track">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-track">
              {items.map(t => (
                <tr key={t.id} className="hover:bg-[var(--chip)]">
                  <td className="px-3 py-2.5">
                    <div className="text-ink">{t.description || <span className="text-faint">—</span>}</div>
                    <div className="text-[11px] text-faint">{shortDate(t.date)} · {acct(t) || '—'} · {expiresIn(t.deletedAt)}</div>
                  </td>
                  <td className={`whitespace-nowrap px-3 py-2.5 text-right font-medium tabular-nums ${t.kind === 'income' ? 'text-pos' : t.kind === 'expense' ? 'text-neg' : 'text-muted'}`}>
                    {t.kind === 'income' ? '+' : t.kind === 'expense' ? '-' : ''}{money(t.amount)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                    <button disabled={busy} onClick={() => restoreOne(t.id)} className="text-xs text-accent hover:opacity-80 disabled:opacity-50">Restore</button>
                    <button disabled={busy} onClick={() => purgeOne(t.id)} className="ml-3 text-xs text-neg hover:opacity-80 disabled:opacity-50">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
