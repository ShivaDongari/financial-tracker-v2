// Tier 1 of category resolution: learn from the user's OWN past categorizations.
//
// The ledger IS the memory — no separate store. We group categorized expenses AND income by a
// normalized merchant key and, when a merchant's history is UNANIMOUS (every past
// occurrence got the same category) and we've seen it enough times, we trust that
// category over the bank's coarser label on the next import.
//
// Why unanimity: it distinguishes single-purpose merchants (Anthropic is always
// Subscriptions → beats the bank's "Merchandise") from multi-purpose ones (Walmart is
// sometimes Groceries, sometimes fuel/Vehicle → mixed history → we step aside and let the
// bank's per-charge label decide). It's self-healing: the first correction that disagrees
// makes the merchant mixed, so learning backs off to the bank automatically — no lists.
//
// Expense and income are learned SEPARATELY (the index is keyed by kind): a merchant that is
// both a purchase and, occasionally, a refund keeps two independent histories, so its refunds
// never tip its purchases into "mixed" and vice-versa.

import { Transaction } from '../types'

/** The transaction kinds we learn from (transfers carry no category). */
type LearnedKind = 'expense' | 'income'

/** A merchant's learned home, derived from the user's own history. */
export interface LearnedCategory {
  category: string
  /** Carried only when the merchant's subcategory was also unanimous across its history. */
  subcategory?: string
}

/** How many past occurrences a merchant needs before we trust its (unanimous) category.
 *  2 keeps a single stray categorization from overriding the bank on the next, different charge. */
export const MIN_OCCURRENCES = 2

/**
 * Normalize a transaction description to a stable merchant key: lowercase, drop a card-processor
 * prefix ("SQ *", "TST* ", "PP*"), and strip everything but letters and spaces (so store numbers,
 * order ids, "#1234", dots and "*" fall away). Alpha words are KEPT, so "MARIANO S FUEL 9506" and
 * "MARIANO S 102" stay distinct keys — the fuel pump and the grocery aisle learn separately.
 */
export function merchantKey(description: string): string {
  return (description ?? '')
    .toLowerCase()
    .replace(/^[a-z]{2,6}\s*\*\s*/, ' ') // processor prefix: "sq *coffee", "tst* diner", "pp*store"
    .replace(/[^a-z\s]+/g, ' ')          // drop digits / # / * / . etc. (keeps letters + spaces)
    .replace(/\s+/g, ' ')
    .trim()
}

/** Compose the index key from a transaction kind and a merchant key, so a merchant's expense and
 *  income histories are learned independently. */
function indexKey(kind: LearnedKind, mkey: string): string {
  return `${kind}\u0000${mkey}`
}

/**
 * Build the merchant→category index from the ledger. Expenses and income with a category count
 * (those are the kinds the importer can assign a category to); transfers are skipped. Each kind is
 * indexed under its own key, so a merchant's purchases and refunds don't contaminate each other. A
 * (kind, merchant) is indexed only when its history is unanimous and has at least MIN_OCCURRENCES
 * occurrences. Subcategory is carried only when every one of those occurrences used the same one.
 */
export function buildMerchantIndex(transactions: Transaction[]): Map<string, LearnedCategory> {
  interface Group { cats: Map<string, number>; subs: Map<string, number>; total: number; withSub: number }
  const groups = new Map<string, Group>()

  for (const t of transactions) {
    if (t.kind !== 'expense' && t.kind !== 'income') continue
    const category = (t.category ?? '').trim()
    if (!category) continue
    const mkey = merchantKey(t.description ?? '')
    if (!mkey) continue
    const key = indexKey(t.kind, mkey)
    let g = groups.get(key)
    if (!g) { g = { cats: new Map(), subs: new Map(), total: 0, withSub: 0 }; groups.set(key, g) }
    g.total++
    g.cats.set(category, (g.cats.get(category) ?? 0) + 1)
    const sub = (t.subcategory ?? '').trim()
    if (sub) { g.withSub++; g.subs.set(sub, (g.subs.get(sub) ?? 0) + 1) }
  }

  const index = new Map<string, LearnedCategory>()
  for (const [key, g] of groups) {
    if (g.total < MIN_OCCURRENCES) continue
    if (g.cats.size !== 1) continue // not unanimous → multi-purpose → defer to the bank label
    const category = [...g.cats.keys()][0]
    // Subcategory only if EVERY occurrence shared the same one.
    let subcategory: string | undefined
    if (g.subs.size === 1 && g.withSub === g.total) subcategory = [...g.subs.keys()][0]
    index.set(key, subcategory ? { category, subcategory } : { category })
  }
  return index
}

/** Look up a description's learned category for a given kind, if its merchant is in the index.
 *  `kind` defaults to 'expense' so existing expense-only callers are unchanged. */
export function learnedCategory(
  description: string, index?: Map<string, LearnedCategory>, kind: LearnedKind = 'expense',
): LearnedCategory | undefined {
  if (!index) return undefined
  const mkey = merchantKey(description)
  return mkey ? index.get(indexKey(kind, mkey)) : undefined
}
