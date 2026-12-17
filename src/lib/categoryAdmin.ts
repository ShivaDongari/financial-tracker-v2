// ISS-17: category management (rename / merge / delete across all transactions).
import { Transaction } from '../types'
import { categoryMeta, CATEGORY_NAMES } from './categories'

export interface CategoryStat { name: string; count: number; color: string; icon: string; preset: boolean }

const PRESET_SET = new Set(CATEGORY_NAMES.map(n => n.toLowerCase()))

/**
 * Distinct categories used across transactions (expense/income only — transfers carry none),
 * with usage counts + display meta and whether the name is a built-in preset. Sorted by count
 * desc, then name A→Z.
 */
export function listCategoriesInUse(txs: Transaction[]): CategoryStat[] {
  const map = new Map<string, number>()
  for (const t of txs) {
    const name = t.category?.trim()
    if (!name) continue
    map.set(name, (map.get(name) ?? 0) + 1)
  }
  return [...map.entries()]
    .map(([name, count]) => {
      const m = categoryMeta(name)
      return { name, count, color: m.color, icon: m.icon, preset: PRESET_SET.has(name.toLowerCase()) }
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/** Custom (non-preset) category names in use — for showing them as chips in the form. */
export function customCategoriesInUse(txs: Transaction[]): string[] {
  return listCategoriesInUse(txs).filter(c => !c.preset).map(c => c.name)
}

/**
 * Transactions whose category matches `from` (trimmed), re-tagged to `to` (trimmed) — or made
 * UNCATEGORIZED when `to` is empty (delete). If `to` is an existing category this is a merge.
 * Returns only the changed transactions, ready for a bulk write. A no-op (same name) or an
 * empty `from` yields [].
 */
export function recategorizeTxs(txs: Transaction[], from: string, to: string): Transaction[] {
  const f = from.trim()
  const t = to.trim()
  if (!f || f === t) return []
  return txs
    .filter(x => (x.category?.trim() ?? '') === f)
    .map(x => ({ ...x, category: t || undefined }))
}
