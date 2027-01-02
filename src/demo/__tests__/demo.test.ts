import { describe, expect, it } from 'vitest'
import { buildDemoData } from '../data'
import { MemoryCollection } from '../store'
import { accountsMissingTx, balance } from '../../calc/balances'
import { cardSummary } from '../../calc/cards'
import { findAttention } from '../../calc/attention'
import { billStatus } from '../../calc/dues'
import { detectRecurring } from '../../calc/recurring'

const DAYS = ['2026-12-20', '2027-01-01', '2027-02-28', '2028-02-29', '2027-07-14']

describe('demo data', () => {
  it.each(DAYS)('is believable on %s', today => {
    const { accounts, transactions } = buildDemoData(today)
    expect(transactions.every(t => t.date <= today && t.amount > 0)).toBe(true)
    expect(transactions.some(t => accountsMissingTx(t, accounts).length > 0)).toBe(false)
    expect(new Set(transactions.map(t => t.id)).size).toBe(transactions.length)
    for (const a of accounts.filter(a => a.type !== 'credit_card')) {
      expect(balance(a, transactions)).toBeGreaterThanOrEqual(0)
    }
    for (const a of accounts.filter(a => a.type === 'credit_card')) {
      const s = cardSummary(a, transactions, today)
      expect(s.owed).toBeGreaterThan(0)
      expect(s.utilization!).toBeLessThan(75)
    }
    expect(findAttention(accounts, transactions).map(f => f.kind)).toEqual(['uncategorized-expense'])
  })

  it.each(DAYS)('suggests only a few recurring charges on %s', today => {
    const { transactions, recurring } = buildDemoData(today)
    expect(detectRecurring(transactions, recurring).map(c => c.name).sort()).toEqual(['Bluebird', 'Cloudbox', 'Greenleaf'])
  })

  it('is the same every time for the same day', () => {
    expect(buildDemoData('2026-12-20')).toEqual(buildDemoData('2026-12-20'))
  })

  it('has bills that match their transactions', () => {
    const { recurring, transactions } = buildDemoData('2026-12-20')
    const paid = recurring.filter(b => billStatus(b, transactions, '2026-12-20').status === 'paid').map(b => b.name)
    expect(paid).toEqual(['Rent', 'Gym', 'Streaming', 'Electricity', 'Internet'])
  })
})

describe('MemoryCollection', () => {
  it('sends the current rows to subscribers after every change', () => {
    const c = new MemoryCollection<{ id: string; n: number }>(r => r.id, [{ id: 'a', n: 1 }])
    const seen: number[][] = []
    const stop = c.subscribe(rows => seen.push(rows.map(r => r.n)))
    c.put([{ id: 'a', n: 2 }, { id: 'b', n: 3 }])
    c.remove(['a'])
    stop()
    c.remove(['b'])
    expect(seen).toEqual([[1], [2, 3], [3]])
  })
})
