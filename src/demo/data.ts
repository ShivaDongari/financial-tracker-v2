// Made-up data for demo mode. Everything is dated relative to `today`, so the demo never looks
// stale, and a fixed seed per month means the same day always gives the same numbers.

import { Account, RecurringBill, Transaction } from '../types'
import { addMonth, lastNMonths, monthEnd, monthOf } from '../lib/format'
import { clampDayISO } from '../calc/dues'

const MONTHS = 7
const STATEMENT_DAY = 18
const DUE_DAY = 14

/** Small seeded random generator (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const cents = (n: number) => Math.round(n * 100) / 100

// places, category, subcategory, lowest, highest, times a month, card.
// Only two places are visited every month. The others take turns, so the Bills page doesn't
// mistake every shop for a recurring charge.
const SPENDING: [string[], string, string, number, number, number, string][] = [
  [['Greenleaf Market'], 'Groceries', 'Supermarket', 38, 96, 5, 'cashback'],
  [['Bluebird Coffee'], 'Food & dining', 'Coffee & cafés', 4, 9, 6, 'rewards'],
  [['Noodle House', 'Taco Garden', 'Little Lisbon', 'Saffron Kitchen', 'Harbor Grill', 'Pizza Cellar', 'Juniper Diner'], 'Food & dining', 'Restaurants', 18, 54, 3, 'rewards'],
  [['Hilltop Fuel', 'Lakeview Gas', 'Junction Fuel', 'Pinewood Gas', 'Crossroads Fuel', 'Summit Gas', 'Valley Fuel'], 'Vehicle', 'Fuel / Gas', 29, 46, 2, 'cashback'],
  [['Oak & Thread', 'Fern Clothing', 'Denim Yard', 'Wool Studio', 'Canvas Shoes', 'Linen Room', 'Button Shop'], 'Shopping', 'Clothing', 28, 110, 1, 'rewards'],
  [['Homeware Hall', 'Garden Shed', 'Lamp Gallery', 'Kitchen Corner', 'Paper Lantern', 'Basket Store', 'Tool Chest'], 'Shopping', 'Household & general', 14, 70, 1, 'cashback'],
  [['Parkside Pharmacy', 'Elm Pharmacy', 'Wellness Pharmacy', 'Beacon Pharmacy', 'Clover Pharmacy', 'Harvest Pharmacy', 'Mercer Pharmacy'], 'Health', 'Pharmacy', 9, 32, 1, 'cashback'],
  [['Riverside Cinema', 'Comedy Loft', 'Science Museum', 'Jazz Basement', 'Bowling Alley', 'Art Fair', 'Mini Golf'], 'Entertainment', 'Movies / Events', 14, 36, 1, 'rewards'],
]

// name, text to match, account, amount, day, category, varies
const BILLS: [string, string, string, number, number, string, boolean][] = [
  ['Rent', 'Maple Court Rent', 'checking', 1450, 1, 'Housing', false],
  ['Gym', 'Northside Gym', 'rewards', 32, 5, 'Health', false],
  ['Streaming', 'StreamBox', 'rewards', 15.49, 8, 'Subscriptions', false],
  ['Electricity', 'City Power', 'checking', 84, 12, 'Utilities', true],
  ['Internet', 'FiberLink', 'checking', 60, 20, 'Utilities', false],
  ['Phone', 'Hello Mobile', 'cashback', 45, 24, 'Utilities', false],
]

export interface DemoData {
  accounts: Account[]
  transactions: Transaction[]
  recurring: RecurringBill[]
}

export function buildDemoData(today: string): DemoData {
  const months = lastNMonths(MONTHS, monthOf(today))
  const openingDate = `${months[0]}-01`

  const accounts: Account[] = [
    { id: 'checking', name: 'Everyday Checking', type: 'checking', institution: 'Example Bank', openingBalance: 3200, openingDate },
    { id: 'savings', name: 'Emergency Savings', type: 'savings', institution: 'Example Bank', openingBalance: 8400, openingDate },
    { id: 'invest', name: 'Index Fund', type: 'investment', institution: 'Example Invest', openingBalance: 5600, openingDate },
    { id: 'rewards', name: 'Travel Rewards', type: 'credit_card', institution: 'Example Bank', openingBalance: 0, openingDate, creditLimit: 3000, statementDay: STATEMENT_DAY, dueDay: DUE_DAY },
    { id: 'cashback', name: 'Cash Back', type: 'credit_card', institution: 'Sample Union', openingBalance: 0, openingDate, creditLimit: 2000, statementDay: STATEMENT_DAY, dueDay: DUE_DAY },
    { id: 'roommate', name: 'Shared with Sam', type: 'settlement', openingBalance: 0, openingDate },
  ]

  const txs: Transaction[] = []
  const add = (date: string, tx: Omit<Transaction, 'id' | 'date' | 'createdAt'>) => {
    if (date > today) return
    txs.push({ ...tx, id: `demo-${txs.length + 1}`, date, createdAt: `${date}T12:00:00.000Z` })
  }

  months.forEach((ym, monthIndex) => {
    const rand = seeded(Number(ym.replace('-', '')))
    const between = (lo: number, hi: number) => cents(lo + rand() * (hi - lo))
    const day = (d: number) => clampDayISO(ym, d)
    const lastDay = Number(monthEnd(ym).slice(8))

    for (const d of [1, 15]) {
      add(day(d), { kind: 'income', description: 'Brightside Studio Payroll', amount: 2150, accountId: 'checking', category: 'Income', subcategory: 'Salary / Payroll', incomeType: 'earned' })
    }
    add(day(28), { kind: 'income', description: 'Savings interest', amount: between(24, 31), accountId: 'savings', category: 'Income', subcategory: 'Dividends / interest', incomeType: 'unearned' })

    for (const [, matchText, accountId, amount, dom, category, varies] of BILLS) {
      add(day(dom), { kind: 'expense', description: matchText, amount: varies ? between(amount * 0.9, amount * 1.12) : amount, accountId, category })
    }
    for (const [places, category, subcategory, lo, hi, times, accountId] of SPENDING) {
      // Counted from the newest month, so the current month always has the same places.
      const description = places[(months.length - 1 - monthIndex) % places.length]
      for (let i = 0; i < times; i++) {
        const amount = between(lo, hi)
        add(day(1 + Math.floor(rand() * lastDay)), { kind: 'expense', description, amount, accountId, category, subcategory })
      }
    }

    add(day(2), { kind: 'transfer', description: 'Monthly savings', amount: 400, fromAccountId: 'checking', toAccountId: 'savings' })
    add(day(3), { kind: 'transfer', description: 'Index fund deposit', amount: 250, fromAccountId: 'checking', toAccountId: 'invest' })
    add(day(6), { kind: 'transfer', description: 'Utilities paid for Sam', amount: 72, fromAccountId: 'checking', toAccountId: 'roommate', counterparty: 'Sam' })
    if (ym !== monthOf(today)) {
      add(day(21), { kind: 'transfer', description: 'Sam paid back', amount: 60, fromAccountId: 'roommate', toAccountId: 'checking', counterparty: 'Sam' })
    }
    // A subscription with no bill rule yet, for the Bills page to detect.
    add(day(9), { kind: 'expense', description: 'CloudBox Storage', amount: 2.99, accountId: 'rewards', category: 'Subscriptions' })
  })

  // Pay each card's last statement in full on its due date.
  for (const ym of months.slice(1)) {
    const close = clampDayISO(addMonth(ym, -1), STATEMENT_DAY)
    const prevClose = clampDayISO(addMonth(ym, -2), STATEMENT_DAY)
    for (const card of ['rewards', 'cashback']) {
      const statement = cents(txs
        .filter(t => t.kind === 'expense' && t.accountId === card && t.date > prevClose && t.date <= close)
        .reduce((sum, t) => sum + t.amount, 0))
      const name = card === 'rewards' ? 'Travel Rewards' : 'Cash Back'
      if (statement > 0) add(clampDayISO(ym, DUE_DAY), { kind: 'transfer', description: `Payment to ${name}`, amount: statement, fromAccountId: 'checking', toAccountId: card })
    }
  }

  // One row with no category, so the "Needs attention" panel has something to show.
  add(today, { kind: 'expense', description: 'Market stall', amount: 12.5, accountId: 'checking' })

  const recurring: RecurringBill[] = BILLS.map(([name, matchText, accountId, amount, dayOfMonth, category]) => ({
    id: `bill-${name.toLowerCase()}`, name, matchText, accountId, amount, dayOfMonth, category, active: true, createdAt: `${openingDate}T12:00:00.000Z`,
  }))

  return { accounts, transactions: txs, recurring }
}
