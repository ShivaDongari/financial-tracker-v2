import { describe, it, expect } from 'vitest'
import { Account, RecurringBill, Transaction, TxKind } from '../../types'
import { matchesBill, billStatus, upcomingDues, clampDayISO, addDaysISO } from '../dues'

let seq = 0
const tx = (kind: TxKind, amount: number, over: Partial<Transaction> = {}): Transaction => ({
  id: over.id ?? `tx${++seq}`, date: over.date ?? '2026-12-05', kind,
  description: over.description ?? '', amount, createdAt: over.createdAt ?? '2026-12-05', ...over,
})
const bill = (over: Partial<RecurringBill> = {}): RecurringBill => ({
  id: over.id ?? `bill${++seq}`, name: over.name ?? 'Netflix', matchText: over.matchText ?? 'NETFLIX',
  accountId: over.accountId ?? 'chk', amount: over.amount ?? 15.99, dayOfMonth: over.dayOfMonth ?? 13,
  createdAt: '2026-01-01', ...over,
})

describe('date helpers', () => {
  it('clampDayISO clamps to month length', () => {
    expect(clampDayISO('2026-12', 13)).toBe('2026-12-13')
    expect(clampDayISO('2026-02', 31)).toBe('2026-02-28')
  })
  it('addDaysISO crosses month boundaries', () => {
    expect(addDaysISO('2026-12-20', 15)).toBe('2027-01-04')
  })
})

describe('matchesBill', () => {
  const b = bill({ accountId: 'chk', matchText: 'NETFLIX' })
  it('matches on keyword + account + month', () => {
    expect(matchesBill(b, tx('expense', 15.99, { accountId: 'chk', description: 'NETFLIX.COM', date: '2026-12-13' }), '2026-12')).toBe(true)
  })
  it('rejects wrong account, wrong month, transfers, non-matching text', () => {
    expect(matchesBill(b, tx('expense', 15.99, { accountId: 'other', description: 'NETFLIX', date: '2026-12-13' }), '2026-12')).toBe(false)
    expect(matchesBill(b, tx('expense', 15.99, { accountId: 'chk', description: 'NETFLIX', date: '2026-11-13' }), '2026-12')).toBe(false)
    expect(matchesBill(b, tx('transfer', 15.99, { fromAccountId: 'chk', description: 'NETFLIX', date: '2026-12-13' }), '2026-12')).toBe(false)
    expect(matchesBill(b, tx('expense', 15.99, { accountId: 'chk', description: 'HULU', date: '2026-12-13' }), '2026-12')).toBe(false)
  })
})

describe('billStatus', () => {
  const b = bill({ accountId: 'chk', matchText: 'NETFLIX', amount: 15.99, dayOfMonth: 13 })
  it('paid when a matching tx exists this month', () => {
    const s = billStatus(b, [tx('expense', 16.49, { accountId: 'chk', description: 'NETFLIX.COM', date: '2026-12-11' })], '2026-12-20')
    expect(s.status).toBe('paid')
    expect(s.amountDiffers).toBe(false) // 16.49 vs 15.99 within 15%
  })
  it('flags a big amount difference on a paid bill', () => {
    const s = billStatus(b, [tx('expense', 40, { accountId: 'chk', description: 'NETFLIX', date: '2026-12-11' })], '2026-12-20')
    expect(s.status).toBe('paid')
    expect(s.amountDiffers).toBe(true)
  })
  it('upcoming before the due date, overdue after (unpaid)', () => {
    expect(billStatus(b, [], '2026-12-05').status).toBe('upcoming')
    expect(billStatus(b, [], '2026-12-20').status).toBe('overdue')
    expect(billStatus(b, [], '2026-12-13').dueDate).toBe('2026-12-13')
  })
})

describe('upcomingDues', () => {
  const chk: Account = { id: 'chk', name: 'Chase', type: 'checking', openingBalance: 0, openingDate: '2026-01-01' }
  const card: Account = { id: 'cc', name: 'Visa', type: 'credit_card', openingBalance: 0, openingDate: '2026-01-01', dueDay: 28, statementDay: 10, creditLimit: 1000 }
  const netflix = bill({ id: 'nf', name: 'Netflix', matchText: 'NETFLIX', accountId: 'chk', amount: 15.99, dayOfMonth: 13 })
  const rent = bill({ id: 'rent', name: 'Rent', matchText: 'RENT', accountId: 'chk', amount: 1200, dayOfMonth: 1 })

  it('lists unpaid bills + card payment, sorted, skips paid', () => {
    const txs = [
      tx('expense', 15.99, { accountId: 'chk', description: 'NETFLIX.COM', date: '2026-12-13' }), // netflix paid
      tx('expense', 300, { accountId: 'cc', description: 'Flight', date: '2026-12-02' }),          // card owes 300
    ]
    // as-of after the Dec-10 statement close, so the Dec-2 charge is on the statement
    const items = upcomingDues([netflix, rent], [chk, card], txs, '2026-12-15')
    // netflix paid → gone; rent overdue (due 1st); card payment due 28th
    expect(items.map(i => i.id)).toEqual(['rent', 'cc'])
    expect(items[0]).toMatchObject({ kind: 'bill', status: 'overdue', amount: 1200 })
    expect(items[1]).toMatchObject({ kind: 'card', date: '2026-12-28', amount: 300 })
  })

  it('skips paused bills and cards with nothing owed', () => {
    const paused = bill({ id: 'p', matchText: 'GYM', accountId: 'chk', active: false, dayOfMonth: 5 })
    const items = upcomingDues([paused], [card], [], '2026-12-05')
    expect(items).toEqual([]) // paused bill skipped; card owes 0
  })
})
