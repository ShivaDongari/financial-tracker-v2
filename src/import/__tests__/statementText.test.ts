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

  it('skips lines without both a date and an amount, and counts them', () => {
    const txt = [
      'ZOLVE VISA STATEMENT',          // header, no date/amount
      'Date Description Amount',        // header row
      '12/15/2026 TARGET 54.00',        // real
      'Total 54.00',                    // amount but no date
      '',                               // blank (not counted)
    ].join('\n')
    const res = parseStatementText(txt)
    expect(res.rows).toHaveLength(1)
    expect(res.total).toBe(4)
    expect(res.skipped).toBe(3)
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
