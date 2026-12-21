import { describe, it, expect } from 'vitest'
import { Account, RecurringBill, Transaction, TxKind } from '../../types'
import { matchesBill, matchesBillRule, billStatus, billHistory, upcomingDues, clampDayISO, addDaysISO } from '../dues'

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
  it('rejects wrong account, wrong month, non-matching text, and a transfer OUT of a different account', () => {
    expect(matchesBill(b, tx('expense', 15.99, { accountId: 'other', description: 'NETFLIX', date: '2026-12-13' }), '2026-12')).toBe(false)
    expect(matchesBill(b, tx('expense', 15.99, { accountId: 'chk', description: 'NETFLIX', date: '2026-11-13' }), '2026-12')).toBe(false)
    expect(matchesBill(b, tx('expense', 15.99, { accountId: 'chk', description: 'HULU', date: '2026-12-13' }), '2026-12')).toBe(false)
    // transfer counts only when money LEFT the bill's account; a transfer from elsewhere doesn't
    expect(matchesBill(b, tx('transfer', 15.99, { fromAccountId: 'other', toAccountId: 'chk', description: 'NETFLIX', date: '2026-12-13' }), '2026-12')).toBe(false)
  })

  it('a transfer OUT of the bill account pays the bill (e.g. a loan/tuition payment)', () => {
    const loanBill = bill({ accountId: 'chk', matchText: 'WEB RMS 800-932-2851 COLLECTION', amount: 175 })
    const pay = tx('transfer', 175, { fromAccountId: 'chk', toAccountId: 'tuition', description: 'WEB RMS 800-932-2851 COLLECTION', date: '2026-12-16' })
    expect(matchesBill(loanBill, pay, '2026-12')).toBe(true)
    expect(billStatus(loanBill, [pay], '2026-12-21').status).toBe('paid')
  })
})

describe('skip / waive a month', () => {
  const b = bill({ accountId: 'chk', matchText: 'PF SCHAUMBURG', dayOfMonth: 17, amount: 25.05 })
  it('a skipped month is not overdue, and drops out of upcomingDues', () => {
    const skipped = { ...b, skipMonths: ['2026-12'] }
    // without the skip it would be overdue on the 21st (due day 17, no payment)
    expect(billStatus(b, [], '2026-12-21').status).toBe('overdue')
    expect(billStatus(skipped, [], '2026-12-21').status).toBe('skipped')
    expect(upcomingDues([skipped], [], [], '2026-12-21').some(d => d.id === skipped.id)).toBe(false)
  })
  it('a real payment still wins over a skip', () => {
    const skipped = { ...b, skipMonths: ['2026-12'] }
    const pay = tx('expense', 25.05, { accountId: 'chk', description: 'PF SCHAUMBURG IL', date: '2026-12-17' })
    expect(billStatus(skipped, [pay], '2026-12-21').status).toBe('paid')
  })
  it("billHistory marks the month skipped, not missed", () => {
    const skipped = { ...b, skipMonths: ['2026-12'] }
    const h = billHistory(skipped, [], '2026-12-21')
    const dec = h.months.find(m => m.ym === '2026-12')!
    expect(dec.skipped).toBe(true)
    expect(dec.missed).toBe(false)
    expect(h.missedCount).toBe(0)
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

describe('matchesBillRule', () => {
  const b = bill({ accountId: 'chk', matchText: 'NETFLIX' })
  it('matches on keyword + account regardless of month', () => {
    expect(matchesBillRule(b, tx('expense', 15.99, { accountId: 'chk', description: 'NETFLIX.COM', date: '2026-03-13' }))).toBe(true)
    expect(matchesBillRule(b, tx('expense', 15.99, { accountId: 'chk', description: 'NETFLIX.COM', date: '2026-11-13' }))).toBe(true)
  })
})

describe('billHistory', () => {
  const b = bill({ id: 'nf', matchText: 'NETFLIX', accountId: 'chk', amount: 15.99, dayOfMonth: 13 })
  const t = (date: string, amount: number) => tx('expense', amount, { accountId: 'chk', description: 'NETFLIX.COM', date })

  it('builds a newest-first month timeline from the first match to now, with paid/missed/upcoming', () => {
    // paid Oct & Dec; Nov missed; asOf Dec 20 so Dec is already paid
    const h = billHistory(b, [t('2026-10-13', 15.99), t('2026-12-11', 15.99)], '2026-12-20')
    expect(h.months.map(m => m.ym)).toEqual(['2026-12', '2026-11', '2026-10']) // newest first, starts at first match
    expect(h.months.map(m => m.paid)).toEqual([true, false, true])
    expect(h.months[1].missed).toBe(true)      // Nov: due date passed, no match
    expect(h.paidCount).toBe(2)
    expect(h.missedCount).toBe(1)
    expect(h.matches).toHaveLength(2)          // every matching tx, newest first
    expect(h.matches[0].date).toBe('2026-12-11')
  })

  it('marks the current month upcoming when its due date has not arrived', () => {
    const h = billHistory(b, [t('2026-11-13', 15.99)], '2026-12-05') // due 13th, asOf 5th
    expect(h.months[0]).toMatchObject({ ym: '2026-12', paid: false, upcoming: true, missed: false })
  })

  it('averages the actual amounts paid and flags drift', () => {
    const h = billHistory(b, [t('2026-11-13', 15.99), t('2026-12-11', 24.99)], '2026-12-20')
    expect(h.avgPaid).toBe(20.49)
    expect(h.months.find(m => m.ym === '2026-12')!.amountDiffers).toBe(true) // 24.99 vs 15.99 > 15%
    expect(h.lastPaid!.amount).toBe(24.99)
  })

  it('with no matches shows just the current month and no false misses', () => {
    const h = billHistory(b, [], '2026-12-20')
    expect(h.months).toHaveLength(1)
    expect(h.months[0]).toMatchObject({ ym: '2026-12', missed: true })
    expect(h.matches).toEqual([])
    expect(h.avgPaid).toBeUndefined()
  })

  it('caps the timeline at maxMonths but keeps all matches', () => {
    const txs = Array.from({ length: 10 }, (_, i) => t(`2026-${String(i + 1).padStart(2, '0')}-13`, 15.99))
    const h = billHistory(b, txs, '2026-12-20', 3)
    expect(h.months).toHaveLength(3)                 // only the 3 most recent months
    expect(h.months.map(m => m.ym)).toEqual(['2026-12', '2026-11', '2026-10'])
    expect(h.matches).toHaveLength(10)               // but every match is still listed
  })
})
