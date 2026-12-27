// Canonical categories for Phase 2b. Spending categories drive the "where your money
// went" breakdown; income categories (Income, Refund) are not shown as spending.
// Users can still type a custom category — it gets a stable color from the hash fallback.

import { CustomCategory } from '../types'

export interface Category {
  name: string
  color: string
  icon: string
  kind: 'spending' | 'income'
}

// Vivid "neobank" palette — brighter, well-separated hues so the donut, stickers
// and category bars pop. Tints drive the sticker badges (color + alpha background).
export const CATEGORIES: Category[] = [
  { name: 'Housing',        color: '#5b6ef0', icon: '🏠', kind: 'spending' },
  { name: 'Groceries',      color: '#22c58a', icon: '🛒', kind: 'spending' },
  { name: 'Food & dining',  color: '#fb7a4a', icon: '🍽️', kind: 'spending' },
  { name: 'Transport',      color: '#3f9bf0', icon: '🚆', kind: 'spending' },
  { name: 'Vehicle',        color: '#46b8c9', icon: '🚗', kind: 'spending' },
  { name: 'Shopping',       color: '#ec5f9a', icon: '🛍️', kind: 'spending' },
  { name: 'Utilities',      color: '#f5a623', icon: '💡', kind: 'spending' },
  { name: 'Subscriptions',  color: '#9a6cf0', icon: '🔁', kind: 'spending' },
  { name: 'Health',         color: '#f2575b', icon: '🩺', kind: 'spending' },
  { name: 'Personal care',  color: '#ec6fae', icon: '🧴', kind: 'spending' },
  { name: 'Entertainment',  color: '#f0b429', icon: '🎬', kind: 'spending' },
  { name: 'Travel',         color: '#2bbfd0', icon: '✈️', kind: 'spending' },
  { name: 'Education',      color: '#5b8def', icon: '📚', kind: 'spending' },
  { name: 'Gifts & Donations',   color: '#f2683f', icon: '🎁', kind: 'spending' },
  { name: 'Remittance',          color: '#15b8a6', icon: '🌐', kind: 'spending' },
  { name: 'Immigration & Legal', color: '#4f74d6', icon: '🛂', kind: 'spending' },
  { name: 'Taxes',          color: '#c0a93a', icon: '🧾', kind: 'spending' },
  { name: 'Fees & charges', color: '#b56fb0', icon: '💳', kind: 'spending' },
  { name: 'Cash & ATM',     color: '#3fb968', icon: '💵', kind: 'spending' },
  { name: 'Other',          color: '#96a2b4', icon: '•',  kind: 'spending' },
  { name: 'Income',         color: '#12b981', icon: '💰', kind: 'income' },
  { name: 'Refund',         color: '#17b6c4', icon: '↩️', kind: 'income' },
  { name: 'Promotion',      color: '#e5a81f', icon: '🏷️', kind: 'income' },
]

/**
 * Suggested subcategories per category (the agreed taxonomy — see local-notes/category-taxonomy.md).
 * These seed the subcategory dropdown; subcategories remain free-text, so a user can still type a
 * new one, and subcategories already used in the ledger are merged in alongside these.
 */
export const CATEGORY_SUBCATEGORIES: Record<string, string[]> = {
  'Housing': ['Rent', 'Home repairs & maintenance', 'Furnishings & supplies', 'Moving & storage', 'Property tax / HOA'],
  'Utilities': ['Internet / Cable', 'Electric', 'Gas (home)', 'Water / Sewer / Trash', 'Mobile / Phone'],
  'Groceries': ['Supermarket', 'Specialty / Indian grocery', 'Wholesale', 'Bakery / Butcher / Farmers market'],
  'Food & dining': ['Restaurants', 'Coffee & cafés', 'Fast food', 'Delivery', 'Bars & alcohol', 'Snacks / convenience'],
  'Vehicle': ['Fuel / Gas', 'Repairs & Maintenance', 'Insurance', 'Parking & Tolls', 'Registration / DMV'],
  'Transport': ['Public transit', 'Rideshare', 'Long-distance bus / train', 'Bike / scooter'],
  'Shopping': ['Clothing', 'Household & general', 'Electronics', 'Home improvement', 'Books', 'Beauty'],
  'Health': ['Pharmacy', 'Doctor / Medical', 'Dental', 'Vision', 'Fitness / Gym', 'Mental health', 'Health insurance'],
  'Personal care': ['Haircut / Salon', 'Toiletries', 'Spa / Grooming'],
  'Subscriptions': ['Software / AI', 'Professional', 'Streaming', 'News / media', 'Cloud storage / domains'],
  'Entertainment': ['Movies / Events', 'Games', 'Hobbies', 'Books / Music'],
  'Travel': ['Flights', 'Lodging', 'Local transport', 'Car rental', 'Visa / passport', 'Activities'],
  'Education': ['Tuition', 'Textbooks', 'Online courses', 'Exam / certification', 'Student fees'],
  'Pets': ['Food & supplies', 'Vet', 'Grooming / Boarding', 'Pet insurance'],
  'Gifts & Donations': ['Gifts', 'Charity', 'Religious / temple'],
  'Remittance': ['Family support', 'Transfer fees'],
  'Immigration & Legal': ['Visa / SEVIS fees', 'Attorney / legal', 'Notary / documents'],
  'Taxes': ['Tax payment', 'Tax prep'],
  'Fees & charges': ['Interest / APR', 'Loan fees', 'Bank / card fees', 'Foreign transaction fee', 'ATM / Late / Wire fee'],
  'Cash & ATM': ['ATM withdrawal', 'Cash'],
  'Income': ['Salary / Payroll', 'Freelance / side income', 'Dividends / interest', 'Transfers from friends', 'Gift received'],
  'Refund': ['Purchase refund', 'Rewards / cashback', 'Reimbursement', 'Chargeback', 'Tax refund'],
  'Promotion': ['Sign-up bonus', 'Cashback offer'],
}

/** The suggested subcategories for a category (case-insensitive); [] when none are defined. */
export function subcategoriesFor(category?: string): string[] {
  if (!category) return []
  const key = category.trim().toLowerCase()
  const match = Object.keys(CATEGORY_SUBCATEGORIES).find(k => k.toLowerCase() === key)
  return match ? CATEGORY_SUBCATEGORIES[match] : []
}

const BY_NAME = new Map(CATEGORIES.map(c => [c.name.toLowerCase(), c]))
const PALETTE = ['#5b6ef0', '#22c58a', '#3f9bf0', '#ec5f9a', '#f5a623', '#9a6cf0', '#2bbfd0', '#b56fb0', '#f0b429', '#fb7a4a']

export const CATEGORY_NAMES = CATEGORIES.map(c => c.name)
export const SPENDING_CATEGORIES = CATEGORIES.filter(c => c.kind === 'spending')

// ISS-17 Phase 2: user-defined category looks, kept in a module registry so categoryMeta()
// stays a plain (name) → look function. DataProvider refreshes this from Firestore.
let CUSTOM = new Map<string, CustomCategory>()
export function setCustomCategoryDefs(defs: CustomCategory[]): void {
  CUSTOM = new Map(defs.map(d => [d.name.toLowerCase(), d]))
}
export const getCustomCategoryDef = (name?: string): CustomCategory | undefined =>
  name ? CUSTOM.get(name.toLowerCase()) : undefined

export function categoryMeta(name?: string): { color: string; icon: string } {
  if (!name) return { color: 'var(--text3)', icon: '•' }
  const known = BY_NAME.get(name.toLowerCase())
  if (known) return { color: known.color, icon: known.icon }
  const custom = CUSTOM.get(name.toLowerCase())
  if (custom) return { color: custom.color, icon: custom.icon }
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return { color: PALETTE[h % PALETTE.length], icon: name[0]?.toUpperCase() ?? '•' }
}

/** A category's kind: preset's kind, else a custom def's kind, else 'spending'. */
export function categoryKind(name?: string): 'spending' | 'income' {
  if (!name) return 'spending'
  return BY_NAME.get(name.toLowerCase())?.kind ?? CUSTOM.get(name.toLowerCase())?.kind ?? 'spending'
}

/** Normalized key for matching category names (case- and whitespace-insensitive). */
export function categoryKey(name: string): string {
  return (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * ISS-24: snap a category to an EXISTING one (preset, user-defined, or a name the caller passes
 * in `extra` — e.g. categories already in use) matching case/whitespace-insensitively, so
 * "food & dining" is stored as "Food & dining" and near-duplicate buckets aren't created at entry.
 * Returns the trimmed input unchanged when nothing matches.
 */
export function canonicalCategoryName(name: string, extra: string[] = []): string {
  const trimmed = (name ?? '').trim()
  if (!trimmed) return trimmed
  const key = categoryKey(trimmed)
  const pool = [...CATEGORY_NAMES, ...[...CUSTOM.values()].map(c => c.name), ...extra]
  return pool.find(n => categoryKey(n) === key) ?? trimmed
}

/** Preset + user-defined categories of a kind, deduped by name — the always-available chips. */
export function definedCategories(kind: 'spending' | 'income'): Category[] {
  const out: Category[] = CATEGORIES.filter(c => c.kind === kind)
  const seen = new Set(out.map(c => c.name.toLowerCase()))
  for (const d of CUSTOM.values()) {
    if (d.kind !== kind || seen.has(d.name.toLowerCase())) continue
    out.push({ name: d.name, color: d.color, icon: d.icon, kind: d.kind })
    seen.add(d.name.toLowerCase())
  }
  return out
}

export const categoryColor = (name?: string) => categoryMeta(name).color
