import { describe, it, expect } from 'vitest'
import { merchantKey, buildMerchantIndex, learnedCategory } from '../learned'
import { bankSyncToRows } from '../bankSync'
import { buildCandidates } from '../candidates'
import { Account, Transaction } from '../../types'

const acct: Account = { id: 'acc1', name: 'Card', type: 'credit_card', openingBalance: 0, openingDate: '2024-01-01' }

let seq = 0
function tx(description: string, category?: string, subcategory?: string): Transaction {
  return {
    id: `t${++seq}`, date: '2026-01-01', kind: 'expense', description,
    amount: 10, accountId: 'acc1', category, subcategory, createdAt: '2026-01-01',
  }
}
function inc(description: string, category?: string, subcategory?: string): Transaction {
  return {
    id: `t${++seq}`, date: '2026-01-01', kind: 'income', description,
    amount: 10, accountId: 'acc1', category, subcategory, createdAt: '2026-01-01',
  }
}

describe('merchantKey', () => {
  it('strips store numbers, ids, and processor prefixes but keeps alpha words', () => {
    expect(merchantKey('ANTHROPIC')).toBe('anthropic')
    expect(merchantKey('PETSMART # 1234 SCHAUMBURG IL')).toBe('petsmart schaumburg il')
    expect(merchantKey('NETFLIX.COM')).toBe('netflix com')
    expect(merchantKey('SQ *COFFEE SHOP')).toBe('coffee shop')
    expect(merchantKey('TST* DINER 998')).toBe('diner')
  })

  it('keeps distinct keys for the same brand at different departments', () => {
    // The fuel pump and the grocery aisle must NOT collapse to one key.
    expect(merchantKey('MARIANO S FUEL 9506')).toBe('mariano s fuel')
    expect(merchantKey('MARIANO S 102')).toBe('mariano s')
    expect(merchantKey('MARIANO S FUEL 9506')).not.toBe(merchantKey('MARIANO S 102'))
  })
})

describe('buildMerchantIndex — learn from the user’s own history', () => {
  it('indexes a merchant whose history is unanimous and seen ≥ 2×', () => {
    const idx = buildMerchantIndex([tx('ANTHROPIC', 'Subscriptions'), tx('Anthropic', 'Subscriptions')])
    expect(learnedCategory('ANTHROPIC', idx)).toEqual({ category: 'Subscriptions' })
  })

  it('ignores a merchant seen only once (too thin to override the bank)', () => {
    const idx = buildMerchantIndex([tx('ANTHROPIC', 'Subscriptions')])
    expect(learnedCategory('ANTHROPIC', idx)).toBeUndefined()
  })

  it('ignores a multi-purpose merchant (mixed history → defer to the bank)', () => {
    const idx = buildMerchantIndex([
      tx('WALMART', 'Groceries'), tx('WALMART', 'Groceries'), tx('WALMART', 'Vehicle'),
    ])
    expect(learnedCategory('WALMART', idx)).toBeUndefined()
  })

  it('carries a subcategory only when every occurrence shared the same one', () => {
    const same = buildMerchantIndex([tx('SHELL OIL', 'Vehicle', 'Fuel'), tx('SHELL OIL', 'Vehicle', 'Fuel')])
    expect(learnedCategory('SHELL OIL', same)).toEqual({ category: 'Vehicle', subcategory: 'Fuel' })
    const mixedSub = buildMerchantIndex([tx('SHELL OIL', 'Vehicle', 'Fuel'), tx('SHELL OIL', 'Vehicle')])
    expect(learnedCategory('SHELL OIL', mixedSub)).toEqual({ category: 'Vehicle' })
  })

  it('skips transfers and uncategorized rows', () => {
    const transfer: Transaction = {
      id: 'tr', date: '2026-01-01', kind: 'transfer', description: 'GYM', amount: 10,
      fromAccountId: 'acc1', toAccountId: 'acc2', createdAt: '2026-01-01',
    }
    const idx = buildMerchantIndex([tx('GYM', undefined), tx('GYM', ''), transfer])
    expect(learnedCategory('GYM', idx)).toBeUndefined()
  })

  it('learns income too, looked up with kind "income"', () => {
    const idx = buildMerchantIndex([inc('ACME PAYROLL', 'Salary'), inc('Acme Payroll', 'Salary')])
    expect(learnedCategory('ACME PAYROLL', idx, 'income')).toEqual({ category: 'Salary' })
    // The default (expense) lookup must NOT see an income-only merchant.
    expect(learnedCategory('ACME PAYROLL', idx)).toBeUndefined()
  })

  it('keeps a merchant’s expense and income histories independent (no cross-contamination)', () => {
    // AMAZON is Shopping as a purchase and a Refund as income; neither tips the other into "mixed".
    const idx = buildMerchantIndex([
      tx('AMAZON', 'Shopping'), tx('AMAZON', 'Shopping'),
      inc('AMAZON', 'Refund'), inc('AMAZON', 'Refund'),
    ])
    expect(learnedCategory('AMAZON', idx, 'expense')).toEqual({ category: 'Shopping' })
    expect(learnedCategory('AMAZON', idx, 'income')).toEqual({ category: 'Refund' })
  })
})

describe('learned category flows through import (tier 1 above the bank label)', () => {
  it('a unanimous merchant overrides the bank’s coarser label', () => {
    // Capital One files Anthropic under "Merchandise" (→ Shopping); the user’s history says Subscriptions.
    const index = buildMerchantIndex([tx('ANTHROPIC', 'Subscriptions'), tx('ANTHROPIC', 'Subscriptions')])
    const rows = bankSyncToRows([
      { date: '2026-02-01', description: 'ANTHROPIC', amount: 17, type: 'expense', bankCategory: 'Merchandise' },
    ])
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b', existing: new Set(), newId: () => `id${++n}`, learned: index })
    expect(cands[0].tx.category).toBe('Subscriptions') // not Shopping
  })

  it('a mixed merchant still honors the bank’s per-charge label', () => {
    const index = buildMerchantIndex([tx('WALMART', 'Groceries'), tx('WALMART', 'Vehicle')])
    const rows = bankSyncToRows([
      { date: '2026-02-01', description: 'WALMART', amount: 60, type: 'expense', bankCategory: 'Gas/Automotive' },
    ])
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b', existing: new Set(), newId: () => `id${++n}`, learned: index })
    expect(cands[0].tx.category).toBe('Vehicle') // the bank knew it was the fuel pump
  })

  it('carries the learned subcategory onto the imported row', () => {
    const index = buildMerchantIndex([tx('SHELL OIL', 'Vehicle', 'Fuel'), tx('SHELL OIL', 'Vehicle', 'Fuel')])
    const rows = bankSyncToRows([
      { date: '2026-02-01', description: 'SHELL OIL', amount: 40, type: 'expense', bankCategory: 'Gas/Automotive' },
    ])
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b', existing: new Set(), newId: () => `id${++n}`, learned: index })
    expect(cands[0].tx.category).toBe('Vehicle')
    expect(cands[0].tx.subcategory).toBe('Fuel')
  })

  it('with no learned index, behavior is unchanged (bank label wins)', () => {
    const rows = bankSyncToRows([
      { date: '2026-02-01', description: 'ANTHROPIC', amount: 17, type: 'expense', bankCategory: 'Merchandise' },
    ])
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b', existing: new Set(), newId: () => `id${++n}` })
    expect(cands[0].tx.category).toBe('Shopping')
  })

  it('a learned income merchant gets its category on import', () => {
    const index = buildMerchantIndex([inc('ACME PAYROLL', 'Salary'), inc('ACME PAYROLL', 'Salary')])
    const rows = bankSyncToRows([
      { date: '2026-02-01', description: 'ACME PAYROLL', amount: 2500, type: 'income' },
    ])
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b', existing: new Set(), newId: () => `id${++n}`, learned: index })
    expect(cands[0].tx.kind).toBe('income')
    expect(cands[0].tx.category).toBe('Salary')
  })

  it('un-learned income stays uncategorized (no guessing from the description)', () => {
    const rows = bankSyncToRows([
      { date: '2026-02-01', description: 'SOME DEPOSIT', amount: 500, type: 'income' },
    ])
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b', existing: new Set(), newId: () => `id${++n}` })
    expect(cands[0].tx.kind).toBe('income')
    expect(cands[0].tx.category).toBeUndefined()
  })
})
