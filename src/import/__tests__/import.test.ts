import { describe, it, expect } from 'vitest'
import { parseCsv, parseDate, parseAmount, parseOfx, detectFormat, hashId } from '../parse'
import { ofxToRows, csvToRows, buildCandidates, CsvMapping } from '../candidates'
import { guessCategory } from '../categoryGuess'
import { Account } from '../../types'

const bank: Account = { id: 'chk', name: 'Chase', type: 'checking', openingBalance: 0, openingDate: '2026-01-01' }
let n = 0
const newId = () => `id${++n}`
const build = (rows: Parameters<typeof buildCandidates>[0], existing: string[] = []) =>
  buildCandidates(rows, { account: bank, batchId: 'b1', existing: new Set(existing), newId, now: '2026-12-14T00:00:00Z' })

describe('parse helpers', () => {
  it('parseDate handles common bank formats', () => {
    expect(parseDate('2026-12-10')).toBe('2026-12-10')
    expect(parseDate('12/10/2026')).toBe('2026-12-10')
    expect(parseDate('12/10/26')).toBe('2026-12-10')
    expect(parseDate('20261210')).toBe('2026-12-10')
    expect(parseDate('nope')).toBeNull()
  })

  it('parseAmount handles $, commas and parentheses', () => {
    expect(parseAmount('$1,234.56')).toBe(1234.56)
    expect(parseAmount('(45.00)')).toBe(-45)
    expect(parseAmount('-18.40')).toBe(-18.4)
    expect(Number.isNaN(parseAmount(''))).toBe(true)
  })

  it('parseCsv respects quotes, commas and escaped quotes', () => {
    const rows = parseCsv('a,b\n"x,y","he said ""hi"""\n')
    expect(rows).toEqual([['a', 'b'], ['x,y', 'he said "hi"']])
  })

  it('detectFormat distinguishes OFX from CSV', () => {
    expect(detectFormat('OFXHEADER:100\n<OFX>')).toBe('ofx')
    expect(detectFormat('Date,Amount\n1/1/2026,5')).toBe('csv')
  })

  it('hashId is stable and deterministic', () => {
    expect(hashId('a|b|c')).toBe(hashId('a|b|c'))
    expect(hashId('a')).not.toBe(hashId('b'))
  })
})

const OFX = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210120000[-5:EST]<TRNAMT>-50.00<FITID>abc123<NAME>TRADER JOE'S #42</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261209<TRNAMT>3000.00<FITID>pay1<NAME>PAYROLL DEPOSIT</STMTTRN>
</BANKTRANLIST></STMTTRNRS></BANKMSGSRSV1></OFX>`

describe('OFX import', () => {
  it('parses STMTTRN blocks', () => {
    const txns = parseOfx(OFX)
    expect(txns).toHaveLength(2)
    expect(txns[0]).toMatchObject({ fitid: 'abc123', date: '2026-12-10', amount: -50, name: "TRADER JOE'S #42" })
    expect(txns[1]).toMatchObject({ fitid: 'pay1', date: '2026-12-09', amount: 3000 })
  })

  it('builds candidates: sign → kind, FITID → externalId, category guessed', () => {
    const cands = build(ofxToRows(parseOfx(OFX), 'out-negative'))
    expect(cands).toHaveLength(2)
    expect(cands[0].tx).toMatchObject({ kind: 'expense', amount: 50, category: 'Groceries', externalId: 'ofx:abc123', importBatchId: 'b1' })
    expect(cands[1].tx).toMatchObject({ kind: 'income', amount: 3000, externalId: 'ofx:pay1' })
    expect(cands[1].tx.category).toBeUndefined() // income isn't force-categorized
  })
})

const CSV_SINGLE = `Date,Description,Amount
12/10/2026,UBER   *TRIP,-18.40
12/09/2026,PAYROLL,3000.00
12/10/2026,UBER   *TRIP,-18.40`

describe('CSV import — single signed amount column', () => {
  const mapping: CsvMapping = { dateCol: 0, descCol: 1, mode: 'single', amountCol: 2 }

  it('maps rows and derives kind from sign', () => {
    const rows = csvToRows(parseCsv(CSV_SINGLE), mapping, 'out-negative', true)
    const cands = build(rows)
    expect(cands[0].tx).toMatchObject({ kind: 'expense', amount: 18.4, category: 'Transport' })
    expect(cands[1].tx).toMatchObject({ kind: 'income', amount: 3000 })
  })

  it('flags an in-file duplicate (identical date+amount+desc)', () => {
    const rows = csvToRows(parseCsv(CSV_SINGLE), mapping, 'out-negative', true)
    const cands = build(rows)
    expect(cands[2].duplicate).toBe(true)
    expect(cands[2].include).toBe(false)
  })

  it('flags rows already in the ledger via existing externalIds', () => {
    const rows = csvToRows(parseCsv(CSV_SINGLE), mapping, 'out-negative', true)
    const first = build(rows)[0].tx.externalId!
    const cands = build(rows, [first])
    expect(cands[0].duplicate).toBe(true)
  })

  it('out-positive convention flips sign (credit-card charges)', () => {
    const rows = csvToRows(parseCsv('Date,Description,Amount\n12/10/2026,AMAZON,18.40'), mapping, 'out-positive', true)
    const cands = build(rows)
    expect(cands[0].tx).toMatchObject({ kind: 'expense', amount: 18.4, category: 'Shopping' })
  })
})

describe('CSV import — split debit/credit columns', () => {
  it('computes cash = credit − debit', () => {
    const csv = 'Date,Description,Debit,Credit\n12/10/2026,ATM FEE,40.00,\n12/11/2026,Deposit,,500.00'
    const mapping: CsvMapping = { dateCol: 0, descCol: 1, mode: 'split', outCol: 2, inCol: 3 }
    const cands = build(csvToRows(parseCsv(csv), mapping, 'out-negative', true))
    expect(cands[0].tx).toMatchObject({ kind: 'expense', amount: 40, category: 'Fees & charges' })
    expect(cands[1].tx).toMatchObject({ kind: 'income', amount: 500 })
  })
})

describe('categoryGuess', () => {
  it('matches common merchants, undefined otherwise', () => {
    expect(guessCategory('NETFLIX.COM')).toBe('Subscriptions')
    expect(guessCategory('Trader Joe\'s #512')).toBe('Groceries')
    expect(guessCategory('SomeRandomMerchant')).toBeUndefined()
  })
})
