import { AccountType } from '../types'
import { isDebt } from '../calc/balances'

export const ACCOUNT_TYPES: AccountType[] = [
  'checking', 'savings', 'cash', 'investment', 'credit_card', 'loan', 'receivable',
]

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  checking: 'Checking',
  savings: 'Savings',
  cash: 'Cash',
  investment: 'Investment',
  credit_card: 'Credit card',
  loan: 'Loan',
  receivable: 'Receivable (owed to you)',
}

export const isCard = (t: AccountType) => t === 'credit_card'
export { isDebt }
