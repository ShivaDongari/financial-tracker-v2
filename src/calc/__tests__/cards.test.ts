import { describe, it, expect } from 'vitest'
import { Account, Transaction, TxKind } from '../../types'
import { balance } from '../balances'
import { cardSummary, mostRecentDayOnOrBefore, nextDayOnOrAfter, utilizationBand } from '../cards'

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
