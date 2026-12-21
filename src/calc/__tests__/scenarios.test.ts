import { describe, it, expect } from 'vitest'
import { Account, AccountType, Transaction, TxKind } from '../../types'
import {
  balance,
  netWorth,
  totalSpending,
  spendingByCategory,
  reconcileAdjustment,
  cashFlow,
  netWorthAsOf,
  accountsMissingTx,
  balanceByCounterparty,
  peopleBalances,
  incomeSplit,
  spendingBySubcategory,
} from '../balances'

// ---- tiny factories so tests read like the spec scenarios ----
let seq = 0
const acc = (type: AccountType, openingBalance: number, over: Partial<Account> = {}): Account => ({
  id: over.id ?? `acc${++seq}`,
  name: over.name ?? type,
  type,
  openingBalance,
  openingDate: over.openingDate ?? '2026-01-01',
  ...over,
})
const tx = (kind: TxKind, amount: number, over: Partial<Transaction> = {}): Transaction => ({
  id: over.id ?? `tx${++seq}`,
  date: over.date ?? '2026-06-15',
  kind,
  description: over.description ?? kind,
  amount,
  createdAt: over.createdAt ?? '2026-06-15',
  ...over,
})

describe('§11 accuracy scenarios — the honest-picture contract', () => {
  it('1: expense $50 on checking → −50, counted as spending once', () => {
    const checking = acc('checking', 1000)
    const txs = [tx('expense', 50, { accountId: checking.id, category: 'Food' })]
    expect(balance(checking, txs)).toBe(950)
    expect(spendingByCategory(txs)).toEqual({ Food: 50 })
    expect(totalSpending(txs)).toBe(50)
  })

  it('2: income $3000 on checking → +3000', () => {
    const checking = acc('checking', 1000)
    const txs = [tx('income', 3000, { accountId: checking.id, category: 'Income' })]
    expect(balance(checking, txs)).toBe(4000)
  })

  it('3: transfer $200 checking→savings → −200 / +200, NOT spending', () => {
    const checking = acc('checking', 1000)
    const savings = acc('savings', 1000)
    const txs = [tx('transfer', 200, { fromAccountId: checking.id, toAccountId: savings.id })]
    expect(balance(checking, txs)).toBe(800)
    expect(balance(savings, txs)).toBe(1200)
    expect(totalSpending(txs)).toBe(0)
    expect(spendingByCategory(txs)).toEqual({})
  })

  it('4: credit-card purchase $80 → owed +80, counted as spending once', () => {
    const visa = acc('credit_card', 0)
    const txs = [tx('expense', 80, { accountId: visa.id, category: 'Shopping' })]
    expect(balance(visa, txs)).toBe(80) // owed went up
    expect(spendingByCategory(txs)).toEqual({ Shopping: 80 })
  })

  it('5: pay Visa bill $80 from checking (transfer) → NOT spending, net worth unchanged', () => {
    const checking = acc('checking', 1000)
    const visa = acc('credit_card', 80) // owes 80
    const before = netWorth([checking, visa], [])
    const txs = [tx('transfer', 80, { fromAccountId: checking.id, toAccountId: visa.id })]
    expect(balance(checking, txs)).toBe(920)
    expect(balance(visa, txs)).toBe(0) // paid off
    expect(totalSpending(txs)).toBe(0)
    expect(netWorth([checking, visa], txs)).toBe(before) // payment moves money, doesn't change net worth
  })

  it('6: refund $20 on a Visa purchase → owed −20, net spending reduced by 20', () => {
    const visa = acc('credit_card', 0)
    const txs = [
      tx('expense', 80, { accountId: visa.id, category: 'Shopping' }),
      tx('income', 20, { accountId: visa.id, category: 'Shopping', description: 'refund' }),
    ]
    expect(balance(visa, txs)).toBe(60) // 80 owed − 20 refund
    expect(spendingByCategory(txs)).toEqual({ Shopping: 60 }) // net
  })

  it('7: delete/edit → derived balance recomputes, stale balance impossible', () => {
    const checking = acc('checking', 1000)
    const t = tx('expense', 100, { accountId: checking.id, category: 'Food' })
    expect(balance(checking, [t])).toBe(900)
    expect(balance(checking, [])).toBe(1000) // "deleting" the tx just removes it from the list
  })

  it('8: Zelle $50 to a friend (default) → expense, counted as spending', () => {
    const checking = acc('checking', 1000)
    const txs = [tx('expense', 50, { accountId: checking.id, category: 'Friends', counterparty: 'Alex' })]
    expect(balance(checking, txs)).toBe(950)
    expect(totalSpending(txs)).toBe(50)
  })

  it('9: Zelle $50 marked as a loan → transfer to receivable, NOT spending, net worth unchanged', () => {
    const checking = acc('checking', 1000)
    const alex = acc('receivable', 0, { name: 'Owed by Alex' })
    const before = netWorth([checking, alex], [])
    const txs = [tx('transfer', 50, { fromAccountId: checking.id, toAccountId: alex.id, counterparty: 'Alex' })]
    expect(balance(checking, txs)).toBe(950)
    expect(balance(alex, txs)).toBe(50) // receivable is an asset you now hold
    expect(totalSpending(txs)).toBe(0)
    expect(netWorth([checking, alex], txs)).toBe(before)
  })

  it('10: friend repays the $50 loan → receivable back to 0, checking restored', () => {
    const checking = acc('checking', 950)
    const alex = acc('receivable', 50, { name: 'Owed by Alex' })
    const txs = [tx('transfer', 50, { fromAccountId: alex.id, toAccountId: checking.id, counterparty: 'Alex' })]
    expect(balance(alex, txs)).toBe(0)
    expect(balance(checking, txs)).toBe(1000)
  })

  it('11: reconcile real balance $20 above derived → adjustment makes derived == reality', () => {
    const checking = acc('checking', 1000)
    const txs = [tx('expense', 30, { accountId: checking.id, category: 'Food' })]
    expect(balance(checking, txs, { postedOnly: true })).toBe(970)
    const adj = reconcileAdjustment(checking, txs, 990, { date: '2026-12-10', id: 'adj1' })
    expect(adj).not.toBeNull()
    expect(adj!.kind).toBe('income')
    expect(adj!.amount).toBe(20)
    expect(adj!.category).toBe('Reconciliation')
    expect(balance(checking, [...txs, adj!])).toBe(990) // derived now matches reality
  })

  it('12: pending tx → in current balance, excluded from reconcile comparison', () => {
    const checking = acc('checking', 1000)
    const txs = [tx('expense', 30, { accountId: checking.id, category: 'Food', pending: true })]
    expect(balance(checking, txs)).toBe(970) // current balance includes pending
    expect(balance(checking, txs, { postedOnly: true })).toBe(1000) // reconcile ignores pending
  })
})

describe('dashboard calc — cash flow & net-worth trend', () => {
  it('cashFlow: income − expense, transfers ignored', () => {
    const a = acc('checking', 0).id
    const b = acc('savings', 0).id
    const txs = [
      tx('income', 3000, { accountId: a, category: 'Income' }),
      tx('expense', 200, { accountId: a, category: 'Food' }),
      tx('expense', 55.5, { accountId: a, category: 'Transport' }),
      tx('transfer', 500, { fromAccountId: a, toAccountId: b }), // never counts
    ]
    expect(cashFlow(txs)).toEqual({ income: 3000, expense: 255.5, net: 2744.5 })
  })

  it('cashFlow: refund nets as income, so net saved rises', () => {
    const a = acc('checking', 0).id
    const txs = [
      tx('expense', 100, { accountId: a, category: 'Shopping' }),
      tx('income', 40, { accountId: a, category: 'Shopping' }), // refund
    ]
    expect(cashFlow(txs)).toEqual({ income: 40, expense: 100, net: -60 })
  })

  it('netWorthAsOf: excludes accounts not yet opened and later ledger', () => {
    const checking = acc('checking', 1000, { id: 'c', openingDate: '2026-01-01' })
    const card = acc('credit_card', 0, { id: 'cc', openingDate: '2026-07-01' })
    const accounts = [checking, card]
    const txs = [
      tx('expense', 100, { accountId: 'c', date: '2026-06-15', category: 'Food' }),
      tx('expense', 300, { accountId: 'cc', date: '2026-08-10', category: 'Shopping' }),
    ]
    // May: card not open yet, June expense not yet made → just opening 1000
    expect(netWorthAsOf(accounts, txs, '2026-05-31')).toBe(1000)
    // End of June: checking is 900, card still not open
    expect(netWorthAsOf(accounts, txs, '2026-06-30')).toBe(900)
    // End of August: checking 900, card owes 300 → 900 − 300 = 600
    expect(netWorthAsOf(accounts, txs, '2026-08-31')).toBe(600)
  })
})

describe('ISS-4 — guard against a tx dated before an account opening date', () => {
  it('flags the involved account whose openingDate is after the tx date (the silent-drop bug)', () => {
    const checking = acc('checking', 0, { id: 'c', openingDate: '2026-11-01' })
    const borrowed = acc('loan', 0, { id: 'b', openingDate: '2026-12-16' })
    // a transfer dated BEFORE Borrowed opened: its credit leg vanishes from the balance
    const t = tx('transfer', 1665.07, { fromAccountId: 'b', toAccountId: 'c', date: '2026-12-01' })
    expect(balance(borrowed, [t])).toBe(0) // dropped — exactly what ISS-4 warns about
    expect(accountsMissingTx(t, [checking, borrowed]).map(a => a.id)).toEqual(['b'])
  })

  it('returns none when every involved account opened on/before the tx date', () => {
    const checking = acc('checking', 0, { id: 'c', openingDate: '2026-01-01' })
    const savings = acc('savings', 0, { id: 's', openingDate: '2026-01-01' })
    const t = tx('transfer', 50, { fromAccountId: 'c', toAccountId: 's', date: '2026-06-15' })
    expect(accountsMissingTx(t, [checking, savings])).toEqual([])
  })

  it('checks the single account for an expense/income', () => {
    const card = acc('credit_card', 0, { id: 'cc', openingDate: '2026-12-01' })
    const tooEarly = tx('expense', 20, { accountId: 'cc', date: '2026-11-15', category: 'Food' })
    expect(accountsMissingTx(tooEarly, [card]).map(a => a.id)).toEqual(['cc'])
    const onOrAfter = tx('expense', 20, { accountId: 'cc', date: '2026-12-05', category: 'Food' })
    expect(accountsMissingTx(onOrAfter, [card])).toEqual([])
  })
})

describe('ISS-7 — incomeSplit (earned vs unearned)', () => {
  it('counts untagged income as earned', () => {
    const txs = [tx('income', 3000, { accountId: 'a' }), tx('expense', 100, { accountId: 'a' })]
    expect(incomeSplit(txs)).toEqual({ earned: 3000, unearned: 0 })
  })

  it('splits tagged unearned from earned (untagged → earned)', () => {
    const txs = [
      tx('income', 3000, { accountId: 'a', incomeType: 'earned' }),
      tx('income', 200, { accountId: 'a', incomeType: 'unearned' }),
      tx('income', 50, { accountId: 'a' }),
    ]
    expect(incomeSplit(txs)).toEqual({ earned: 3050, unearned: 200 })
  })

  it('ignores expenses and transfers', () => {
    const txs = [tx('expense', 100, { accountId: 'a' }), tx('transfer', 500, { fromAccountId: 'a', toAccountId: 'b' })]
    expect(incomeSplit(txs)).toEqual({ earned: 0, unearned: 0 })
  })
})

describe('ISS-9 — spendingBySubcategory', () => {
  it('splits a category by subcategory and nets refunds, bucketing blanks', () => {
    const txs = [
      tx('expense', 40, { accountId: 'a', category: 'Transport', subcategory: 'Gas' }),
      tx('expense', 20, { accountId: 'a', category: 'Transport', subcategory: 'Gas' }),
      tx('expense', 15, { accountId: 'a', category: 'Transport', subcategory: 'Parking' }),
      tx('expense', 10, { accountId: 'a', category: 'Transport' }), // no subcategory
      tx('income', 5, { accountId: 'a', category: 'Transport', subcategory: 'Gas' }), // refund
      tx('expense', 99, { accountId: 'a', category: 'Food & dining' }), // other category ignored
    ]
    expect(spendingBySubcategory(txs, 'Transport')).toEqual({ Gas: 55, Parking: 15, '(unlabeled)': 10 })
  })

  it('is case-insensitive on the category and empty for an unused one', () => {
    const txs = [tx('expense', 30, { accountId: 'a', category: 'Shopping', subcategory: 'Clothes' })]
    expect(spendingBySubcategory(txs, 'shopping')).toEqual({ Clothes: 30 })
    expect(spendingBySubcategory(txs, 'Travel')).toEqual({})
  })
})

describe('ISS-6 — per-counterparty breakdown of Borrowed/Lent', () => {
  it('splits a loan balance by counterparty (who you owe) and nets repayments', () => {
    const borrowed = acc('loan', 0, { id: 'b', openingDate: '2026-01-01' })
    const txs = [
      tx('transfer', 1000, { fromAccountId: 'b', toAccountId: 'c', counterparty: 'Acme Corp', date: '2026-02-01' }), // borrow
      tx('transfer', 200, { fromAccountId: 'b', toAccountId: 'c', counterparty: 'Mom', date: '2026-02-02' }),         // borrow
      tx('transfer', 400, { fromAccountId: 'c', toAccountId: 'b', counterparty: 'Acme Corp', date: '2026-03-01' }),  // repay
    ]
    expect(balanceByCounterparty(borrowed, txs)).toEqual([
      { counterparty: 'Acme Corp', amount: 600 }, // 1000 − 400, largest first
      { counterparty: 'Mom', amount: 200 },
    ])
    expect(balance(borrowed, txs)).toBe(800) // parts sum to the balance (opened at 0)
  })

  it('buckets a missing counterparty and drops settled (net-zero) people', () => {
    const borrowed = acc('loan', 0, { id: 'b' })
    const txs = [
      tx('transfer', 500, { fromAccountId: 'b', toAccountId: 'c', counterparty: 'Taylor', date: '2026-02-01' }),
      tx('transfer', 500, { fromAccountId: 'c', toAccountId: 'b', counterparty: 'Taylor', date: '2026-03-01' }), // settled → dropped
      tx('transfer', 50, { fromAccountId: 'b', toAccountId: 'c', date: '2026-02-05' }),                           // no counterparty
    ]
    expect(balanceByCounterparty(borrowed, txs)).toEqual([{ counterparty: '(unspecified)', amount: 50 }])
  })

  it('excludes legs dated before the account opened', () => {
    const borrowed = acc('loan', 0, { id: 'b', openingDate: '2026-02-01' })
    const txs = [tx('transfer', 100, { fromAccountId: 'b', toAccountId: 'c', counterparty: 'Early', date: '2026-01-15' })]
    expect(balanceByCounterparty(borrowed, txs)).toEqual([])
  })
})

describe('ISS-6 — settle-up (shared pool) account, not a loan', () => {
  it('money you send a roommate is a transfer that raises what they owe you to settle — never spending', () => {
    const checking = acc('checking', 1000, { id: 'c' })
    const shared = acc('settlement', 0, { id: 's', name: 'Settle-up' })
    const before = netWorth([checking, shared], [])
    // you front $600 of shared costs for Morgan
    const txs = [tx('transfer', 600, { fromAccountId: 'c', toAccountId: 's', counterparty: 'Morgan' })]
    expect(balance(checking, txs)).toBe(400)
    expect(balance(shared, txs)).toBe(600) // +600 = in your favor (he owes you to settle)
    expect(totalSpending(txs)).toBe(0)
    expect(cashFlow(txs)).toEqual({ income: 0, expense: 0, net: 0 }) // not income/expense
    expect(netWorth([checking, shared], txs)).toBe(before) // moving money, net worth unchanged
  })

  it('when he pays you back the pool nets to zero', () => {
    const checking = acc('checking', 400, { id: 'c' })
    const shared = acc('settlement', 0, { id: 's' })
    const txs = [
      tx('transfer', 600, { fromAccountId: 'c', toAccountId: 's', counterparty: 'Morgan', date: '2026-06-01' }),
      tx('transfer', 600, { fromAccountId: 's', toAccountId: 'c', counterparty: 'Morgan', date: '2026-06-20' }), // settle
    ]
    expect(balance(shared, txs)).toBe(0)
    expect(balance(checking, txs)).toBe(400)
    expect(balanceByCounterparty(shared, txs)).toEqual([]) // net-zero person drops off
  })

  it('a negative settle-up balance (you owe him) subtracts from net worth', () => {
    const checking = acc('checking', 1000, { id: 'c' })
    const shared = acc('settlement', 0, { id: 's' })
    // he fronts $300 for you: money arrives to your checking, pool goes negative
    const txs = [tx('transfer', 300, { fromAccountId: 's', toAccountId: 'c', counterparty: 'Morgan' })]
    expect(balance(checking, txs)).toBe(1300)
    expect(balance(shared, txs)).toBe(-300) // you owe $300 to settle
    expect(netWorth([checking, shared], txs)).toBe(1000) // 1300 − 300; a settle-up is net-worth neutral
  })

  it('breaks the pool down per person like Lent/Borrowed', () => {
    const shared = acc('settlement', 0, { id: 's', openingDate: '2026-01-01' })
    const txs = [
      tx('transfer', 750, { fromAccountId: 'c', toAccountId: 's', counterparty: 'Morgan', date: '2026-02-01' }),
      tx('transfer', 100, { fromAccountId: 's', toAccountId: 'c', counterparty: 'Alex', date: '2026-02-02' }), // you owe Alex
    ]
    expect(balanceByCounterparty(shared, txs)).toEqual([
      { counterparty: 'Morgan', amount: 750 },  // owes you to settle
      { counterparty: 'Alex', amount: -100 },   // you owe
    ])
    expect(balance(shared, txs)).toBe(650)
  })
})

describe('ISS-6 rollup — peopleBalances across accounts', () => {
  it('rolls each person up; positive = they owe you, negative = you owe them', () => {
    const borrowed = acc('loan', 0, { id: 'b', openingDate: '2026-01-01' })
    const lent = acc('receivable', 0, { id: 'l', openingDate: '2026-01-01' })
    const shared = acc('settlement', 0, { id: 's', openingDate: '2026-01-01' })
    const txs = [
      tx('transfer', 1665, { fromAccountId: 'b', toAccountId: 'chk', counterparty: 'Acme Corp', date: '2026-02-01' }), // you borrowed
      tx('transfer', 600, { fromAccountId: 'chk', toAccountId: 's', counterparty: 'Jordan Lee', date: '2026-02-02' }), // you fronted shared cost
      tx('transfer', 200, { fromAccountId: 'chk', toAccountId: 'l', counterparty: 'Riley Quinn', date: '2026-02-03' }),// you lent
    ]
    expect(peopleBalances([borrowed, lent, shared], txs)).toEqual([
      { counterparty: 'Acme Corp', amount: -1665 },  // you owe
      { counterparty: 'Jordan Lee', amount: 600 },    // owes you
      { counterparty: 'Riley Quinn', amount: 200 },   // owes you
    ])
  })

  it('nets one person across a loan + a receivable, drops net-zero, unspecified and archived', () => {
    const borrowed = acc('loan', 0, { id: 'b', openingDate: '2026-01-01' })
    const lent = acc('receivable', 0, { id: 'l', openingDate: '2026-01-01' })
    const archivedShared = acc('settlement', 0, { id: 's', openingDate: '2026-01-01', archived: true })
    const txs = [
      tx('transfer', 500, { fromAccountId: 'b', toAccountId: 'chk', counterparty: 'Sam', date: '2026-02-01' }), // you owe Sam 500
      tx('transfer', 500, { fromAccountId: 'chk', toAccountId: 'l', counterparty: 'Sam', date: '2026-02-02' }), // Sam owes you 500 → nets 0
      tx('transfer', 80, { fromAccountId: 'chk', toAccountId: 'l', date: '2026-02-03' }),                        // no counterparty → dropped
      tx('transfer', 999, { fromAccountId: 'chk', toAccountId: 's', counterparty: 'Ghost', date: '2026-02-04' }), // archived account → ignored
    ]
    expect(peopleBalances([borrowed, lent, archivedShared], txs)).toEqual([])
  })

  it('ignores non-people accounts (checking/card) even if a leg carries a counterparty', () => {
    const checking = acc('checking', 1000, { id: 'chk', openingDate: '2026-01-01' })
    const txs = [tx('expense', 40, { accountId: 'chk', counterparty: 'Barista', date: '2026-02-01' })]
    expect(peopleBalances([checking], txs)).toEqual([])
  })
})
