import { AccountType } from '../types'
import { isDebt } from '../calc/balances'

export const ACCOUNT_TYPES: AccountType[] = [
  'checking', 'savings', 'cash', 'investment', 'credit_card', 'loan', 'receivable', 'settlement',
]

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  checking: 'Checking',
  savings: 'Savings',
  cash: 'Cash',
  investment: 'Investment',
  credit_card: 'Credit card',
  loan: 'Loan',
  receivable: 'Receivable (owed to you)',
  settlement: 'Shared / Settle-up',
}

export const isCard = (t: AccountType) => t === 'credit_card'
/** ISS-6: a shared/settle-up pool — a neutral net balance with a person, not a loan. */
export const isSettlement = (t: AccountType) => t === 'settlement'
/** Accounts whose balance is a per-person net you break down by counterparty. */
export const hasPeopleBreakdown = (t: AccountType) =>
  t === 'loan' || t === 'receivable' || t === 'settlement'
export { isDebt }
