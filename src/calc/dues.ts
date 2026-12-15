// "What's due soon" + bill reconciliation (pure). A bill's paid/unpaid state is
// DERIVED by matching the rule against the ledger — works the same whether a
// transaction was typed, CSV-imported, or OFX-imported.

import { Account, RecurringBill, Transaction } from '../types'
import { cardSummary } from './cards'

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

/** Does a transaction satisfy a bill rule for month `ym`? (keyword + account + month) */
export function matchesBill(bill: RecurringBill, tx: Transaction, ym: string): boolean {
  if (tx.kind === 'transfer') return false
  if (monthOf(tx.date) !== ym) return false
  if (bill.accountId && tx.accountId !== bill.accountId) return false
  const text = bill.matchText.trim().toLowerCase()
  if (!text) return false
  return (tx.description ?? '').toLowerCase().includes(text)
}

export type DueStatus = 'paid' | 'upcoming' | 'overdue'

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
  const status: DueStatus = matched ? 'paid' : dueDate < asOf ? 'overdue' : 'upcoming'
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
    if (st.status === 'paid') continue
    if (st.status === 'upcoming' && st.dueDate > horizon) continue
    items.push({ id: bill.id, kind: 'bill', label: bill.name, sublabel: bill.category, date: st.dueDate, amount: bill.amount, status: st.status })
  }

  for (const a of accounts) {
    if (a.type !== 'credit_card' || a.archived || !a.dueDay) continue
    const cs = cardSummary(a, txs, asOf)
    if (cs.owed <= 0 || !cs.dueDate || cs.dueDate > horizon) continue
    const dueAmt = cs.statement && cs.statement > 0 ? cs.statement : cs.owed
    items.push({ id: a.id, kind: 'card', label: `${a.name} payment`, sublabel: 'Credit card', date: cs.dueDate, amount: dueAmt, status: 'upcoming' })
  }

  return items.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0))
}
