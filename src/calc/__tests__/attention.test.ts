import { describe, it, expect } from 'vitest'
import { Account, AccountType, Transaction } from '../../types'
import { findAttention, descriptionNamesAccount } from '../attention'

const acc = (id: string, type: AccountType, over: Partial<Account> = {}): Account =>
  ({ id, name: over.name ?? id, type, openingBalance: 0, openingDate: '2026-01-01', ...over })

let n = 0
const tx = (over: Partial<Transaction>): Transaction =>
  ({ id: over.id ?? `t${++n}`, date: '2026-06-01', kind: 'expense', description: '', amount: 10, createdAt: 'x', ...over } as Transaction)

const kinds = (fs: ReturnType<typeof findAttention>) => fs.map(f => f.kind)

describe('descriptionNamesAccount', () => {
  it('matches only when all name tokens appear, with a distinctive token', () => {
    expect(descriptionNamesAccount('AUTOPAY TO ACME CARD', 'Acme Card')).toBe(true)
    expect(descriptionNamesAccount('acme refund', 'Acme Card')).toBe(false) // missing "card"
    expect(descriptionNamesAccount('coffee shop', 'Acme Card')).toBe(false)
  })
  it('ignores a name with no distinctive (≥4-char) token', () => {
    expect(descriptionNamesAccount('x y z', 'X Y')).toBe(false)
  })
})

describe('findAttention', () => {
  it('flags a leg dated before the account anchor as high severity', () => {
    const a = acc('chk', 'checking', { name: 'Everyday', openingDate: '2026-02-01' })
    const fs = findAttention([a], [tx({ id: 'e', accountId: 'chk', category: 'Food & dining', date: '2026-01-15' })])
    expect(fs).toHaveLength(1)
    expect(fs[0]).toMatchObject({ kind: 'backdated-leg', severity: 'high', txId: 'e', accountId: 'chk' })
  })

  it('flags an uncategorized expense, not a categorized one', () => {
    const a = acc('chk', 'checking')
    const fs = findAttention([a], [
      tx({ id: 'u', accountId: 'chk', amount: 20 }),                       // no category
      tx({ id: 'c', accountId: 'chk', amount: 20, category: 'Groceries' }),
    ])
    expect(kinds(fs)).toEqual(['uncategorized-expense'])
    expect(fs[0].txId).toBe('u')
  })

  it('flags the vague "Other" category as low severity', () => {
    const a = acc('chk', 'checking')
    const fs = findAttention([a], [tx({ id: 'o', accountId: 'chk', category: 'Other' })])
    expect(fs[0]).toMatchObject({ kind: 'vague-category', severity: 'low', txId: 'o' })
  })

  it('flags an expense whose description names another account', () => {
    const chk = acc('chk', 'checking', { name: 'Everyday' })
    const card = acc('cc', 'credit_card', { name: 'Acme Card' })
    const fs = findAttention([chk, card], [
      tx({ id: 'p', accountId: 'chk', category: 'Fees & charges', description: 'AUTOPAY ACME CARD' }),
    ])
    expect(fs.map(f => f.kind)).toContain('looks-like-transfer')
    expect(fs.find(f => f.kind === 'looks-like-transfer')).toMatchObject({ txId: 'p', accountId: 'cc' })
  })

  it('does not flag an expense booked on the very account it names (own account)', () => {
    const card = acc('cc', 'credit_card', { name: 'Acme Card' })
    const fs = findAttention([card], [tx({ id: 'x', accountId: 'cc', category: 'Shopping', description: 'ACME CARD annual fee' })])
    expect(kinds(fs)).not.toContain('looks-like-transfer')
  })

  it('flags a settle-up/IOU transfer with no person, but not an institutional loan', () => {
    const chk = acc('chk', 'checking')
    const pool = acc('pool', 'settlement', { name: 'Settle-up' })
    const loan = acc('loan', 'loan', { name: 'Tuition' })
    const fs = findAttention([chk, pool, loan], [
      tx({ id: 's', kind: 'transfer', amount: 50, fromAccountId: 'chk', toAccountId: 'pool' }),           // no person → flag
      tx({ id: 'sp', kind: 'transfer', amount: 50, fromAccountId: 'chk', toAccountId: 'pool', counterparty: 'Jordan' }), // tagged → no flag
      tx({ id: 'l', kind: 'transfer', amount: 175, fromAccountId: 'chk', toAccountId: 'loan' }),          // loan → excluded
    ])
    const people = fs.filter(f => f.kind === 'unattributed-person-leg')
    expect(people).toHaveLength(1)
    expect(people[0]).toMatchObject({ txId: 's', accountId: 'pool' })
  })

  it('ignores archived accounts and sorts high → med → low', () => {
    const arch = acc('old', 'checking', { archived: true, openingDate: '2026-02-01' })
    const chk = acc('chk', 'checking')
    const fs = findAttention([arch, chk], [
      tx({ id: 'drop', accountId: 'old', date: '2026-01-01' }),     // archived → ignored entirely
      tx({ id: 'low', accountId: 'chk', category: 'Other' }),       // low
      tx({ id: 'med', accountId: 'chk' }),                          // med (uncategorized)
    ])
    expect(kinds(fs)).toEqual(['uncategorized-expense', 'vague-category'])
    expect(fs.map(f => f.severity)).toEqual(['med', 'low'])
  })
})
