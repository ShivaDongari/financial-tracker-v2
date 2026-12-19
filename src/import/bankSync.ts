// FinTracker v2 — receiver for the "FinTracker Sync" browser extension (pure + tiny DOM glue).
//
// The extension scrapes a bank portal's DOM and hands transactions to the app by opening
//   <app-url>/#/import?bank_sync=<encodeURIComponent(JSON.stringify(txs))>
// Each tx is { date:'YYYY-MM-DD', description, amount:+number, type, category?, bank? }.
//
// We capture that payload before the router runs, then feed it through the SAME import
// pipeline as the file/paste importers (buildCandidates → preview → dedup → putTransactions)
// so account-pick, dedup, routing rules and the review step all apply. Nothing auto-saves.

import { round } from '../calc/balances'
import { RawRow } from './candidates'
import { mapBankCategory } from './categoryGuess'

export interface BankSyncTx {
  date: string
  description: string
  amount: number
  type?: 'expense' | 'income' | 'transfer'
  category?: string
  /** The bank's OWN category label for this row (its taxonomy, e.g. "Gas", "Groceries"),
   *  scraped from the portal when shown. Mapped to a FinTracker category on import, and
   *  trusted over keyword guessing. */
  bankCategory?: string
  bank?: string
}

const KEY = 'ft_pending_bank_sync'

/** True for a payload entry that has the minimum we need to import it. */
function isValid(t: unknown): t is BankSyncTx {
  if (!t || typeof t !== 'object') return false
  const o = t as Record<string, unknown>
  return typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date)
    && typeof o.amount === 'number' && isFinite(o.amount)
    && typeof o.description === 'string'
}

/** Parse the `bank_sync=` payload out of a URL hash string. Returns null if absent/invalid. */
export function parseBankSyncHash(hash: string): BankSyncTx[] | null {
  const m = hash.match(/[#&?]bank_sync=([^&]+)/)
  if (!m) return null
  try {
    const decoded = decodeURIComponent(m[1])
    const arr = JSON.parse(decoded)
    if (!Array.isArray(arr)) return null
    const txs = arr.filter(isValid)
    return txs.length ? txs : null
  } catch {
    return null
  }
}

/**
 * Map extension transactions to signed-cash RawRows for buildCandidates. The extension gives
 * a positive magnitude plus a `type`. Both `income` (e.g. a refund/credit) and `transfer`
 * (a credit-card bill PAYMENT) are money IN to the imported account (+) — a payment reduces
 * what the card owes, so it must never import as spending; everything else is money out (−).
 * A `transfer` row has no counterpart account here, so by default it lands as income; add a
 * routing rule (pattern → the funding account) and buildCandidates makes it a real transfer
 * INTO the card (money-in → from = funding account, to = card). The review step shows it first.
 */
export function bankSyncToRows(txs: BankSyncTx[]): RawRow[] {
  return txs.map(t => {
    const moneyIn = t.type === 'income' || t.type === 'transfer'
    return {
      date: t.date,
      amount: round(moneyIn ? Math.abs(t.amount) : -Math.abs(t.amount)),
      description: t.description,
      // Carry the bank's own category (mapped) so an imported row keeps the bank's label
      // instead of being re-guessed from the merchant name. Undefined when unknown/absent.
      category: mapBankCategory(t.bankCategory),
    }
  })
}

/**
 * Read a bank_sync payload from the current URL hash and stash it for after sign-in/routing,
 * then rewrite the hash to the transactions page. Call ONCE at startup, before React mounts,
 * so the router's unknown-route redirect can't drop the payload. No-op when none is present.
 */
export function captureBankSync(): void {
  if (typeof window === 'undefined') return
  const txs = parseBankSyncHash(window.location.hash)
  if (!txs) return
  try { sessionStorage.setItem(KEY, JSON.stringify(txs)) } catch { /* ignore */ }
  // Land on the transactions page; the page consumes the stash and opens the importer.
  window.location.hash = '#/transactions'
}

/** Take and clear any stashed bank_sync payload (consumed once by the transactions page). */
export function consumeBankSync(): BankSyncTx[] | null {
  if (typeof window === 'undefined') return null
  let raw: string | null = null
  try { raw = sessionStorage.getItem(KEY); if (raw) sessionStorage.removeItem(KEY) } catch { /* ignore */ }
  if (!raw) return null
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) && arr.length ? (arr as BankSyncTx[]) : null
  } catch {
    return null
  }
}
