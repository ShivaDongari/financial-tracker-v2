import { describe, it, expect } from 'vitest'
import { Account, AccountType, Transaction } from '../../types'
import { netWorthBreakdown, accountLedger } from '../detail'
import { balance, netWorth } from '../balances'

const acc = (id: string, type: AccountType, over: Partial<Account> = {}): Account =>
  ({ id, name: over.name ?? id, type, openingBalance: over.openingBalance ?? 0, openingDate: over.openingDate ?? '2026-01-01', ...over })

let n = 0
const tx = (over: Partial<Transaction>): Transaction =>
  ({ id: over.id ?? `t${++n}`, date: '2026-06-01', kind: 'expense', description: '', amount: 10, createdAt: over.createdAt ?? '2026-06-01', ...over } as Transaction)

describe('netWorthBreakdown', () => {
  it('splits contributions into assets/debts and reconciles to netWorth()', () => {
    const accts = [
      acc('chk', 'checking', { name: 'Everyday', openingBalance: 1000 }),
      acc('card', 'credit_card', { name: 'Card', openingBalance: 400 }),
      acc('iou', 'receivable', { name: 'Lent', openingBalance: 150 }),
    ]
    const bd = netWorthBreakdown(accts, [])
    expect(bd.assetTotal).toBe(1150)   // 1000 + 150 receivable
    expect(bd.debtTotal).toBe(400)
    expect(bd.net).toBe(750)
    expect(bd.net).toBe(netWorth(accts, []))      // mirrors netWorth exactly
    // assets first, largest balance first; debts last
    expect(bd.contributions.map(c => c.account.id)).toEqual(['chk', 'iou', 'card'])
    expect(bd.contributions.find(c => c.account.id === 'card')).toMatchObject({ side: 'debt', signed: -400 })
  })

  it('excludes archived accounts', () => {
    const accts = [acc('chk', 'checking', { openingBalance: 500 }), acc('old', 'savings', { openingBalance: 999, archived: true })]
    const bd = netWorthBreakdown(accts, [])
    expect(bd.contributions).toHaveLength(1)
    expect(bd.net).toBe(500)
  })
})

describe('accountLedger', () => {
  it('lists opening + legs in date order with a running balance that ends at balance()', () => {
    const a = acc('chk', 'checking', { openingBalance: 100, openingDate: '2026-01-01' })
    const txs = [
      tx({ id: 'b', accountId: 'chk', kind: 'income', amount: 50, date: '2026-03-01' }),
      tx({ id: 'a', accountId: 'chk', kind: 'expense', amount: 30, date: '2026-02-01' }),
    ]
    const L = accountLedger(a, txs)
    expect(L.openingBalance).toBe(100)
    expect(L.rows.map(r => [r.txId, r.effect, r.running])).toEqual([
      ['a', -30, 70],   // Feb first
      ['b', 50, 120],   // then Mar
    ])
    expect(L.balance).toBe(120)
    expect(L.balance).toBe(balance(a, txs))   // the ledger reconciles to the derived balance
    expect(L.dropped).toHaveLength(0)
  })

  it('separates legs dated before the anchor into dropped (silently excluded)', () => {
    const a = acc('chk', 'checking', { openingBalance: 100, openingDate: '2026-02-01' })
    const txs = [
      tx({ id: 'early', accountId: 'chk', kind: 'expense', amount: 40, date: '2026-01-15' }), // before anchor
      tx({ id: 'ok', accountId: 'chk', kind: 'income', amount: 20, date: '2026-03-01' }),
    ]
    const L = accountLedger(a, txs)
    expect(L.rows.map(r => r.txId)).toEqual(['ok'])
    expect(L.balance).toBe(120)                      // only the in-range leg counts
    expect(L.dropped.map(r => [r.txId, r.effect])).toEqual([['early', -40]])
  })

  it('handles a debt account (a charge raises the balance owed)', () => {
    const card = acc('cc', 'credit_card', { openingBalance: 0 })
    const txs = [tx({ id: 'buy', accountId: 'cc', kind: 'expense', amount: 75, date: '2026-05-01' })]
    const L = accountLedger(card, txs)
    expect(L.rows[0]).toMatchObject({ txId: 'buy', effect: 75, running: 75 })  // owed goes up
    expect(L.balance).toBe(75)
  })

  it('an untouched account is just its opening balance', () => {
    const a = acc('sav', 'savings', { openingBalance: 500 })
    const L = accountLedger(a, [])
    expect(L.rows).toHaveLength(0)
    expect(L.balance).toBe(500)
  })
})
