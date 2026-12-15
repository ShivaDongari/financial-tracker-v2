// Credit-card calculations (pure). Statement balance is DERIVED from the ledger
// as of the statement-close date — never stored (spec §4.3 philosophy).

import { Account, Transaction } from '../types'
import { balance, round } from './balances'

/** Clamp a day-of-month to a valid day for that year/month (e.g. 31 → 28 in Feb). */
function clampDay(year: number, month0: number, day: number): number {
  const lastDay = new Date(year, month0 + 1, 0).getDate()
  return Math.min(Math.max(day, 1), lastDay)
}
const iso = (y: number, m0: number, d: number) =>
  `${y}-${String(m0 + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** Most recent occurrence of `day`-of-month on or before `asOf` (YYYY-MM-DD). */
export function mostRecentDayOnOrBefore(day: number, asOf: string): string {
  const [y, m, d] = asOf.split('-').map(Number)
  const here = clampDay(y, m - 1, day)
  if (d >= here) return iso(y, m - 1, here)
  const pm = new Date(y, m - 2, 1)
  return iso(pm.getFullYear(), pm.getMonth(), clampDay(pm.getFullYear(), pm.getMonth(), day))
}

/** Next occurrence of `day`-of-month on or after `asOf` (YYYY-MM-DD). */
export function nextDayOnOrAfter(day: number, asOf: string): string {
  const [y, m, d] = asOf.split('-').map(Number)
  const here = clampDay(y, m - 1, day)
  if (d <= here) return iso(y, m - 1, here)
  const nm = new Date(y, m, 1)
  return iso(nm.getFullYear(), nm.getMonth(), clampDay(nm.getFullYear(), nm.getMonth(), day))
}

export interface CardSummary {
  /** Live amount owed right now. */
  owed: number
  /** Amount owed as of the last statement close (what's actually due this cycle). */
  statement: number | null
  limit: number | null
  /** limit − owed. */
  available: number | null
  /** owed ÷ limit × 100 (null if no limit). */
  utilization: number | null
  statementCloseDate: string | null
  dueDate: string | null
}

export function cardSummary(account: Account, txs: Transaction[], asOf: string): CardSummary {
  const owed = balance(account, txs)
  const limit = account.creditLimit != null ? account.creditLimit : null
  const available = limit != null ? round(limit - owed) : null
  const utilization = limit && limit > 0 ? round((owed / limit) * 100) : null

  let statement: number | null = null
  let statementCloseDate: string | null = null
  if (account.statementDay) {
    statementCloseDate = mostRecentDayOnOrBefore(account.statementDay, asOf)
    statement = balance(account, txs.filter(t => t.date <= statementCloseDate!))
  }
  const dueDate = account.dueDay ? nextDayOnOrAfter(account.dueDay, asOf) : null

  return { owed, statement, limit, available, utilization, statementCloseDate, dueDate }
}

/** Utilization health band for coloring. */
export function utilizationBand(pct: number | null): 'none' | 'good' | 'warn' | 'high' {
  if (pct == null) return 'none'
  if (pct < 30) return 'good'
  if (pct < 70) return 'warn'
  return 'high'
}
