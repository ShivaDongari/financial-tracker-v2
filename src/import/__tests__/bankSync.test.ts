import { describe, it, expect } from 'vitest'
import { parseBankSyncHash, bankSyncToRows, BankSyncTx } from '../bankSync'
import { buildCandidates } from '../candidates'
import { mapBankCategory } from '../categoryGuess'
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

describe('mapBankCategory — bank taxonomy → FinTracker category', () => {
  it('maps the common labels, case/spacing/"and"-insensitive', () => {
    expect(mapBankCategory('Gas')).toBe('Vehicle')
    expect(mapBankCategory('Automotive')).toBe('Vehicle')
    expect(mapBankCategory('Food & drink')).toBe('Food & dining')
    expect(mapBankCategory('food and drink')).toBe('Food & dining')
    expect(mapBankCategory('Fees & adjustments')).toBe('Fees & charges')
    expect(mapBankCategory('  GROCERIES ')).toBe('Groceries')
    expect(mapBankCategory('Bills & utilities')).toBe('Utilities')
  })

  it('maps the slash-form labels Capital One uses', () => {
    expect(mapBankCategory('Gas/Automotive')).toBe('Vehicle')
    expect(mapBankCategory('internet')).toBe('Utilities')
  })

  it("maps Discover's own category labels", () => {
    expect(mapBankCategory('Gasoline')).toBe('Vehicle')
    expect(mapBankCategory('Warehouse Clubs')).toBe('Groceries')
    expect(mapBankCategory('Department Stores')).toBe('Shopping')
    expect(mapBankCategory('Medical Services')).toBe('Health')
  })

  it("maps Capital One's own labels (confirmed from the activity page)", () => {
    expect(mapBankCategory('Gas/Automotive')).toBe('Vehicle')
    expect(mapBankCategory('Dining')).toBe('Food & dining')
    expect(mapBankCategory('Grocery')).toBe('Groceries')
    expect(mapBankCategory('Merchandise')).toBe('Shopping')
    expect(mapBankCategory('Fee')).toBe('Fees & charges')
    expect(mapBankCategory('Car Rental')).toBe('Travel')
    // "Other Travel" lumps transit with travel — left unmapped so the keyword decides.
    expect(mapBankCategory('Other Travel')).toBeUndefined()
    expect(mapBankCategory('Other')).toBeUndefined()
    expect(mapBankCategory('Payment')).toBeUndefined()
  })

  it('leaves vague, payment and transfer labels unmapped (so keyword guessing can win)', () => {
    // catch-all / ambiguous → fall through to the merchant keyword, which is usually more precise
    expect(mapBankCategory('Services')).toBeUndefined()
    expect(mapBankCategory('Other Services')).toBeUndefined()
    expect(mapBankCategory('Travel/ Entertainment')).toBeUndefined()
    // not spending categories at all
    expect(mapBankCategory('Payments and Credits')).toBeUndefined()
    expect(mapBankCategory('Payment/Credit')).toBeUndefined()
    expect(mapBankCategory('TRANSFER')).toBeUndefined()
  })

  it('returns undefined for an unknown label or nothing', () => {
    expect(mapBankCategory('Crypto')).toBeUndefined()
    expect(mapBankCategory('')).toBeUndefined()
    expect(mapBankCategory(undefined)).toBeUndefined()
  })

  it('maps Zolve MCC-style labels via the keyword fallback (incl. truncated ones)', () => {
    expect(mapBankCategory('GROCERY STORES')).toBe('Groceries')
    expect(mapBankCategory('FAST FOOD RESTAURANTS')).toBe('Food & dining')
    expect(mapBankCategory('RESTAURANT')).toBe('Food & dining')
    expect(mapBankCategory('PET SHOPS, PET FOODS')).toBe('Pets') // Pets wins over the "food" in the label
    expect(mapBankCategory('AUTOMATED FUEL DISPENSERS')).toBe('Vehicle')
    expect(mapBankCategory('COMPUTER SOFTWARE')).toBe('Subscriptions')
    expect(mapBankCategory('PET SHOPS, PET FO')).toBe('Pets')   // truncated label still resolves
  })
})

describe('bank category flows through import (the two-Walmart case)', () => {
  // Same merchant token "Walmart", different bank categories — the guesser alone would
  // call both Shopping; the bank's column keeps them apart.
  const walmarts: BankSyncTx[] = [
    { date: '2026-12-13', description: 'Walmart', amount: 83.20, type: 'expense', bankCategory: 'Groceries' },
    { date: '2026-12-13', description: 'Walmart Fuel', amount: 49.79, type: 'expense', bankCategory: 'Gas' },
  ]

  it('bankSyncToRows maps the bank category onto the row', () => {
    const rows = bankSyncToRows(walmarts)
    expect(rows[0].category).toBe('Groceries')
    expect(rows[1].category).toBe('Vehicle')
  })

  it('buildCandidates honors the bank category over the merchant guess', () => {
    const rows = bankSyncToRows(walmarts)
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b1', existing: new Set(), newId: () => `id${++n}` })
    expect(cands[0].tx.category).toBe('Groceries')
    expect(cands[1].tx.category).toBe('Vehicle') // NOT Shopping — the bank said Gas (→ Vehicle)
  })

  it('falls back to keyword guessing when no bank category is present', () => {
    const rows = bankSyncToRows([{ date: '2026-12-13', description: 'Walmart', amount: 10, type: 'expense' }])
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b1', existing: new Set(), newId: () => `id${++n}` })
    expect(cands[0].tx.category).toBe('Shopping') // the old behavior, unchanged
  })

  it('splits Capital One "Other Travel" by merchant (transit vs. real travel)', () => {
    // The bank lumps both under one label; leaving it unmapped lets buildCandidates' keyword decide.
    const rows = bankSyncToRows([
      { date: '2026-01-10', description: 'VENTRA MOBILE', amount: 2.25, type: 'expense', bankCategory: 'Other Travel' },
      { date: '2026-01-11', description: 'Airbnb', amount: 120, type: 'expense', bankCategory: 'Other Travel' },
    ])
    let n = 0
    const cands = buildCandidates(rows, { account: acct, batchId: 'b1', existing: new Set(), newId: () => `id${++n}` })
    expect(cands[0].tx.category).toBe('Transport')
    expect(cands[1].tx.category).toBe('Travel')
  })
})
