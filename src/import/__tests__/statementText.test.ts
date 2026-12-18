import { describe, it, expect } from 'vitest'
import { parseStatementText, statementLinesToRows } from '../statementText'
import { buildCandidates } from '../candidates'
import { Account } from '../../types'

const acct: Account = { id: 'zolve', name: 'Zolve', type: 'credit_card', openingBalance: 0, openingDate: '2024-01-01' }

describe('parseStatementText — date + amount recognition', () => {
  it('parses a typical credit-card line: date, merchant, amount', () => {
    const { rows } = parseStatementText('12/15/2026  AMAZON.COM*AB12  $45.23')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ date: '2026-12-15', description: 'AMAZON.COM*AB12', amount: 45.23 })
  })

  it('handles two dates per line (transaction + posting) — uses the first', () => {
    const { rows } = parseStatementText('12/15/2026 12/16/2026 WHOLEFOODS MARKET 82.10')
    expect(rows[0].date).toBe('2026-12-15')
    expect(rows[0].description).toBe('WHOLEFOODS MARKET')
    expect(rows[0].amount).toBe(82.1)
  })

  it('parses month-name dates with and without a year (falls back to statement year)', () => {
    const txt = 'Statement period Nov 18 2026 - Dec 17 2026\nDec 03 STARBUCKS 6.75\nDec 11, 2026 UBER TRIP 19.40'
    const { rows } = parseStatementText(txt)
    expect(rows.map(r => r.date)).toEqual(['2026-12-03', '2026-12-11'])
  })

  it('treats CR, trailing/leading minus, and parentheses as credits (negative)', () => {
    const { rows } = parseStatementText([
      '12/14/2026 PAYMENT THANK YOU 200.00 CR',
      '12/10/2026 REFUND MERCHANT -15.00',
      '12/09/2026 ADJUSTMENT (9.99)',
      '12/08/2026 PURCHASE DR 30.00',
    ].join('\n'))
    expect(rows.map(r => r.amount)).toEqual([-200, -15, -9.99, 30])
  })

  it('picks the LAST money token (ignores a price embedded in the description)', () => {
    const { rows } = parseStatementText('12/01/2026 2.00 LITER SODA PACK 12.49')
    expect(rows[0].amount).toBe(12.49)
    expect(rows[0].description).toContain('LITER SODA PACK')
  })

  it('ignores summary lines and counts an amount it cannot place', () => {
    const txt = [
      'ZOLVE VISA STATEMENT',    // chrome, no amount
      '12/15/2026 TARGET 54.00', // real single-line transaction
      'Sub Total 54.00',         // summary amount → ignored, not a transaction
      '19.99',                   // an amount with no date to anchor it → skipped
    ].join('\n')
    const res = parseStatementText(txt)
    expect(res.rows).toHaveLength(1)
    expect(res.rows[0]).toMatchObject({ date: '2026-12-15', amount: 54 })
    expect(res.skipped).toBe(1)
  })

  it('does not mistake a merchant word+number for a date', () => {
    const { rows } = parseStatementText('12/15/2026 STORE 1500 PURCHASE 20.00')
    expect(rows[0].date).toBe('2026-12-15')
    expect(rows[0].amount).toBe(20)
  })

  it('returns no rows for free text with no transactions', () => {
    expect(parseStatementText('Thank you for banking with us.').rows).toHaveLength(0)
  })
})

describe('parseStatementText — grouped "date header" portal format (Zolve web portal)', () => {
  // Shape of text copied from a web portal (e.g. account.zolve.com ▸ Transactions):
  // a date header, then each row as merchant / "time • category" / amount on separate
  // lines, with page chrome mixed in at the top. Merchants/amounts below are SYNTHETIC
  // (never a real statement — the repo is public).
  const portal = [
    'Transactions', 'Home / Transactions', 'Back',
    'Settled', 'All', 'Card Spends', 'Bill Payments',
    '16 Dec 2026',
    'Blue Diner',
    '23:00 • MISCELLANEOUS',
    '$12.34',
    '14 Dec 2026',
    'Acme Pet Store #0435',
    '12:01 • PET SHOPS, PET FOODS AND SUPPLIES STORES',
    '$26.45',
    '[Pmt] Card Payment',
    '11:18 • MISCELLANEOUS',
    '$200.00',
    '07 Dec 2026',
    'Fresh Market Co',
    '13:15 • GROCERY STORES OR SUPERMARKETS',
    '$39.49',
    'Globex Rentals Inc',
    '18:26 • REAL ESTATE AGENTS AND MANAGERS-RENTALS',
    '$1,234.56',
  ].join('\n')

  it('carries the date header down and uses the merchant line as the description', () => {
    const { rows } = parseStatementText(portal)
    expect(rows).toEqual([
      { date: '2026-12-16', description: 'Blue Diner', amount: 12.34 },
      { date: '2026-12-14', description: 'Acme Pet Store #0435', amount: 26.45 },
      { date: '2026-12-14', description: '[Pmt] Card Payment', amount: 200 },
      { date: '2026-12-07', description: 'Fresh Market Co', amount: 39.49 },
      { date: '2026-12-07', description: 'Globex Rentals Inc', amount: 1234.56 },
    ])
  })

  it('never turns page chrome or a "time • category" line into a transaction', () => {
    const { rows } = parseStatementText(portal)
    expect(rows.some(r => /MISCELLANEOUS|GROCERY|Transactions|Card Spends/.test(r.description))).toBe(false)
  })

  it('out-positive makes portal charges money out (expenses)', () => {
    const rows = statementLinesToRows(parseStatementText(portal).rows, 'out-positive')
    expect(rows.every(r => r.amount < 0)).toBe(true) // all shown positive on the portal → all charges
  })

  it('handles the amount on the same line as the merchant (no separate amount line)', () => {
    const txt = '16 Dec 2026\nBlue Diner $12.34\nAcme Pet Store #0435 $26.45'
    const { rows } = parseStatementText(txt)
    expect(rows).toEqual([
      { date: '2026-12-16', description: 'Blue Diner', amount: 12.34 },
      { date: '2026-12-16', description: 'Acme Pet Store #0435', amount: 26.45 },
    ])
  })
})

describe('statementLinesToRows — sign convention', () => {
  it('out-positive (credit card): charge → money out (negative cash), CR → money in', () => {
    const lines = parseStatementText('12/15/2026 TARGET 54.00\n12/14/2026 PAYMENT 200.00 CR').rows
    const rows = statementLinesToRows(lines, 'out-positive')
    expect(rows[0].amount).toBe(-54) // charge leaves the account
    expect(rows[1].amount).toBe(200) // payment comes in
  })

  it('out-negative (bank): a negative statement amount stays money out', () => {
    const lines = parseStatementText('12/15/2026 ATM WITHDRAWAL -40.00\n12/01/2026 PAYROLL 1200.00').rows
    const rows = statementLinesToRows(lines, 'out-negative')
    expect(rows[0].amount).toBe(-40)
    expect(rows[1].amount).toBe(1200)
  })
})

describe('parseStatementText → buildCandidates (end to end)', () => {
  it('a pasted Zolve statement becomes expense/income candidates with hashed dedup ids', () => {
    const paste = [
      '12/15/2026 AMAZON.COM 45.23',
      '12/14/2026 PAYMENT THANK YOU 200.00 CR',
      '12/12/2026 WALMART GROCERY 88.40',
    ].join('\n')
    const rows = statementLinesToRows(parseStatementText(paste).rows, 'out-positive')
    let n = 0
    const cands = buildCandidates(rows, {
      account: acct, batchId: 'b1', existing: new Set(), newId: () => `id${++n}`,
    })
    expect(cands).toHaveLength(3)
    expect(cands[0].tx).toMatchObject({ kind: 'expense', amount: 45.23 })
    expect(cands[1].tx).toMatchObject({ kind: 'income', amount: 200 }) // the payment
    expect(cands[2].tx).toMatchObject({ kind: 'expense', amount: 88.4 })
    expect(cands.every(c => c.tx.externalId?.startsWith('csv:zolve:'))).toBe(true)
    expect(cands.every(c => c.include)).toBe(true)
  })

  it('re-pasting the same text is caught by externalId dedup', () => {
    const paste = '12/15/2026 AMAZON.COM 45.23'
    const rows = statementLinesToRows(parseStatementText(paste).rows, 'out-positive')
    let n = 0
    const first = buildCandidates(rows, { account: acct, batchId: 'b1', existing: new Set(), newId: () => `a${++n}` })
    const existing = new Set(first.map(c => c.tx.externalId!))
    const second = buildCandidates(rows, { account: acct, batchId: 'b2', existing, newId: () => `b${++n}` })
    expect(second[0].duplicate).toBe(true)
    expect(second[0].include).toBe(false)
  })
})
