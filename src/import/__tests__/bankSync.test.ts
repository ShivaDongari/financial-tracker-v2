import { describe, it, expect } from 'vitest'
import { parseBankSyncHash, bankSyncToRows, BankSyncTx } from '../bankSync'
import { buildCandidates } from '../candidates'
import { Account } from '../../types'

const acct: Account = { id: 'zolve', name: 'Zolve', type: 'credit_card', openingBalance: 0, openingDate: '2024-01-01' }

// Synthetic fixtures (the repo is public) — shaped like the extension's payload.
const sample: BankSyncTx[] = [
  { date: '2026-12-16', description: 'Acme Store', amount: 53.46, type: 'expense', category: 'Other', bank: 'Zolve' },
  { date: '2026-12-14', description: 'Monthly Bill Payment', amount: 200, type: 'transfer', category: 'Transfer', bank: 'Zolve' },
  { date: '2026-11-20', description: 'Store Refund', amount: 15, type: 'income', category: 'Other', bank: 'Zolve' },
]

describe('parseBankSyncHash', () => {
  const hashFor = (txs: unknown) => `#/import?bank_sync=${encodeURIComponent(JSON.stringify(txs))}`

  it('decodes a valid extension payload from the hash', () => {
    const got = parseBankSyncHash(hashFor(sample))
    expect(got).toHaveLength(3)
    expect(got![0]).toMatchObject({ date: '2026-12-16', description: 'Acme Store', amount: 53.46 })
  })

  it('returns null when there is no bank_sync param', () => {
    expect(parseBankSyncHash('#/transactions')).toBeNull()
    expect(parseBankSyncHash('')).toBeNull()
  })

  it('returns null for malformed / non-array / empty payloads', () => {
    expect(parseBankSyncHash('#/import?bank_sync=not%20json')).toBeNull()
    expect(parseBankSyncHash(hashFor({ a: 1 }))).toBeNull()
    expect(parseBankSyncHash(hashFor([]))).toBeNull()
  })

  it('drops entries missing a valid date or amount', () => {
    const got = parseBankSyncHash(hashFor([
      { date: '2026-12-16', description: 'ok', amount: 10 },
      { date: 'bad', description: 'x', amount: 10 },
      { date: '2026-12-17', description: 'y', amount: 'NaN' },
    ]))
    expect(got).toHaveLength(1)
    expect(got![0].description).toBe('ok')
  })
})

describe('bankSyncToRows — sign from type', () => {
  it('expense is money out (−); income and a card payment (transfer) are money in (+)', () => {
    const rows = bankSyncToRows(sample)
    expect(rows.map(r => r.amount)).toEqual([-53.46, 200, 15])
  })

  it('a missing type defaults to money out', () => {
    expect(bankSyncToRows([{ date: '2026-12-01', description: 'x', amount: 9 }])[0].amount).toBe(-9)
  })
})

describe('bankSyncToRows → buildCandidates (end to end)', () => {
  it('becomes expense/income candidates through the shared pipeline', () => {
    const rows = bankSyncToRows(sample)
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b1', existing: new Set(), newId: () => `id${++n}` })
    expect(cands[0].tx).toMatchObject({ kind: 'expense', amount: 53.46 })
    expect(cands[1].tx).toMatchObject({ kind: 'income', amount: 200 }) // payment: money in, reduces card owed (route to a transfer)
    expect(cands[2].tx).toMatchObject({ kind: 'income', amount: 15 })
    expect(cands.every(c => c.tx.externalId?.startsWith('csv:zolve:'))).toBe(true)
  })

  it('a routing rule turns the bill payment into a transfer INTO the card from the funding account', () => {
    const rows = bankSyncToRows(sample)
    let n = 0
    const cands = buildCandidates(rows, {
      account: acct, batchId: 'b1', existing: new Set(), newId: () => `id${++n}`,
      routingRules: [{ id: 'r1', pattern: 'Bill Payment', targetAccountId: 'chase', counterparty: 'Chase' }],
    })
    // money IN to the card → from = funding account (Chase), to = card (Zolve)
    expect(cands[1].tx).toMatchObject({ kind: 'transfer', amount: 200, fromAccountId: 'chase', toAccountId: 'zolve' })
  })
})
