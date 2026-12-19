// ISS-22 — "why is this number what it is?" Pure breakdowns of the two derived headline
// figures: net worth (which accounts feed it) and one account's balance (the opening anchor
// plus every ledger leg, running to the total). An audit view — exposes a bad anchor or a
// mis-signed leg. NO storage, NO UI. Mirrors netWorth()/balance() exactly.

import { Account, Transaction } from '../types'
import { balance, isDebt, txEffectOnAccount, round } from './balances'

export interface NwContribution {
  account: Account
  balance: number
  side: 'asset' | 'debt'
  /** Contribution to net worth: an asset adds its balance, a debt subtracts it. */
  signed: number
}

export interface NetWorthBreakdown {
  contributions: NwContribution[]
  assetTotal: number
  debtTotal: number
  net: number
}

/**
 * Every account's contribution to net worth, assets first (largest balance first) then debts.
 * Assets (incl. receivables & settle-up pools) add their balance; debts subtract theirs — the
 * same split netWorth() uses, so assetTotal − debtTotal === netWorth(). Archived accounts drop.
 */
export function netWorthBreakdown(accounts: Account[], txs: Transaction[]): NetWorthBreakdown {
  const contributions: NwContribution[] = []
  let assetTotal = 0
  let debtTotal = 0
  for (const a of accounts) {
    if (a.archived) continue
    const b = balance(a, txs)
    if (isDebt(a.type)) {
      debtTotal += b
      contributions.push({ account: a, balance: b, side: 'debt', signed: -b })
    } else {
      assetTotal += b
      contributions.push({ account: a, balance: b, side: 'asset', signed: b })
    }
  }
  contributions.sort((x, y) => (x.side !== y.side ? (x.side === 'asset' ? -1 : 1) : y.balance - x.balance))
  return {
    contributions,
    assetTotal: round(assetTotal),
    debtTotal: round(debtTotal),
    net: round(assetTotal - debtTotal),
  }
}

export interface LedgerRow {
  id: string
  date: string
  label: string
  /** Signed change this leg applies to the account's balance. */
  effect: number
  /** Running balance after this row (opening + legs so far). 0 for dropped rows (not counted). */
  running: number
  txId?: string
}

export interface AccountLedger {
  openingBalance: number
  openingDate: string
  /** Legs dated ≥ the anchor, in date order, with the running balance after each. */
  rows: LedgerRow[]
  /** Legs dated BEFORE the anchor that WOULD move this account — silently excluded (ISS-4). */
  dropped: LedgerRow[]
  /** Final derived balance; equals balance(account, txs). */
  balance: number
}

/**
 * The ledger behind one account's derived balance: the opening anchor, then each affecting leg
 * in date order with its signed effect and the running total. Legs dated before the anchor are
 * separated into `dropped` (they don't count — that's the silent-balance-error smell).
 */
export function accountLedger(account: Account, txs: Transaction[]): AccountLedger {
  const label = (t: Transaction) => t.description?.trim() || t.category || t.kind
  const affecting = txs
    .map(t => ({ t, e: txEffectOnAccount(t, account) }))
    .filter(x => x.e !== 0)
    .sort((a, b) =>
      a.t.date < b.t.date ? -1 : a.t.date > b.t.date ? 1 :
      a.t.createdAt < b.t.createdAt ? -1 : a.t.createdAt > b.t.createdAt ? 1 : 0)

  const rows: LedgerRow[] = []
  const dropped: LedgerRow[] = []
  let running = account.openingBalance
  for (const { t, e } of affecting) {
    if (t.date < account.openingDate) {
      dropped.push({ id: t.id, date: t.date, label: label(t), effect: e, running: 0, txId: t.id })
      continue
    }
    running = round(running + e)
    rows.push({ id: t.id, date: t.date, label: label(t), effect: e, running, txId: t.id })
  }
  return {
    openingBalance: round(account.openingBalance),
    openingDate: account.openingDate,
    rows,
    dropped,
    balance: round(running),
  }
}
