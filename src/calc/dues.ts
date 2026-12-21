// "What's due soon" + bill reconciliation (pure). A bill's paid/unpaid state is
// DERIVED by matching the rule against the ledger — works the same whether a
// transaction was typed, CSV-imported, or OFX-imported.

import { Account, RecurringBill, Transaction } from '../types'
import { cardSummary } from './cards'
import { round } from './balances'
import { addMonth } from '../lib/format'

const AMOUNT_TOLERANCE = 0.15

const monthOf = (d: string) => d.slice(0, 7)

/** 'YYYY-MM' + day-of-month → 'YYYY-MM-DD', clamped to the month's length. */
export function clampDayISO(ym: string, day: number): string {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  const d = Math.min(Math.max(day, 1), last)
  return `${ym}-${String(d).padStart(2, '0')}`
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + days)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

/**
 * Does a transaction satisfy a bill rule, ignoring the month? (keyword + account)
 * A transfer counts when the money LEFT the bill's account — e.g. a loan or tuition payment
 * booked as checking → loan. An expense/income must hit the bill's account directly.
 */
export function matchesBillRule(bill: RecurringBill, tx: Transaction): boolean {
  const text = bill.matchText.trim().toLowerCase()
  if (!text) return false
  if (!(tx.description ?? '').toLowerCase().includes(text)) return false
  if (!bill.accountId) return true
  if (tx.kind === 'transfer') return tx.fromAccountId === bill.accountId
  return tx.accountId === bill.accountId
}

/** Does a transaction satisfy a bill rule for month `ym`? (keyword + account + month) */
export function matchesBill(bill: RecurringBill, tx: Transaction, ym: string): boolean {
  return monthOf(tx.date) === ym && matchesBillRule(bill, tx)
}

export type DueStatus = 'paid' | 'upcoming' | 'overdue' | 'skipped'

export interface BillStatus {
  bill: RecurringBill
  dueDate: string
  status: DueStatus
  expected: number
  matched?: Transaction
  /** matched but the amount is >15% off the expected figure. */
  amountDiffers: boolean
}

export function billStatus(bill: RecurringBill, txs: Transaction[], asOf: string): BillStatus {
  const ym = monthOf(asOf)
  const dueDate = clampDayISO(ym, bill.dayOfMonth)
  const matched = txs.find(t => matchesBill(bill, t, ym))
  const skipped = !matched && (bill.skipMonths ?? []).includes(ym)
  const status: DueStatus = matched ? 'paid' : skipped ? 'skipped' : dueDate < asOf ? 'overdue' : 'upcoming'
  const amountDiffers = matched ? Math.abs(matched.amount - bill.amount) > bill.amount * AMOUNT_TOLERANCE : false
  return { bill, dueDate, status, expected: bill.amount, matched, amountDiffers }
}

export interface DueItem {
  id: string
  kind: 'bill' | 'card'
  label: string
  sublabel?: string
  date: string
  amount: number
  /** Credit-card dues only: the statement's minimum payment, if known. */
  min?: number
  /** true ⇒ `min` is an estimate (no stored figure). */
  minEstimated?: boolean
  status: DueStatus
}

/**
 * Unpaid obligations in the near term: unpaid/overdue bills (this month) plus
 * credit-card payments due within `windowDays`. Sorted by date, soonest first.
 */
export function upcomingDues(
  bills: RecurringBill[], accounts: Account[], txs: Transaction[], asOf: string, windowDays = 35,
): DueItem[] {
  const horizon = addDaysISO(asOf, windowDays)
  const items: DueItem[] = []

  for (const bill of bills) {
    if (bill.active === false) continue
    const st = billStatus(bill, txs, asOf)
    if (st.status === 'paid' || st.status === 'skipped') continue
    if (st.status === 'upcoming' && st.dueDate > horizon) continue
    items.push({ id: bill.id, kind: 'bill', label: bill.name, sublabel: bill.category, date: st.dueDate, amount: bill.amount, status: st.status })
  }

  for (const a of accounts) {
    if (a.type !== 'credit_card' || a.archived || !a.dueDay) continue
    const cs = cardSummary(a, txs, asOf)
    if (cs.owed <= 0 || !cs.dueDate || cs.dueDate > horizon) continue
    const dueAmt = cs.statement && cs.statement > 0 ? cs.statement : cs.owed
    items.push({ id: a.id, kind: 'card', label: `${a.name} payment`, sublabel: 'Credit card', date: cs.dueDate, amount: dueAmt, min: cs.minimum ?? undefined, minEstimated: cs.minimumEstimated || undefined, status: 'upcoming' })
  }

  return items.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))
}

// ISS-23 — per-bill history: the month-by-month paid/missed timeline and every transaction
// that ever satisfied the rule. All DERIVED from the ledger (same matcher as billStatus).

export interface BillMonth {
  ym: string
  dueDate: string
  matched?: Transaction
  paid: boolean
  /** Amount actually paid that month (matched.amount), if any. */
  amount?: number
  /** Paid, but >15% off the expected figure. */
  amountDiffers: boolean
  /** Due date has passed with no match (and not waived). */
  missed: boolean
  /** Due date is still in the future. */
  upcoming: boolean
  /** Month was waived/skipped (no bill that month). */
  skipped: boolean
}

export interface BillHistory {
  bill: RecurringBill
  /** Newest month first, from the first month with a match (or the current month) to now. */
  months: BillMonth[]
  /** Every transaction matching the rule across the whole ledger, newest first. */
  matches: Transaction[]
  paidCount: number
  missedCount: number
  /** Average of all matched amounts — the real typical cost vs. the expected figure. */
  avgPaid?: number
  lastPaid?: Transaction
}

/**
 * A bill's history: the month timeline (paid/missed/upcoming, with the amount paid and whether
 * it drifted) plus the actual matched transactions. The timeline starts at the earliest match so
 * it never invents "missed" months from before the bill existed; it's capped at `maxMonths`.
 */
export function billHistory(bill: RecurringBill, txs: Transaction[], asOf: string, maxMonths = 12): BillHistory {
  const matches = txs
    .filter(t => matchesBillRule(bill, t))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)) // newest first

  const nowYm = monthOf(asOf)
  const earliest = matches.length ? monthOf(matches[matches.length - 1].date) : nowYm
  const startYm = earliest < nowYm ? earliest : nowYm

  const yms: string[] = []
  for (let ym = nowYm; ym >= startYm && yms.length < maxMonths; ym = addMonth(ym, -1)) yms.push(ym)

  const months: BillMonth[] = yms.map(ym => {
    const dueDate = clampDayISO(ym, bill.dayOfMonth)
    const matched = matches.find(t => monthOf(t.date) === ym)
    const amountDiffers = matched ? Math.abs(matched.amount - bill.amount) > bill.amount * AMOUNT_TOLERANCE : false
    const future = dueDate > asOf
    const skipped = !matched && (bill.skipMonths ?? []).includes(ym)
    return {
      ym, dueDate, matched, paid: !!matched, amount: matched?.amount,
      amountDiffers, missed: !matched && !future && !skipped, upcoming: !matched && future, skipped,
    }
  })

  const avgPaid = matches.length
    ? round(matches.reduce((s, t) => s + t.amount, 0) / matches.length)
    : undefined

  return {
    bill, months, matches,
    paidCount: months.filter(m => m.paid).length,
    missedCount: months.filter(m => m.missed).length,
    avgPaid, lastPaid: matches[0],
  }
}
