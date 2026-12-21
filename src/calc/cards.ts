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

// ── Minimum-payment estimate ────────────────────────────────────────────────
// Used ONLY as a fallback when the statement minimum isn't stored. Issuers set the
// minimum as roughly: the greater of a flat floor or (interest + fees charged this
// cycle) + ~1% of the statement balance. Approximate — issuer formulas & rounding vary.
const MIN_FLOOR = 40
const MIN_PRINCIPAL_PCT = 0.01
const FEES_CATEGORY = 'fees & charges'

/** The calendar day before an ISO date (no timezone math). */
function prevDayISO(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number)
  const dt = new Date(y, m - 1, d - 1)
  return iso(dt.getFullYear(), dt.getMonth(), dt.getDate())
}

/** Interest + fees charged to the card within the one statement cycle ending at `close`. */
function feesInterestInCycle(account: Account, txs: Transaction[], close: string): number {
  if (!account.statementDay) return 0
  const prevClose = mostRecentDayOnOrBefore(account.statementDay, prevDayISO(close))
  let sum = 0
  for (const t of txs) {
    if (t.date <= prevClose || t.date > close) continue
    if ((t.category ?? '').toLowerCase() !== FEES_CATEGORY) continue
    const e = txEffectOnAccount(t, account)
    if (e > 0) sum += e
  }
  return round(sum)
}

export interface EffectiveMinimum {
  /** The minimum payment to display (USD). */
  value: number
  /** true ⇒ derived/estimated (no stored statement figure); approximate. */
  estimated: boolean
}

/**
 * The minimum payment to show for a card. Prefers the stored statement figure (exact — what
 * the user entered off their bill). When none is stored, ESTIMATES it from the statement the
 * way issuers do — interest & fees charged this cycle + ~1% of the statement balance, floored
 * at $40 and capped at the statement — and flags it `estimated`. The estimate is approximate
 * (±~$1): a ballpark for cards you haven't entered, never a replacement for the real figure.
 */
export function effectiveMinimum(
  account: Account,
  txs: Transaction[],
  statement: number | null,
  statementCloseDate: string | null,
): EffectiveMinimum | null {
  if (account.minimumDue != null) return { value: account.minimumDue, estimated: false }
  if (statement == null || statement <= 0 || !statementCloseDate) return null
  const feesInterest = feesInterestInCycle(account, txs, statementCloseDate)
  const est = Math.min(statement, Math.max(MIN_FLOOR, round(statement * MIN_PRINCIPAL_PCT + feesInterest)))
  return { value: round(est), estimated: true }
}

export interface CardSummary {
  /** Live amount owed right now. */
  owed: number
  /** Amount owed as of the last statement close (what's actually due this cycle). */
  statement: number | null
  /** The statement's minimum payment due (stored on the account; null if unset). */
  minimumDue: number | null
  /** The minimum to display: the stored figure when set, else an estimate. null if unknown. */
  minimum: number | null
  /** true ⇒ `minimum` is an estimate (no stored figure). */
  minimumEstimated: boolean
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
  const min = effectiveMinimum(account, txs, statement, statementCloseDate)

  return {
    owed, statement, minimumDue, minimum: min?.value ?? null, minimumEstimated: min?.estimated ?? false,
    limit, available, utilization, statementCloseDate, dueDate,
  }
}

export type CardDueStatus = 'paid' | 'upcoming' | 'overdue' | 'none'

export interface CardStatementDue {
  statementCloseDate: string | null
  /** Amount owed as of statement close — what's due this cycle (0 ⇒ nothing due). */
  statement: number
  minimumDue: number | null
  /** The minimum to display: the stored figure when set, else an estimate. null if unknown. */
  minimum: number | null
  /** true ⇒ `minimum` is an estimate (no stored figure). */
  minimumEstimated: boolean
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

  const min = effectiveMinimum(account, txs, statement, statementCloseDate)

  return {
    statementCloseDate, statement, minimumDue, minimum: min?.value ?? null,
    minimumEstimated: min?.estimated ?? false, dueDate, paidToward, status,
  }
}

/** Utilization health band for coloring. */
export function utilizationBand(pct: number | null): 'none' | 'good' | 'warn' | 'high' {
  if (pct == null) return 'none'
  if (pct < 30) return 'good'
  if (pct < 70) return 'warn'
  return 'high'
}
