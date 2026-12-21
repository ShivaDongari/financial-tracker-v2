// FinTracker v2 — pure calculation layer. See docs/v2-spec.md §4.3.
// NO storage, NO UI, NO money math anywhere else. Everything derives from here.

import { Account, AccountType, Transaction, TxKind } from '../types'

/** Round to cents, avoiding binary float drift. */
export const round = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/** Debts: a positive balance means money OWED. */
export const isDebt = (t: AccountType): boolean => t === 'credit_card' || t === 'loan'

/** CHARGE leg: money leaves an asset / debt goes up. */
export const charge = (type: AccountType, amount: number): number =>
  isDebt(type) ? amount : -amount

/** CREDIT leg: money arrives to an asset / debt goes down. */
export const credit = (type: AccountType, amount: number): number =>
  isDebt(type) ? -amount : amount

/**
 * Net effect of one transaction on ONE account's balance.
 * - expense  = a charge leg on accountId
 * - income   = a credit leg on accountId
 * - transfer = a charge leg on fromAccountId AND a credit leg on toAccountId
 */
export function txEffectOnAccount(tx: Transaction, account: Account): number {
  const t = account.type
  if (tx.kind === 'expense') return tx.accountId === account.id ? charge(t, tx.amount) : 0
  if (tx.kind === 'income') return tx.accountId === account.id ? credit(t, tx.amount) : 0
  // transfer — an account can even be both legs; sum them.
  let e = 0
  if (tx.fromAccountId === account.id) e += charge(t, tx.amount)
  if (tx.toAccountId === account.id) e += credit(t, tx.amount)
  return e
}

export interface BalanceOpts {
  /** Exclude pending transactions (used for reconciliation vs. real statements). */
  postedOnly?: boolean
}

/** Derived balance: openingBalance + Σ effects of ledger legs dated ≥ openingDate. */
export function balance(account: Account, txs: Transaction[], opts: BalanceOpts = {}): number {
  let b = account.openingBalance
  for (const tx of txs) {
    if (tx.date < account.openingDate) continue // calendar-string compare; before the anchor
    if (opts.postedOnly && tx.pending) continue
    b += txEffectOnAccount(tx, account)
  }
  return round(b)
}

/**
 * Accounts that would SILENTLY DROP this transaction because their openingDate is after
 * the tx date — balance() skips any leg dated before the anchor (above), so the money
 * never shows up and the balance looks wrong with no error. Returns the involved accounts
 * affected, so the UI can warn and offer to backdate the anchor (ISS-4). This exact gap
 * made a backdated loan leg vanish and left Borrowed/Lent reading $0.
 */
export function accountsMissingTx(
  tx: Pick<Transaction, 'date' | 'kind' | 'accountId' | 'fromAccountId' | 'toAccountId'>,
  accounts: Account[],
): Account[] {
  const involved = tx.kind === 'transfer' ? [tx.fromAccountId, tx.toAccountId] : [tx.accountId]
  const ids = new Set(involved.filter(Boolean) as string[])
  return accounts.filter(a => ids.has(a.id) && tx.date < a.openingDate)
}

/**
 * ISS-6: split ONE account's balance by counterparty (who you owe / who owes you), derived
 * from each transaction's `counterparty` field. For a Borrowed (loan), Lent (receivable) or
 * Settle-up (settlement) account this is the per-person breakdown. Transactions with no counterparty bucket under
 * '(unspecified)'. Only legs dated ≥ openingDate count (same rule as balance()); the account's
 * openingBalance is NOT attributed to anyone, so for an account opened at 0 (Borrowed/Lent)
 * the parts sum to the balance. Returns non-zero nets, largest magnitude first.
 */
export function balanceByCounterparty(account: Account, txs: Transaction[]): { counterparty: string; amount: number }[] {
  const map = new Map<string, number>()
  for (const tx of txs) {
    if (tx.date < account.openingDate) continue
    const e = txEffectOnAccount(tx, account)
    if (e === 0) continue
    const key = tx.counterparty?.trim() || '(unspecified)'
    map.set(key, round((map.get(key) ?? 0) + e))
  }
  return [...map.entries()]
    .map(([counterparty, amount]) => ({ counterparty, amount }))
    .filter(x => x.amount !== 0)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
}

/**
 * ISS-6 rollup: each person's NET across EVERY people-breakdown account (loan / receivable /
 * settlement), combined into one balance. Positive = THEY owe you; negative = YOU owe them.
 * Account-type sign is normalized: on a receivable/settlement a positive effect already means
 * "they owe you"; on a loan (a debt) a positive balance means "you owe", so its sign is flipped.
 * So the same person is netted across accounts (owe them on Borrowed, they owe you on Lent).
 * Archived accounts and '(unspecified)' legs are dropped. Non-zero nets, largest magnitude first.
 */
export function peopleBalances(accounts: Account[], txs: Transaction[]): { counterparty: string; amount: number }[] {
  const map = new Map<string, number>()
  for (const a of accounts) {
    if (a.archived) continue
    if (!(a.type === 'loan' || a.type === 'receivable' || a.type === 'settlement')) continue
    const sign = isDebt(a.type) ? -1 : 1
    for (const { counterparty, amount } of balanceByCounterparty(a, txs)) {
      if (counterparty === '(unspecified)') continue
      map.set(counterparty, round((map.get(counterparty) ?? 0) + sign * amount))
    }
  }
  return [...map.entries()]
    .map(([counterparty, amount]) => ({ counterparty, amount }))
    .filter(x => x.amount !== 0)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
}

/** Net worth = Σ asset balances − Σ debt balances. Receivables count as assets. */
export function netWorth(accounts: Account[], txs: Transaction[]): number {
  let assets = 0
  let debt = 0
  for (const a of accounts) {
    if (a.archived) continue
    const b = balance(a, txs)
    if (isDebt(a.type)) debt += b
    else assets += b
  }
  return round(assets - debt)
}

/** Total gross spending = sum of expense amounts (transfers never count). */
export function totalSpending(txs: Transaction[]): number {
  return round(txs.filter(t => t.kind === 'expense').reduce((s, t) => s + t.amount, 0))
}

/**
 * NET spending per category: expenses minus refunds.
 * A refund/reimbursement is an `income` transaction carrying a spending category, so it
 * nets against that category. Earnings (salary) should use an income category (e.g. 'Income')
 * and simply won't be shown as spending by the dashboard.
 * Transfers are excluded (they carry no category and aren't spending).
 */
export function spendingByCategory(txs: Transaction[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const tx of txs) {
    if (!tx.category) continue
    if (tx.kind === 'expense') out[tx.category] = round((out[tx.category] ?? 0) + tx.amount)
    else if (tx.kind === 'income') out[tx.category] = round((out[tx.category] ?? 0) - tx.amount)
  }
  return out
}

/**
 * NET spending WITHIN one category, split by subcategory (ISS-9). Same refund-netting rule
 * as spendingByCategory. Blank subcategories bucket under '(unlabeled)'.
 */
export function spendingBySubcategory(txs: Transaction[], category: string): Record<string, number> {
  const out: Record<string, number> = {}
  const cat = category.toLowerCase()
  for (const tx of txs) {
    if (!tx.category || tx.category.toLowerCase() !== cat) continue
    const key = (tx.subcategory ?? '').trim() || '(unlabeled)'
    if (tx.kind === 'expense') out[key] = round((out[key] ?? 0) + tx.amount)
    else if (tx.kind === 'income') out[key] = round((out[key] ?? 0) - tx.amount)
  }
  return out
}

export interface CashFlow { income: number; expense: number; net: number }

/**
 * Income vs spending over a set of transactions (transfers never count).
 * `net` = income − expense (what you saved / overspent). Refunds count as income.
 */
export function cashFlow(txs: Transaction[]): CashFlow {
  let income = 0
  let expense = 0
  for (const t of txs) {
    if (t.kind === 'income') income += t.amount
    else if (t.kind === 'expense') expense += t.amount
  }
  income = round(income)
  expense = round(expense)
  return { income, expense, net: round(income - expense) }
}

export interface IncomeSplit { earned: number; unearned: number }

/**
 * ISS-7: split income into EARNED (salary/work) vs UNEARNED (gifts, refunds, interest,
 * reimbursements). Income with no `incomeType` counts as earned (the common case), so a
 * ledger with nothing tagged yields earned === total income. Expenses/transfers ignored.
 */
export function incomeSplit(txs: Transaction[]): IncomeSplit {
  let earned = 0
  let unearned = 0
  for (const t of txs) {
    if (t.kind !== 'income') continue
    if (t.incomeType === 'unearned') unearned += t.amount
    else earned += t.amount
  }
  return { earned: round(earned), unearned: round(unearned) }
}

/**
 * Net worth as of a calendar date (inclusive): only accounts opened by then,
 * counting only ledger legs dated on or before `date`. Used for the trend sparkline
 * so history before an account existed is never counted (spec §5.3 honest history).
 */
export function netWorthAsOf(accounts: Account[], txs: Transaction[], date: string): number {
  const upTo = txs.filter(t => t.date <= date)
  const opened = accounts.filter(a => a.openingDate <= date)
  return netWorth(opened, upTo)
}

/**
 * Build a reconciliation adjustment so the account's POSTED balance matches reality,
 * without ever overwriting a stored balance (spec §5.1). Returns null if already matching.
 */
export function reconcileAdjustment(
  account: Account,
  txs: Transaction[],
  realBalance: number,
  opts: { date: string; id: string },
): Transaction | null {
  const derived = balance(account, txs, { postedOnly: true })
  const diff = round(realBalance - derived)
  if (diff === 0) return null

  const asset = !isDebt(account.type)
  let kind: TxKind
  let amount: number
  // We need a single-leg tx on this account whose effect equals `diff`.
  if (asset) {
    // asset: income → +amt, expense → −amt
    if (diff > 0) { kind = 'income'; amount = diff } else { kind = 'expense'; amount = -diff }
  } else {
    // debt: expense → +amt (owed up), income → −amt (owed down)
    if (diff > 0) { kind = 'expense'; amount = diff } else { kind = 'income'; amount = -diff }
  }

  return {
    id: opts.id,
    date: opts.date,
    kind,
    description: 'Reconciliation adjustment',
    amount,
    accountId: account.id,
    category: 'Reconciliation',
    createdAt: opts.date,
  }
}
