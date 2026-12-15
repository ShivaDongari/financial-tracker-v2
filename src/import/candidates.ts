// Turn parsed rows into candidate Transactions: resolve sign → kind, dedup by
// externalId (OFX FITID or a stable hash), guess a category, tag the batch.

import { Account, Transaction } from '../types'
import { round } from '../calc/balances'
import { OfxTxn, parseAmount, parseDate, hashId } from './parse'
import { guessCategory } from './categoryGuess'

/** Which sign in the file means money LEFT the account. */
export type SignConvention = 'out-negative' | 'out-positive'

/** A row normalized so `amount` is SIGNED CASH: negative = money left the account. */
export interface RawRow { date: string; amount: number; description: string; externalId?: string }

export interface CsvMapping {
  dateCol: number
  descCol: number
  mode: 'single' | 'split'
  amountCol?: number // single-column signed amount
  outCol?: number    // split: withdrawals / debits (money out)
  inCol?: number     // split: deposits / credits (money in)
}

export interface Candidate {
  tx: Transaction
  duplicate: boolean
  include: boolean
}

/** OFX TRNAMT follows the account sign; apply the convention so negative = outflow. */
export function ofxToRows(txns: OfxTxn[], convention: SignConvention): RawRow[] {
  const f = convention === 'out-negative' ? 1 : -1
  return txns.map(t => ({
    date: t.date,
    amount: round(t.amount * f),
    description: t.name,
    externalId: t.fitid ? `ofx:${t.fitid}` : undefined,
  }))
}

export function csvToRows(rows: string[][], mapping: CsvMapping, convention: SignConvention, hasHeader: boolean): RawRow[] {
  const body = hasHeader ? rows.slice(1) : rows
  const out: RawRow[] = []
  for (const r of body) {
    const date = parseDate(r[mapping.dateCol] ?? '')
    if (!date) continue
    const description = (r[mapping.descCol] ?? '').trim()
    let cash: number
    if (mapping.mode === 'split') {
      const moneyOut = Math.abs(parseAmount(r[mapping.outCol ?? -1] ?? '') || 0)
      const moneyIn = parseAmount(r[mapping.inCol ?? -1] ?? '') || 0
      cash = moneyIn - moneyOut
    } else {
      const amt = parseAmount(r[mapping.amountCol ?? -1] ?? '')
      if (isNaN(amt)) continue
      cash = convention === 'out-negative' ? amt : -amt
    }
    out.push({ date, amount: round(cash), description })
  }
  return out
}

export interface BuildOpts {
  account: Account
  batchId: string
  existing: Set<string>
  newId: () => string
  now?: string
}

/**
 * Build candidates from normalized rows. negative cash → expense, positive → income
 * (so credit-card charges become expenses and payments income via txEffectOnAccount).
 * Duplicates (externalId already in the ledger, or repeated within this file) are
 * flagged and excluded by default.
 */
export function buildCandidates(rows: RawRow[], opts: BuildOpts): Candidate[] {
  const now = opts.now ?? new Date().toISOString()
  const seen = new Set<string>()
  const out: Candidate[] = []
  for (const r of rows) {
    const amount = round(Math.abs(r.amount))
    if (amount === 0) continue
    const kind: 'expense' | 'income' = r.amount < 0 ? 'expense' : 'income'
    const externalId = r.externalId
      ?? `csv:${opts.account.id}:${hashId(`${r.date}|${amount}|${r.description.toLowerCase()}`)}`
    const duplicate = opts.existing.has(externalId) || seen.has(externalId)
    seen.add(externalId)
    const tx: Transaction = {
      id: opts.newId(),
      date: r.date,
      kind,
      description: r.description || (kind === 'expense' ? 'Expense' : 'Income'),
      amount,
      accountId: opts.account.id,
      category: kind === 'expense' ? guessCategory(r.description) : undefined,
      externalId,
      importBatchId: opts.batchId,
      createdAt: now,
    }
    out.push({ tx, duplicate, include: !duplicate })
  }
  return out
}
