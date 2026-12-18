import { useMemo, useState } from 'react'
import { Transaction } from '../types'
import { listCategoriesInUse, recategorizeTxs } from '../lib/categoryAdmin'
import { putTransactions, putCategory, removeCategory } from '../data/repo'
import { useData } from '../data/DataProvider'
import { CATEGORY_NAMES, categoryKind, getCustomCategoryDef } from '../lib/categories'
import { Modal, field, labelCls, btn, btnGhost } from './Modal'

const PRESET = new Set(CATEGORY_NAMES.map(n => n.toLowerCase()))
const ICON_CHOICES = ['🏠', '🛒', '🍽️', '🚗', '🛍️', '💡', '🔁', '🩺', '🎬', '✈️', '📚', '💳', '💰', '🎁', '🐶', '🏖️', '💪', '☕', '🎓', '•']
const COLOR_CHOICES = ['#6a6eb3', '#2aa77f', '#3bb6a0', '#4c8dd0', '#c25b86', '#d78a3a', '#9b6fd0', '#d75c5f', '#e0a73a', '#3aa0c2', '#5f74c4', '#a06a9a', '#8a8da8']

interface Row { name: string; count: number; color: string; icon: string; preset: boolean; defined: boolean }
interface LookDraft { origName?: string; name: string; color: string; icon: string; kind: 'spending' | 'income' }

/**
 * ISS-17: manage categories. Phase 1: rename across all transactions, merge (rename to an
 * existing name), remove (clear to uncategorized). Phase 2: give a custom category a persisted
 * color/icon/kind and define new ones that show as chips even before any transaction uses them.
 * Writes only the affected transactions; category looks live in a separate synced store.
 */
export function CategoriesModal({ uid, transactions, onClose }: {
  uid: string; transactions: Transaction[]; onClose: () => void
}) {
  const { categoryDefs } = useData()
  const stats = useMemo(() => listCategoriesInUse(transactions), [transactions])
  const names = useMemo(() => new Set(stats.map(s => s.name)), [stats])

  // Merge categories in use with defined-but-unused ones.
  const rows = useMemo<Row[]>(() => {
    const byName = new Map<string, Row>()
    for (const s of stats) {
      const d = getCustomCategoryDef(s.name)
      // a defined category's row should reflect its saved look, not the stale hash fallback
      byName.set(s.name.toLowerCase(), { ...s, color: d?.color ?? s.color, icon: d?.icon ?? s.icon, defined: !!d })
    }
    for (const d of categoryDefs) {
      if (!byName.has(d.name.toLowerCase()))
        byName.set(d.name.toLowerCase(), { name: d.name, count: 0, color: d.color, icon: d.icon, preset: false, defined: true })
    }
    return [...byName.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  }, [stats, categoryDefs])

  const [editing, setEditing] = useState<string | null>(null)
  const [value, setValue] = useState('')
  const [look, setLook] = useState<LookDraft | null>(null)
  const [busy, setBusy] = useState(false)

  function startRename(name: string) { setLook(null); setEditing(name); setValue(name) }
  function startLook(r: Row) {
    setEditing(null)
    setLook({ origName: r.name, name: r.name, color: r.color, icon: r.icon, kind: categoryKind(r.name) })
  }
  function startNew() {
    setEditing(null)
    setLook({ name: '', color: COLOR_CHOICES[0], icon: '•', kind: 'spending' })
  }

  async function save(from: string) {
    const target = value.trim()
    const changed = recategorizeTxs(transactions, from, value)
    setBusy(true)
    try {
      if (changed.length) await putTransactions(uid, changed)
      // keep the custom look def in step with a rename/merge
      const def = getCustomCategoryDef(from)
      if (def && target && target !== from) {
        await removeCategory(uid, from)
        if (!PRESET.has(target.toLowerCase()) && !getCustomCategoryDef(target))
          await putCategory(uid, { ...def, name: target })
      }
      setEditing(null)
    } finally { setBusy(false) }
  }

  async function remove(r: Row) {
    if (r.count > 0 && !confirm(`Remove the “${r.name}” category from ${r.count} transaction${r.count === 1 ? '' : 's'}? They become uncategorized — nothing is deleted.`)) return
    setBusy(true)
    try {
      if (r.count > 0) await putTransactions(uid, recategorizeTxs(transactions, r.name, ''))
      if (r.defined) await removeCategory(uid, r.name)
    } finally { setBusy(false) }
  }

  async function saveLook() {
    if (!look) return
    const name = look.name.trim()
    if (!name || PRESET.has(name.toLowerCase())) return
    setBusy(true)
    try {
      if (look.origName && look.origName !== name) await removeCategory(uid, look.origName)
      await putCategory(uid, { name, color: look.color, icon: look.icon, kind: look.kind, createdAt: new Date().toISOString() })
      setLook(null)
    } finally { setBusy(false) }
  }

  const target = value.trim()
  const affected = editing ? recategorizeTxs(transactions, editing, value).length : 0
  const willMerge = !!editing && !!target && target !== editing && names.has(target)
  const nameTaken = look && !look.origName && (PRESET.has(look.name.trim().toLowerCase()) || rows.some(r => r.name.toLowerCase() === look.name.trim().toLowerCase()))

  return (
    <Modal title="Categories" onClose={onClose}>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs text-faint">
          Rename across transactions (rename to an existing name to merge). Give a custom category
          its own color, icon and type — or define a new one.
        </p>
        {!look && <button className={`${btn} shrink-0`} onClick={startNew}>+ New</button>}
      </div>

      {look && (
        <div className="mb-3 rounded-xl border border-accent/30 bg-accent/5 p-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Name</label>
              {look.origName
                ? <div className="px-1 py-2 text-sm font-medium text-ink">{look.origName}</div>
                : <input autoFocus className={field} value={look.name} onChange={e => setLook({ ...look, name: e.target.value })} placeholder="Trips" />}
            </div>
            <div>
              <label className={labelCls}>Type</label>
              <div className="flex gap-2">
                {(['spending', 'income'] as const).map(k => (
                  <button key={k} type="button" onClick={() => setLook({ ...look, kind: k })}
                    className={`flex-1 rounded-lg border px-2 py-2 text-xs capitalize transition ${look.kind === k ? 'border-accent bg-accent/15 text-accent' : 'border-track text-muted hover:border-accent/50'}`}>{k}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-2">
            <label className={labelCls}>Icon</label>
            <div className="flex flex-wrap gap-1">
              {ICON_CHOICES.map(ic => (
                <button key={ic} type="button" onClick={() => setLook({ ...look, icon: ic })}
                  className={`grid h-8 w-8 place-items-center rounded-lg border text-sm ${look.icon === ic ? 'border-accent bg-accent/15' : 'border-track hover:border-accent/50'}`}>{ic}</button>
              ))}
            </div>
          </div>
          <div className="mt-2">
            <label className={labelCls}>Color</label>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_CHOICES.map(col => (
                <button key={col} type="button" onClick={() => setLook({ ...look, color: col })}
                  className={`h-7 w-7 rounded-full border-2 ${look.color === col ? 'border-ink' : 'border-transparent'}`} style={{ background: col }} />
              ))}
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className="flex items-center gap-2 text-sm text-ink">
              <span className="grid h-6 w-6 place-items-center rounded-full text-[12px]" style={{ background: look.color + '33', color: look.color }}>{look.icon}</span>
              preview
            </span>
            <div className="ml-auto flex items-center gap-2">
              <button className="text-xs text-muted hover:text-ink" onClick={() => setLook(null)}>Cancel</button>
              <button className={btn} disabled={busy || !look.name.trim() || !!nameTaken} onClick={saveLook}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </div>
          {nameTaken && <p className="mt-1 text-xs text-amber-500">That name already exists.</p>}
        </div>
      )}

      {rows.length === 0 && !look ? (
        <p className="text-sm text-muted">
          No categories yet. Tag a transaction with a category, or define one with “+ New”, and it’ll
          appear here to rename, restyle or remove.
        </p>
      ) : (
        <div className="max-h-[46vh] space-y-1 overflow-y-auto">
          {rows.map(r => (
            <div key={r.name} className="rounded-lg px-2 py-1.5 hover:bg-[var(--chip)]">
              {editing === r.name ? (
                <>
                  <div className="flex items-center gap-2">
                    <input autoFocus className={`${field} flex-1`} value={value} onChange={e => setValue(e.target.value)}
                      onKeyDown={e => { if (e.key === 'Enter') save(r.name); if (e.key === 'Escape') setEditing(null) }} />
                    <button className={btn} disabled={busy} onClick={() => save(r.name)}>{busy ? 'Saving…' : 'Save'}</button>
                    <button className="text-xs text-muted hover:text-ink" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                  {willMerge && <p className="mt-1 text-xs text-amber-500">Will merge into existing “{target}”.</p>}
                  <p className="mt-1 text-xs text-faint">Updates {affected} transaction{affected === 1 ? '' : 's'}.</p>
                </>
              ) : (
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm text-ink">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full text-[11px]" style={{ background: r.color + '33', color: r.color }}>{r.icon}</span>
                    {r.name}
                    <span className="text-xs text-faint">· {r.count} tx{r.preset ? ' · preset' : r.defined ? ' · custom' : ''}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    {!r.preset && <button className="text-xs text-muted hover:text-ink" onClick={() => startLook(r)}>Look</button>}
                    <button className="text-xs text-muted hover:text-ink" onClick={() => startRename(r.name)}>Rename</button>
                    <button className="text-xs text-neg hover:opacity-80" disabled={busy || (r.count === 0 && !r.defined)} onClick={() => remove(r)}>Remove</button>
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <button className={btnGhost} onClick={onClose}>Done</button>
      </div>
    </Modal>
  )
}
