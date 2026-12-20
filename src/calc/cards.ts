// Credit-card calculations (pure). Statement balance is DERIVED from the ledger
// as of the statement-close date — never stored (spec §4.3 philosophy).

import { Account, Transaction } from '../types'
import { balance, round, txEffectOnAccount } from './balances'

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
  /** The statement's minimum payment due (stored on the account; null if unset). */
  minimumDue: number | null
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
  const minimumDue = account.minimumDue != null ? account.minimumDue : null

  let statement: number | null = null
  let statementCloseDate: string | null = null
  if (account.statementDay) {
    statementCloseDate = mostRecentDayOnOrBefore(account.statementDay, asOf)
    statement = balance(account, txs.filter(t => t.date <= statementCloseDate!))
  }
  const dueDate = account.dueDay ? nextDayOnOrAfter(account.dueDay, asOf) : null

  return { owed, statement, minimumDue, limit, available, utilization, statementCloseDate, dueDate }
}

export type CardDueStatus = 'paid' | 'upcoming' | 'overdue' | 'none'

export interface CardStatementDue {
  statementCloseDate: string | null
  /** Amount owed as of statement close — what's due this cycle (0 ⇒ nothing due). */
  statement: number
  minimumDue: number | null
  /** The day THIS statement must be paid by: the first due-day after its close. */
  dueDate: string | null
  /** Payments/credits posted to the card since the statement closed. */
  paidToward: number
  status: CardDueStatus
}

/**
 * The card's CURRENT statement obligation, as a bill-like item: how much is due, the
 * minimum, when it's due, and whether it's been paid — all DERIVED from the ledger.
 * "Paid" means credits posted to the card SINCE the statement closed cover the statement
 * balance (a payment dated on/before the close belonged to the prior statement). The due
 * date is the first due-day after this statement's close, so a payment made during the
 * cycle isn't mistaken for paying the statement that closes at its end.
 */
export function cardStatementDue(account: Account, txs: Transaction[], asOf: string): CardStatementDue {
  const owed = balance(account, txs)
  const statementCloseDate = account.statementDay ? mostRecentDayOnOrBefore(account.statementDay, asOf) : null
  const statement = round(statementCloseDate
    ? balance(account, txs.filter(t => t.date <= statementCloseDate))
    : owed)
  const minimumDue = account.minimumDue != null ? account.minimumDue : null
  const dueDate = account.dueDay
    ? nextDayOnOrAfter(account.dueDay, statementCloseDate ?? asOf)
    : null

  // Credits (payments/refunds) posted after the statement closed, up to today.
  let paidToward = 0
  if (statementCloseDate) {
    for (const t of txs) {
      if (t.date <= statementCloseDate || t.date > asOf) continue
      const e = txEffectOnAccount(t, account)
      if (e < 0) paidToward += -e
    }
  }
  paidToward = round(paidToward)

  let status: CardDueStatus
  if (statement <= 0) status = 'none'
  else if (paidToward + 0.01 >= statement) status = 'paid'
  else if (dueDate && dueDate < asOf) status = 'overdue'
  else status = 'upcoming'

  return { statementCloseDate, statement, minimumDue, dueDate, paidToward, status }
}

/** Utilization health band for coloring. */
export function utilizationBand(pct: number | null): 'none' | 'good' | 'warn' | 'high' {
  if (pct == null) return 'none'
  if (pct < 30) return 'good'
  if (pct < 70) return 'warn'
  return 'high'
}
