// Tier 1 of category resolution: learn from the user's OWN past categorizations.
//
// The ledger IS the memory — no separate store. We group categorized expenses by a
// normalized merchant key and, when a merchant's history is UNANIMOUS (every past
// occurrence got the same category) and we've seen it enough times, we trust that
// category over the bank's coarser label on the next import.
//
// Why unanimity: it distinguishes single-purpose merchants (Anthropic is always
// Subscriptions → beats the bank's "Merchandise") from multi-purpose ones (Walmart is
// sometimes Groceries, sometimes fuel/Vehicle → mixed history → we step aside and let the
// bank's per-charge label decide). It's self-healing: the first correction that disagrees
// makes the merchant mixed, so learning backs off to the bank automatically — no lists.

import { Transaction } from '../types'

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

/**
 * Build the merchant→category index from the ledger. Only expenses with a category count (that's
 * the only kind the importer assigns a category to). A merchant is indexed only when its history is
 * unanimous and has at least MIN_OCCURRENCES occurrences. Subcategory is carried only when every
 * one of those occurrences used the same subcategory.
 */
export function buildMerchantIndex(transactions: Transaction[]): Map<string, LearnedCategory> {
  interface Group { cats: Map<string, number>; subs: Map<string, number>; total: number; withSub: number }
  const groups = new Map<string, Group>()

  for (const t of transactions) {
    if (t.kind !== 'expense') continue
    const category = (t.category ?? '').trim()
    if (!category) continue
    const key = merchantKey(t.description ?? '')
    if (!key) continue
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

/** Look up a description's learned category, if its merchant is in the index. */
export function learnedCategory(
  description: string, index?: Map<string, LearnedCategory>,
): LearnedCategory | undefined {
  if (!index) return undefined
  const key = merchantKey(description)
  return key ? index.get(key) : undefined
}
