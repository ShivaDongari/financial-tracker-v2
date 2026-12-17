// ISS-6 follow-up: counterparty rename/merge. Keeps the per-person breakdown honest by
// collapsing spelling variants of the same person/source into one name.
import { Transaction } from '../types'

export interface CounterpartyStat { name: string; count: number }

/**
 * Distinct counterparties across all transactions, with how many transactions use each.
 * Blank/whitespace counterparties are ignored. Sorted by count desc, then name A→Z.
 */
export function listCounterparties(txs: Transaction[]): CounterpartyStat[] {
  const map = new Map<string, number>()
  for (const t of txs) {
    const name = t.counterparty?.trim()
    if (!name) continue
    map.set(name, (map.get(name) ?? 0) + 1)
  }
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/**
 * Transactions whose counterparty exactly matches `from` (trimmed), re-tagged to `to` (trimmed).
 * Returns ONLY the changed transactions, ready for a bulk write. If `to` already exists on other
 * transactions this is effectively a merge. A no-op (same name), or an empty `from`/`to`, yields [].
 */
export function renameCounterpartyTxs(txs: Transaction[], from: string, to: string): Transaction[] {
  const f = from.trim()
  const t = to.trim()
  if (!f || !t || f === t) return []
  return txs
    .filter(x => (x.counterparty?.trim() ?? '') === f)
    .map(x => ({ ...x, counterparty: t }))
}
