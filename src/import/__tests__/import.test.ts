import { describe, it, expect } from 'vitest'
import { parseCsv, parseDate, parseAmount, parseOfx, detectFormat, hashId } from '../parse'
import { ofxToRows, csvToRows, buildCandidates, matchesSelfName, matchesExistingTransfer, findRoutingRule, RoutingRule, CsvMapping } from '../candidates'
import { guessCategory } from '../categoryGuess'
import { Account, Transaction } from '../../types'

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

describe('self-transfer detection (ISS-1)', () => {
  const SELF = `Date,Description,Amount
12/14/2026,ZELLE PAYMENT TO SHIVA DONGARI JPM99,-200.00
12/01/2026,Zelle payment from SHIVA DONGARI HNA0,400.00
12/03/2026,Zelle payment to SRAVAN JAGGALA,-600.00`
  const mapping: CsvMapping = { dateCol: 0, descCol: 1, mode: 'single', amountCol: 2 }
  const rows = () => csvToRows(parseCsv(SELF), mapping, 'out-negative', true)

  it('matchesSelfName matches all name tokens as whole words, any order (ISS-1b)', () => {
    expect(matchesSelfName('ZELLE PAYMENT TO SHIVA DONGARI JPM99', ['Shiva Dongari'])).toBe(true)
    // ISS-1b: a middle name the other bank inserts must NOT break the match
    expect(matchesSelfName('Zelle payment from SHIVA KUMAR DONGARI HNA0', ['Shiva Dongari'])).toBe(true)
    // token order doesn't matter
    expect(matchesSelfName('DONGARI, SHIVA', ['Shiva Dongari'])).toBe(true)
    // a different person is not a self-transfer
    expect(matchesSelfName('Zelle payment to SRAVAN JAGGALA', ['Shiva Dongari'])).toBe(false)
    // whole-word tokens: a longer unrelated word does not match a shorter name token
    expect(matchesSelfName('payment to SHIVANI', ['Shiva'])).toBe(false)
    // ALL of a name's tokens must be present
    expect(matchesSelfName('payment to SHIVA only', ['Shiva Dongari'])).toBe(false)
    expect(matchesSelfName('anything', ['', '  '])).toBe(false) // blank names never match
  })

  it('flags self rows but leaves them income/expense without a counterpart account', () => {
    const cands = buildCandidates(rows(), { account: bank, batchId: 'b1', existing: new Set(), newId, selfNames: ['SHIVA DONGARI'] })
    expect(cands[0]).toMatchObject({ selfTransfer: true, tx: { kind: 'expense' } }) // not converted yet
    expect(cands[2].selfTransfer).toBe(false) // friend Zelle untouched
  })

  it('converts self rows to transfers with correct direction when a counterpart is given', () => {
    const cands = buildCandidates(rows(), {
      account: bank, batchId: 'b1', existing: new Set(), newId,
      selfNames: ['SHIVA DONGARI'], selfCounterpartId: 'bmo',
    })
    // money LEFT this account → from = imported account, to = counterpart
    expect(cands[0].tx).toMatchObject({ kind: 'transfer', amount: 200, fromAccountId: bank.id, toAccountId: 'bmo' })
    expect(cands[0].tx.accountId).toBeUndefined()
    // money came IN → from = counterpart, to = imported account
    expect(cands[1].tx).toMatchObject({ kind: 'transfer', amount: 400, fromAccountId: 'bmo', toAccountId: bank.id })
    // friend Zelle stays an expense
    expect(cands[2].tx).toMatchObject({ kind: 'expense', amount: 600 })
  })

  it('ignores a counterpart equal to the imported account (no self-to-self transfer)', () => {
    const cands = buildCandidates(rows(), {
      account: bank, batchId: 'b1', existing: new Set(), newId,
      selfNames: ['SHIVA DONGARI'], selfCounterpartId: bank.id,
    })
    expect(cands[0].tx.kind).toBe('expense')
  })
})

describe('counterpart-of-existing-transfer detection (ISS-11)', () => {
  // an existing Chase→BMO $200 transfer already records both legs
  const transfers: Transaction[] = [
    { id: 't1', date: '2026-12-02', kind: 'transfer', description: 'ZELLE', amount: 200,
      fromAccountId: 'chase', toAccountId: 'bmo', createdAt: '2026-12-02' },
  ]
  const row = (amount: number, date = '2026-12-02') => ({ date, amount, description: 'x' })

  it('money IN matches a transfer whose destination is this account; source account does not', () => {
    expect(matchesExistingTransfer(row(200), 'bmo', transfers)).toBe(true)   // +200 arriving in BMO = the credit leg
    expect(matchesExistingTransfer(row(200), 'chase', transfers)).toBe(false) // Chase is the source; +200 there wouldn't be its leg
  })

  it('money OUT matches a transfer whose source is this account', () => {
    expect(matchesExistingTransfer(row(-200), 'chase', transfers)).toBe(true)
    expect(matchesExistingTransfer(row(-200), 'bmo', transfers)).toBe(false)
  })

  it('allows a few days of posting lag but not more', () => {
    expect(matchesExistingTransfer(row(200, '2026-12-05'), 'bmo', transfers)).toBe(true)  // 3 days
    expect(matchesExistingTransfer(row(200, '2026-12-10'), 'bmo', transfers)).toBe(false) // 8 days
  })

  it('requires the amount to match', () => {
    expect(matchesExistingTransfer(row(199.99), 'bmo', transfers)).toBe(false)
  })

  it('buildCandidates flags the counterpart row and excludes it by default', () => {
    const bmoAcc: Account = { id: 'bmo', name: 'BMO', type: 'checking', openingBalance: 0, openingDate: '2026-01-01' }
    const cands = buildCandidates([{ date: '2026-12-02', amount: 200, description: 'Zelle from SHIVA' }], {
      account: bmoAcc, batchId: 'b', existing: new Set(), newId, existingTransfers: transfers,
    })
    expect(cands[0].counterpart).toBe(true)
    expect(cands[0].include).toBe(false)
  })

  it('does not flag when there is no matching existing transfer', () => {
    const bmoAcc: Account = { id: 'bmo', name: 'BMO', type: 'checking', openingBalance: 0, openingDate: '2026-01-01' }
    const cands = buildCandidates([{ date: '2026-12-02', amount: 75, description: 'COFFEE' }], {
      account: bmoAcc, batchId: 'b', existing: new Set(), newId, existingTransfers: transfers,
    })
    expect(cands[0].counterpart).toBeFalsy()
    expect(cands[0].include).toBe(true)
  })
})

describe('counterparty routing rules (ISS-12)', () => {
  const rules: RoutingRule[] = [
    { id: 'r1', pattern: 'SRAVAN JAGGALA', targetAccountId: 'sravan', counterparty: 'Sravan' },
    { id: 'r2', pattern: 'GRAVITYNET', targetAccountId: 'borrowed', counterparty: 'GRAVITYNET' },
  ]

  it('findRoutingRule matches by tokens; needs a non-empty pattern and target', () => {
    expect(findRoutingRule('ZELLE TO SRAVAN JAGGALA', rules)?.id).toBe('r1')
    expect(findRoutingRule('NYC GRAVITYNET L PAYROLL', rules)?.id).toBe('r2')
    expect(findRoutingRule('TRADER JOE 123', rules)).toBeUndefined()
    expect(findRoutingRule('anything', [{ id: 'x', pattern: '', targetAccountId: 'a' }])).toBeUndefined()
  })

  const chase: Account = { id: 'chase', name: 'Chase', type: 'checking', openingBalance: 0, openingDate: '2026-01-01' }
  const buildWith = (rows: Parameters<typeof buildCandidates>[0], extra = {}) =>
    buildCandidates(rows, { account: chase, batchId: 'b', existing: new Set(), newId, routingRules: rules, ...extra })

  it('routes an outgoing Zelle to the rule account as a transfer with counterparty', () => {
    const cands = buildWith([{ date: '2026-12-03', amount: -600, description: 'Zelle payment to SRAVAN JAGGALA' }])
    expect(cands[0].routed).toBe(true)
    expect(cands[0].tx).toMatchObject({ kind: 'transfer', amount: 600, fromAccountId: 'chase', toAccountId: 'sravan', counterparty: 'Sravan' })
  })

  it('routes an incoming loan source with the correct direction', () => {
    const cands = buildWith([{ date: '2026-12-01', amount: 1665.07, description: 'NYC GRAVITYNET L PAYROLL' }])
    expect(cands[0].tx).toMatchObject({ kind: 'transfer', fromAccountId: 'borrowed', toAccountId: 'chase', counterparty: 'GRAVITYNET' })
  })

  it('a rule pointing at the imported account itself is ignored (falls back to expense)', () => {
    const cands = buildCandidates([{ date: '2026-12-03', amount: -600, description: 'to SRAVAN JAGGALA' }],
      { account: chase, batchId: 'b', existing: new Set(), newId, routingRules: [{ id: 's', pattern: 'SRAVAN JAGGALA', targetAccountId: 'chase' }] })
    expect(cands[0].routed).toBeFalsy()
    expect(cands[0].tx.kind).toBe('expense')
  })

  it('a routing rule wins over self-name detection', () => {
    const cands = buildWith([{ date: '2026-12-03', amount: -600, description: 'Zelle to SRAVAN JAGGALA' }],
      { selfNames: ['SRAVAN JAGGALA'], selfCounterpartId: 'bmo' })
    expect(cands[0].tx).toMatchObject({ kind: 'transfer', toAccountId: 'sravan' }) // rule target, not self counterpart
  })
})

describe('categoryGuess', () => {
  it('matches common merchants, undefined otherwise', () => {
    expect(guessCategory('NETFLIX.COM')).toBe('Subscriptions')
    expect(guessCategory('Trader Joe\'s #512')).toBe('Groceries')
    expect(guessCategory('SomeRandomMerchant')).toBeUndefined()
  })
})
