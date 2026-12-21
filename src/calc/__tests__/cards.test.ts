import { describe, it, expect } from 'vitest'
import { Account, Transaction, TxKind } from '../../types'
import { balance } from '../balances'
import { cardSummary, cardStatementDue, effectiveMinimum, mostRecentDayOnOrBefore, nextDayOnOrAfter, utilizationBand } from '../cards'

let seq = 0
const card = (over: Partial<Account> = {}): Account => ({
  id: over.id ?? `card${++seq}`,
  name: 'Visa',
  type: 'credit_card',
  openingBalance: over.openingBalance ?? 0,
  openingDate: over.openingDate ?? '2026-01-01',
  ...over,
})
const tx = (kind: TxKind, amount: number, over: Partial<Transaction> = {}): Transaction => ({
  id: over.id ?? `tx${++seq}`,
  date: over.date ?? '2026-06-15',
  kind,
  description: over.description ?? kind,
  amount,
  createdAt: over.createdAt ?? '2026-06-15',
  ...over,
})

describe('date helpers', () => {
  it('mostRecentDayOnOrBefore rolls back a month and clamps short months', () => {
    expect(mostRecentDayOnOrBefore(15, '2026-12-20')).toBe('2026-12-15')
    expect(mostRecentDayOnOrBefore(15, '2026-12-10')).toBe('2026-11-15')
    expect(mostRecentDayOnOrBefore(15, '2026-12-15')).toBe('2026-12-15') // inclusive
    expect(mostRecentDayOnOrBefore(31, '2026-03-05')).toBe('2026-02-28') // Feb clamp
  })

  it('nextDayOnOrAfter rolls forward across year boundary', () => {
    expect(nextDayOnOrAfter(5, '2026-12-20')).toBe('2027-01-05')
    expect(nextDayOnOrAfter(5, '2026-12-03')).toBe('2026-12-05')
    expect(nextDayOnOrAfter(5, '2026-12-05')).toBe('2026-12-05') // inclusive
  })
})

describe('cardSummary', () => {
  const cc = card({ id: 'cc', creditLimit: 1000, statementDay: 10, dueDay: 28, openingDate: '2026-06-01' })
  const txs: Transaction[] = [
    tx('expense', 300, { accountId: 'cc', date: '2026-06-05', category: 'Shopping' }), // before close
    tx('expense', 200, { accountId: 'cc', date: '2026-06-20', category: 'Food' }),      // after close
    tx('transfer', 100, { fromAccountId: 'chk', toAccountId: 'cc', date: '2026-06-25' }), // card payment
  ]

  it('owed is live; a payment (transfer) reduces owed and is not spending', () => {
    // charges 300 + 200 = 500 owed, minus 100 payment = 400
    expect(balance(cc, txs)).toBe(400)
    const s = cardSummary(cc, txs, '2026-06-30')
    expect(s.owed).toBe(400)
  })

  it('statement balance = owed as of the statement close (excludes later charges/payments)', () => {
    const s = cardSummary(cc, txs, '2026-06-30')
    // close = 2026-06-10 → only the 300 charge had posted
    expect(s.statementCloseDate).toBe('2026-06-10')
    expect(s.statement).toBe(300)
  })

  it('utilization + available use the live owed and the limit', () => {
    const s = cardSummary(cc, txs, '2026-06-30')
    expect(s.utilization).toBe(40)      // 400 / 1000
    expect(s.available).toBe(600)       // 1000 - 400
    expect(s.dueDate).toBe('2026-07-28') // the 28th already passed on the 30th → next cycle
  })

  it('no limit / no statement day → nulls, owed still derived', () => {
    const bare = card({ id: 'b', openingDate: '2026-06-01' })
    const s = cardSummary(bare, [tx('expense', 50, { accountId: 'b', date: '2026-06-05' })], '2026-06-30')
    expect(s.owed).toBe(50)
    expect(s.limit).toBeNull()
    expect(s.utilization).toBeNull()
    expect(s.statement).toBeNull()
    expect(s.dueDate).toBeNull()
    expect(s.minimumDue).toBeNull()
  })

  it('minimumDue passes through from the account', () => {
    const withMin = card({ id: 'm', statementDay: 10, dueDay: 28, minimumDue: 35, openingDate: '2026-06-01' })
    expect(cardSummary(withMin, [], '2026-06-30').minimumDue).toBe(35)
  })
})

describe('cardStatementDue', () => {
  const cc = card({ id: 'cc', statementDay: 10, dueDay: 28, minimumDue: 35, openingDate: '2026-06-01' })
  const charges: Transaction[] = [
    tx('expense', 300, { accountId: 'cc', date: '2026-06-05' }), // in the statement (before close 06-10)
    tx('expense', 200, { accountId: 'cc', date: '2026-06-20' }), // after close — not in this statement
  ]

  it('statement = balance at close; due date is the first due-day AFTER the close', () => {
    const d = cardStatementDue(cc, charges, '2026-06-30')
    expect(d.statementCloseDate).toBe('2026-06-10')
    expect(d.statement).toBe(300)
    expect(d.minimumDue).toBe(35)
    expect(d.dueDate).toBe('2026-06-28') // first 28th after the 06-10 close
  })

  it('a partial payment after close leaves it overdue once the due date passes', () => {
    const txs = [...charges, tx('transfer', 100, { fromAccountId: 'chk', toAccountId: 'cc', date: '2026-06-25' })]
    const d = cardStatementDue(cc, txs, '2026-06-30') // past the 06-28 due date
    expect(d.paidToward).toBe(100)
    expect(d.status).toBe('overdue')
  })

  it('upcoming before the due date passes, with nothing paid yet', () => {
    const d = cardStatementDue(cc, charges, '2026-06-15')
    expect(d.paidToward).toBe(0)
    expect(d.status).toBe('upcoming')
  })

  it('payments since close that cover the statement → paid (and ignore a pre-close payment)', () => {
    const txs = [
      ...charges,
      tx('transfer', 50, { fromAccountId: 'chk', toAccountId: 'cc', date: '2026-06-08' }),  // before close — prior statement
      tx('transfer', 300, { fromAccountId: 'chk', toAccountId: 'cc', date: '2026-06-27' }), // covers the statement
    ]
    const d = cardStatementDue(cc, txs, '2026-06-30')
    expect(d.paidToward).toBe(300) // only the post-close payment counts
    expect(d.status).toBe('paid')
  })

  it('nothing owed at close → status none', () => {
    const d = cardStatementDue(cc, [], '2026-06-30')
    expect(d.statement).toBe(0)
    expect(d.status).toBe('none')
  })
})

describe('effectiveMinimum', () => {
  it('stored minimum wins and is marked exact (not estimated)', () => {
    const cc = card({ id: 'cc', statementDay: 10, minimumDue: 55, openingDate: '2026-06-01' })
    const m = effectiveMinimum(cc, [], 2000, '2026-06-10')
    expect(m).toEqual({ value: 55, estimated: false })
  })

  it('no statement (null / zero / no close) → null', () => {
    const cc = card({ id: 'cc', statementDay: 10, openingDate: '2026-06-01' })
    expect(effectiveMinimum(cc, [], null, '2026-06-10')).toBeNull()
    expect(effectiveMinimum(cc, [], 0, '2026-06-10')).toBeNull()
    expect(effectiveMinimum(cc, [], 500, null)).toBeNull()
  })

  it('estimates from the statement: interest+fees this cycle + ~1% of the balance', () => {
    const cc = card({ id: 'cc', statementDay: 10, openingDate: '2026-06-01' })
    const txs = [
      tx('expense', 1000, { accountId: 'cc', date: '2026-06-05', category: 'Shopping' }),       // purchase
      tx('expense', 50, { accountId: 'cc', date: '2026-06-08', category: 'Fees & charges' }),    // interest this cycle
    ]
    // statement close 2026-06-10 → balance 1050; fees/interest in cycle = 50
    const m = effectiveMinimum(cc, txs, 1050, '2026-06-10')
    expect(m).toEqual({ value: 60.5, estimated: true }) // round(1050*0.01 + 50)
  })

  it('floors at $40 when 1% + fees is tiny, and never exceeds the statement', () => {
    const cc = card({ id: 'cc', statementDay: 10, openingDate: '2026-06-01' })
    const small = [tx('expense', 200, { accountId: 'cc', date: '2026-06-05' })]
    expect(effectiveMinimum(cc, small, 200, '2026-06-10')).toEqual({ value: 40, estimated: true })
    // statement below the floor → capped at the statement
    const tiny = [tx('expense', 12, { accountId: 'cc', date: '2026-06-05' })]
    expect(effectiveMinimum(cc, tiny, 12, '2026-06-10')).toEqual({ value: 12, estimated: true })
  })

  it('ignores interest/fees from a different cycle', () => {
    const cc = card({ id: 'cc', statementDay: 10, openingDate: '2026-01-01' })
    const txs = [
      tx('expense', 1000, { accountId: 'cc', date: '2026-06-05', category: 'Shopping' }),
      tx('expense', 50, { accountId: 'cc', date: '2026-04-08', category: 'Fees & charges' }), // prior cycle
    ]
    // only the ~1% applies (no in-cycle fees) → floor
    expect(effectiveMinimum(cc, txs, 1050, '2026-06-10')).toEqual({ value: 40, estimated: true })
  })

  it('surfaces on cardSummary and cardStatementDue (estimate when unset, exact when stored)', () => {
    const txs = [
      tx('expense', 1000, { accountId: 'cc', date: '2026-06-05', category: 'Shopping' }),
      tx('expense', 50, { accountId: 'cc', date: '2026-06-08', category: 'Fees & charges' }),
    ]
    const noMin = card({ id: 'cc', statementDay: 10, dueDay: 28, openingDate: '2026-06-01' })
    const s = cardSummary(noMin, txs, '2026-06-30')
    expect(s.minimumDue).toBeNull()
    expect(s.minimum).toBe(60.5)
    expect(s.minimumEstimated).toBe(true)

    const withMin = card({ id: 'cc', statementDay: 10, dueDay: 28, minimumDue: 55, openingDate: '2026-06-01' })
    const d = cardStatementDue(withMin, txs, '2026-06-30')
    expect(d.minimum).toBe(55)
    expect(d.minimumEstimated).toBe(false)
  })
})

describe('utilizationBand', () => {
  it('bands by percent', () => {
    expect(utilizationBand(null)).toBe('none')
    expect(utilizationBand(10)).toBe('good')
    expect(utilizationBand(50)).toBe('warn')
    expect(utilizationBand(85)).toBe('high')
  })
})
