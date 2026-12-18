import { describe, it, expect } from 'vitest'
import { RecurringBill, Transaction } from '../../types'
import { merchantSig, detectRecurring } from '../recurring'

const ex = (desc: string, amount: number, date: string, accountId = 'chk', category?: string): Transaction =>
  ({ id: desc + date, kind: 'expense', description: desc, amount, date, accountId, category, createdAt: date } as Transaction)

describe('merchantSig', () => {
  it('skips generic prefixes and picks the merchant token', () => {
    expect(merchantSig('WEB NETFLIX.COM 8663')).toBe('netflix')
    expect(merchantSig('SQ *COFFEE SHOP')).toBe('coffee')
    expect(merchantSig('POS DEBIT SPOTIFY')).toBe('spotify')
    expect(merchantSig('12345 6789')).toBe('')
  })
})

describe('detectRecurring', () => {
  it('flags a monthly subscription across months', () => {
    const txs = [ex('NETFLIX.COM', 15.99, '2026-10-05'), ex('NETFLIX.COM', 15.99, '2026-11-05'), ex('NETFLIX.COM', 15.99, '2026-12-05')]
    const c = detectRecurring(txs, [])
    expect(c).toHaveLength(1)
    expect(c[0]).toMatchObject({ matchText: 'netflix', amount: 15.99, dayOfMonth: 5, accountId: 'chk', count: 3, months: 3, name: 'Netflix' })
  })

  it('ignores a one-off and same-month repeats', () => {
    expect(detectRecurring([ex('NETFLIX', 15.99, '2026-12-05')], [])).toEqual([])
    expect(detectRecurring([ex('NETFLIX', 15.99, '2026-12-05'), ex('NETFLIX', 15.99, '2026-12-20')], [])).toEqual([])
  })

  it('excludes a merchant already covered by a bill', () => {
    const txs = [ex('NETFLIX', 15.99, '2026-11-05'), ex('NETFLIX', 15.99, '2026-12-05')]
    const bill = { id: 'b', name: 'Netflix', matchText: 'netflix', accountId: 'chk', amount: 15.99, dayOfMonth: 5, createdAt: 'x' } as RecurringBill
    expect(detectRecurring(txs, [bill])).toEqual([])
  })

  it('skips wildly variable amounts unless it recurs 3+ months', () => {
    expect(detectRecurring([ex('STORE', 10, '2026-11-01'), ex('STORE', 90, '2026-12-01')], [])).toEqual([])
    const three = detectRecurring([ex('STORE', 10, '2026-10-01'), ex('STORE', 50, '2026-11-01'), ex('STORE', 90, '2026-12-01')], [])
    expect(three).toHaveLength(1)
  })

  it('uses median amount and most-common account', () => {
    const txs = [
      ex('COMCAST', 70, '2026-10-10', 'chk'),
      ex('COMCAST', 80, '2026-11-10', 'chk'),
      ex('COMCAST', 75, '2026-12-10', 'cc'),
    ]
    const c = detectRecurring(txs, [])
    expect(c[0].amount).toBe(75)
    expect(c[0].accountId).toBe('chk')
  })
})
