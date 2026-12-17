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
  /** Description named the account holder → this is money between the user's OWN accounts. */
  selfTransfer?: boolean
}

/** Lowercase word tokens (letters/digits), splitting on anything else. */
function tokenize(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

/**
 * A description that names the account holder (e.g. "SHIVA DONGARI") is money moving
 * between the user's OWN accounts — a self-transfer, NOT income/expense. The bank only
 * knows the sign, so without this the importer would mis-tag it.
 *
 * Token-based match (ISS-1b): a name matches when ALL of its word tokens appear as whole
 * words in the description, in any order. This makes "SHIVA DONGARI" match BMO's
 * "SHIVA KUMAR DONGARI" (extra middle name) AND Chase's "SHIVA DONGARI" alike — a plain
 * contiguous-substring match misses the former. Whole-word tokens also avoid matching a
 * longer unrelated word (e.g. "SHIVA" won't match "SHIVANI"). Case-insensitive; blank
 * names, and names with no tokens, never match.
 */
export function matchesSelfName(description: string, names: string[]): boolean {
  const descTokens = new Set(tokenize(description))
  if (descTokens.size === 0) return false
  return names.some(n => {
    const nameTokens = tokenize(n)
    return nameTokens.length > 0 && nameTokens.every(t => descTokens.has(t))
  })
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
  /** Names identifying the account holder; a matching row becomes a self-transfer (ISS-1). */
  selfNames?: string[]
  /** The user's OTHER own account that self-transfers move to/from. Required to convert
   *  a detected self-transfer into an actual transfer; without it the row is only flagged. */
  selfCounterpartId?: string
}

/**
 * Build candidates from normalized rows. negative cash → expense, positive → income
 * (so credit-card charges become expenses and payments income via txEffectOnAccount).
 * Duplicates (externalId already in the ledger, or repeated within this file) are
 * flagged and excluded by default.
 */
export function buildCandidates(rows: RawRow[], opts: BuildOpts): Candidate[] {
  const now = opts.now ?? new Date().toISOString()
  const names = opts.selfNames ?? []
  const counterpartId = opts.selfCounterpartId
  const seen = new Set<string>()
  const out: Candidate[] = []
  for (const r of rows) {
    const amount = round(Math.abs(r.amount))
    if (amount === 0) continue
    const externalId = r.externalId
      ?? `csv:${opts.account.id}:${hashId(`${r.date}|${amount}|${r.description.toLowerCase()}`)}`
    const duplicate = opts.existing.has(externalId) || seen.has(externalId)
    seen.add(externalId)
    const selfTransfer = matchesSelfName(r.description, names)
    const base = {
      id: opts.newId(),
      date: r.date,
      amount,
      externalId,
      importBatchId: opts.batchId,
      createdAt: now,
    }

    let tx: Transaction
    if (selfTransfer && counterpartId && counterpartId !== opts.account.id) {
      // Convert to a real transfer. Negative cash = money LEFT the imported account.
      const leftAccount = r.amount < 0
      tx = {
        ...base,
        kind: 'transfer',
        description: r.description || 'Transfer',
        fromAccountId: leftAccount ? opts.account.id : counterpartId,
        toAccountId: leftAccount ? counterpartId : opts.account.id,
      }
    } else {
      const kind: 'expense' | 'income' = r.amount < 0 ? 'expense' : 'income'
      tx = {
        ...base,
        kind,
        description: r.description || (kind === 'expense' ? 'Expense' : 'Income'),
        accountId: opts.account.id,
        category: kind === 'expense' ? guessCategory(r.description) : undefined,
      }
    }
    out.push({ tx, duplicate, include: !duplicate, selfTransfer })
  }
  return out
}
