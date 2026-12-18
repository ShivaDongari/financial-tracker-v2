// ISS-10: detect likely recurring bills from the expense ledger, so the user can confirm
// them into RecurringBill rules instead of hand-entering each one. Pure — no storage, no UI.
import { RecurringBill, Transaction } from '../types'

export interface RecurringCandidate {
  key: string          // merchant signature (also the suggested matchText)
  name: string         // human-ish suggested name
  matchText: string    // substring to match in descriptions
  accountId: string    // most common account
  amount: number       // median amount
  dayOfMonth: number   // median day-of-month
  category?: string    // most common category, if any
  count: number        // number of matching transactions
  months: number       // distinct calendar months it appeared in
  lastDate: string
}

// Payment-processor / generic prefixes that are NOT the merchant — skip them when picking
// the signature token (e.g. "WEB", "POS", "SQ *", "TST*", "ACH").
const PREFIX_STOPWORDS = new Set([
  'web', 'pos', 'sq', 'tst', 'ach', 'pmt', 'dir', 'dep', 'the', 'payment', 'recurring',
  'autopay', 'bill', 'online', 'mobile', 'ppd', 'ide', 'des', 'debit', 'card', 'purchase', 'ckcd',
])

/** First meaningful merchant token (≥3 letters, not a generic prefix), lowercased. '' if none. */
export function merchantSig(description: string): string {
  const tokens = (description ?? '').toLowerCase().split(/[^a-z]+/).filter(t => t.length >= 3 && !PREFIX_STOPWORDS.has(t))
  return tokens[0] ?? ''
}

const median = (nums: number[]): number => {
  const s = [...nums].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function mode<T>(items: T[]): T {
  const counts = new Map<T, number>()
  let best = items[0]
  let bestN = 0
  for (const it of items) {
    const n = (counts.get(it) ?? 0) + 1
    counts.set(it, n)
    if (n > bestN) { bestN = n; best = it }
  }
  return best
}

const titleCase = (s: string): string => s.replace(/\b\w/g, c => c.toUpperCase())

/**
 * Candidate recurring bills: expense merchants that appeared in ≥ `minMonths` distinct months
 * with reasonably consistent amounts (or a strong ≥3-month signal). Already-covered merchants
 * (an existing bill whose matchText is contained in the signature) are excluded. Sorted by how
 * many months it recurs, then frequency.
 */
export function detectRecurring(
  txs: Transaction[],
  bills: RecurringBill[],
  opts: { minMonths?: number } = {},
): RecurringCandidate[] {
  const minMonths = opts.minMonths ?? 2
  const groups = new Map<string, Transaction[]>()
  for (const t of txs) {
    if (t.kind !== 'expense' || !t.accountId) continue
    const k = merchantSig(t.description ?? '')
    if (!k) continue
    const arr = groups.get(k)
    if (arr) arr.push(t)
    else groups.set(k, [t])
  }

  const billMatch = bills
    .map(b => b.matchText.trim().toLowerCase())
    .filter(Boolean)

  const out: RecurringCandidate[] = []
  for (const [key, group] of groups) {
    const months = new Set(group.map(t => t.date.slice(0, 7)))
    if (months.size < minMonths) continue
    // already covered by an existing bill rule?
    if (billMatch.some(mt => key.includes(mt) || mt.includes(key))) continue

    const amounts = group.map(t => t.amount)
    const min = Math.min(...amounts)
    const max = Math.max(...amounts)
    const consistent = max <= min * 1.6          // subscription / steady utility
    if (!consistent && months.size < 3) continue  // too variable to call a bill yet

    const days = group.map(t => Number(t.date.slice(8, 10)))
    const cats = group.map(t => t.category).filter(Boolean) as string[]
    out.push({
      key,
      name: titleCase(key),
      matchText: key,
      accountId: mode(group.map(t => t.accountId as string)),
      amount: Math.round(median(amounts) * 100) / 100,
      dayOfMonth: Math.round(median(days)),
      category: cats.length ? mode(cats) : undefined,
      count: group.length,
      months: months.size,
      lastDate: group.reduce((m, t) => (t.date > m ? t.date : m), group[0].date),
    })
  }

  return out.sort((a, b) => b.months - a.months || b.count - a.count || a.name.localeCompare(b.name))
}
