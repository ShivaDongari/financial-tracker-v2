// FinTracker v2 — entity definitions. See docs/v2-spec.md §4.
// Single source of truth: transactions are the ledger; balances are DERIVED (never stored).

export type AccountType =
  | 'checking' | 'savings' | 'cash' | 'investment' // assets
  | 'credit_card' | 'loan'                          // debts
  | 'receivable'                                    // money people owe YOU (IOUs) — an asset
  | 'settlement'                                    // ISS-6: a neutral shared/settle-up pool with a
  //                                                   person (roommate). NOT a loan: the balance
  //                                                   nets both ways — positive = in your favor
  //                                                   (they owe you to settle), negative = you owe
  //                                                   them. Money in/out is a transfer, so it never
  //                                                   touches income/expense. Asset-side in net
  //                                                   worth (a negative balance correctly subtracts).

export interface Account {
  id: string
  name: string
  type: AccountType
  institution?: string
  /** The ONLY stored balance anchor (USD). Balance is derived from here + ledger. */
  openingBalance: number
  /** 'YYYY-MM-DD' — balance is known as of this calendar date. */
  openingDate: string
  /** Credit cards only. */
  creditLimit?: number
  /** Credit cards: day of month the statement closes (1–31). Drives statement balance. */
  statementDay?: number
  /** Credit cards: day of month payment is due (1–31). Drives "what's due soon". */
  dueDay?: number
  /** Credit cards: the current statement's minimum payment due (USD). Stored, not derivable —
   *  it comes off the statement and the user updates it each cycle. */
  minimumDue?: number
  archived?: boolean
}

/**
 * A recurring bill is a RULE, not a stored ledger entry. "Paid this month?" is
 * DERIVED by matching it against actual transactions (see calc/dues.ts). This is
 * why import needs no special handling — matching runs on normalized tx fields.
 */
export interface RecurringBill {
  id: string
  name: string
  /** Keyword matched (case-insensitive) against a transaction's description. */
  matchText: string
  /** Account the bill hits (the expense's account). */
  accountId: string
  /** Expected amount (estimate; actuals may drift). */
  amount: number
  /** Day of month it's due (1–31). */
  dayOfMonth: number
  category?: string
  /** false = paused (kept but not surfaced in "due soon"). */
  active?: boolean
  /** Months ('YYYY-MM') with no bill due — e.g. a free/waived month. Not flagged overdue. */
  skipMonths?: string[]
  createdAt: string
}

/**
 * ISS-17 Phase 2: a user-defined category's look + kind, persisted so a custom category
 * (e.g. Trips, Pets) gets a chosen color/icon, an income-vs-spending kind, and shows as a
 * permanent chip even before any transaction uses it. Doc id = name.
 */
export interface CustomCategory {
  name: string
  color: string
  icon: string
  kind: 'spending' | 'income'
  createdAt: string
}

export type TxKind = 'expense' | 'income' | 'transfer'

export interface Transaction {
  id: string
  /** 'YYYY-MM-DD' — a CALENDAR date. No time, no timezone math (spec §5.2). */
  date: string
  kind: TxKind
  description: string
  /** Always POSITIVE. Direction comes from `kind` + the account's role. */
  amount: number
  /** Bank-pending vs. posted. Included in current balance, excluded from reconcile. */
  pending?: boolean

  // expense / income — single account:
  accountId?: string
  category?: string
  /** optional finer bucket within the category (ISS-9), e.g. Transport › Gas. Free text. */
  subcategory?: string
  /** income only (ISS-7): 'earned' = salary/work; 'unearned' = gift, refund, interest, reimbursement.
   *  Undefined counts as earned (the common case), so untagged income behaves as before. */
  incomeType?: 'earned' | 'unearned'

  // transfer — two accounts (one charge leg, one credit leg).
  // A loan to a person is a transfer into a 'receivable' account (spec §4.4):
  fromAccountId?: string
  toAccountId?: string

  merchant?: string
  /** Person, for IOUs / Zelle. */
  counterparty?: string
  notes?: string
  tags?: string[]
  /** Bank-provided id, used for import dedup. */
  externalId?: string
  importBatchId?: string
  createdAt: string
}

/**
 * A soft-deleted transaction, held in a separate `v2_trash` collection so it can never leak into
 * balances or any derived calc. Kept for 3 days (TRASH_RETENTION_DAYS) then auto-purged client-side;
 * can be restored (moved back to the ledger) or permanently deleted before then.
 */
export interface TrashedTransaction extends Transaction {
  /** ISO datetime the row was moved to trash. */
  deletedAt: string
}
