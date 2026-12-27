// Turn parsed rows into candidate Transactions: resolve sign → kind, dedup by
// externalId (OFX FITID or a stable hash), guess a category, tag the batch.

import { Account, Transaction } from '../types'
import { round } from '../calc/balances'
import { OfxTxn, parseAmount, parseDate, hashId } from './parse'
import { guessCategory } from './categoryGuess'
import { learnedCategory, LearnedCategory } from './learned'
import { canonicalCounterparty } from '../lib/counterparties'

/** Which sign in the file means money LEFT the account. */
export type SignConvention = 'out-negative' | 'out-positive'

/** A row normalized so `amount` is SIGNED CASH: negative = money left the account.
 *  `category` is a FinTracker category the SOURCE already provided (e.g. mapped from a bank's
 *  own category column); when present it's trusted over keyword guessing. */
export interface RawRow { date: string; amount: number; description: string; externalId?: string; category?: string }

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
  /** externalId already in the ledger or repeated within this file. */
  duplicate: boolean
  include: boolean
  /** Description named the account holder → this is money between the user's OWN accounts. */
  selfTransfer?: boolean
  /** ISS-11: already recorded as the other leg of an existing transfer — importing would double-count. */
  counterpart?: boolean
  /** ISS-12: converted to a transfer by a counterparty routing rule. */
  routed?: boolean
}

/** Lowercase word tokens (letters/digits), splitting on anything else. */
function tokenize(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
}

/**
 * A description that names the account holder (e.g. "JAMIE RIVERA") is money moving
 * between the user's OWN accounts — a self-transfer, NOT income/expense. The bank only
 * knows the sign, so without this the importer would mis-tag it.
 *
 * Token-based match (ISS-1b): a name matches when ALL of its word tokens appear as whole
 * words in the description, in any order. This makes "JAMIE RIVERA" match BMO's
 * "JAMIE PAUL RIVERA" (extra middle name) AND Chase's "JAMIE RIVERA" alike — a plain
 * contiguous-substring match misses the former. Whole-word tokens also avoid matching a
 * longer unrelated word (e.g. "JAMIE" won't match "JAMIESON"). Case-insensitive; blank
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

/** Calendar-day gap between two YYYY-MM-DD dates (UTC midnight); Infinity if unparseable. */
function daysBetween(a: string, b: string): number {
  const da = Date.parse(`${a}T00:00:00Z`)
  const db = Date.parse(`${b}T00:00:00Z`)
  if (isNaN(da) || isNaN(db)) return Infinity
  return Math.abs(da - db) / 86400000
}

/**
 * ISS-11: an existing transfer already records BOTH of its legs (one on each account).
 * When the OTHER account is later imported, its statement lists the same movement again —
 * same |amount|, matching leg/direction, near the same date — but with a different bank id
 * and description, so externalId dedup misses it and importing would move the money TWICE
 * (inflating the second account). Match it structurally so the row can be flagged.
 *
 * `row.amount` is signed cash on the imported account (negative = money left it). Money IN
 * matches a transfer whose destination (toAccountId) is this account; money OUT matches one
 * whose source (fromAccountId) is this account. Posting lag between the two banks is allowed
 * for via `windowDays`.
 */
export function matchesExistingTransfer(
  row: RawRow, accountId: string, transfers: Transaction[], windowDays = 4,
): boolean {
  const amt = round(Math.abs(row.amount))
  if (amt === 0) return false
  const incoming = row.amount > 0
  return transfers.some(t =>
    t.kind === 'transfer' &&
    round(t.amount) === amt &&
    (incoming ? t.toAccountId === accountId : t.fromAccountId === accountId) &&
    daysBetween(row.date, t.date) <= windowDays,
  )
}

/**
 * ISS-12: a user-managed rule that routes a known counterparty to one of their accounts.
 * A row whose description matches `pattern` becomes a transfer between the imported account
 * and `targetAccountId` (direction from the cash sign), with `counterparty` recorded.
 * Generalizes self-transfer detection (ISS-1) beyond the account holder's own name — e.g.
 * "MORGAN ELLIS" → Morgan, "ACME CORP" → Borrowed.
 */
export interface RoutingRule {
  id: string
  pattern: string
  targetAccountId: string
  counterparty?: string
}

/** First routing rule whose pattern matches the description (same token match as self-names). */
export function findRoutingRule(description: string, rules: RoutingRule[]): RoutingRule | undefined {
  return rules.find(r => r.pattern.trim().length > 0 && r.targetAccountId && matchesSelfName(description, [r.pattern]))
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
  /** Existing transfers in the ledger, to catch counterpart legs already recorded (ISS-11). */
  existingTransfers?: Transaction[]
  /** Counterparty routing rules; a matching row becomes a transfer to the rule's account (ISS-12). */
  routingRules?: RoutingRule[]
  /** ISS-24: existing counterparty names, so a routed counterparty snaps to an existing spelling. */
  existingCounterparties?: string[]
  /** Tier 1: merchant→category learned from the user's own past categorizations. When a merchant's
   *  history is unanimous this wins over the bank's coarser label; mixed merchants fall through to
   *  it. Built with buildMerchantIndex(transactions). */
  learned?: Map<string, LearnedCategory>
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
    // ISS-11: the other leg of an existing transfer — flag so it's not imported twice.
    const counterpart = !duplicate && matchesExistingTransfer(r, opts.account.id, opts.existingTransfers ?? [])
    // ISS-12: a counterparty routing rule (to another account) wins over self-name detection.
    const ruleMatch = findRoutingRule(r.description, opts.routingRules ?? [])
    const rule = ruleMatch && ruleMatch.targetAccountId !== opts.account.id ? ruleMatch : undefined
    const selfTransfer = matchesSelfName(r.description, names)
    const base = {
      id: opts.newId(),
      date: r.date,
      amount,
      externalId,
      importBatchId: opts.batchId,
      createdAt: now,
    }
    // Negative cash = money LEFT the imported account → it's the `from` side of a transfer.
    const leftAccount = r.amount < 0

    let tx: Transaction
    if (rule) {
      tx = {
        ...base,
        kind: 'transfer',
        description: r.description || 'Transfer',
        fromAccountId: leftAccount ? opts.account.id : rule.targetAccountId,
        toAccountId: leftAccount ? rule.targetAccountId : opts.account.id,
        counterparty: canonicalCounterparty(rule.counterparty ?? '', opts.existingCounterparties ?? []) || undefined,
      }
    } else if (selfTransfer && counterpartId && counterpartId !== opts.account.id) {
      // Convert to a real transfer between the user's own accounts.
      tx = {
        ...base,
        kind: 'transfer',
        description: r.description || 'Transfer',
        fromAccountId: leftAccount ? opts.account.id : counterpartId,
        toAccountId: leftAccount ? counterpartId : opts.account.id,
      }
    } else {
      const kind: 'expense' | 'income' = r.amount < 0 ? 'expense' : 'income'
      // Category resolution:
      //  1. the user's OWN unanimous history for this merchant+kind (tier 1) — wins over the bank;
      //  2. (expense only) a category the source already provided (the bank's own column, mapped);
      //  3. (expense only) keyword guessing.
      // Income is learned too (tier 1), but with no learned category it stays blank for manual
      // tagging — we don't guess income from the description or the bank's spending-oriented label.
      let category: string | undefined
      let subcategory: string | undefined
      const learned = learnedCategory(r.description, opts.learned, kind)
      if (learned) {
        category = learned.category
        subcategory = learned.subcategory
      } else if (kind === 'expense') {
        category = r.category ?? guessCategory(r.description)
      }
      tx = {
        ...base,
        kind,
        description: r.description || (kind === 'expense' ? 'Expense' : 'Income'),
        accountId: opts.account.id,
        category,
        ...(subcategory ? { subcategory } : {}),
      }
    }
    out.push({ tx, duplicate, include: !duplicate && !counterpart, selfTransfer, counterpart, routed: !!rule })
  }
  return out
}
