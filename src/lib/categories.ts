// Canonical categories for Phase 2b. Spending categories drive the "where your money
// went" breakdown; income categories (Income, Refund) are not shown as spending.
// Users can still type a custom category — it gets a stable color from the hash fallback.

export interface Category {
  name: string
  color: string
  icon: string
  kind: 'spending' | 'income'
}

export const CATEGORIES: Category[] = [
  { name: 'Housing',        color: '#6a6eb3', icon: '🏠', kind: 'spending' },
  { name: 'Groceries',      color: '#2aa77f', icon: '🛒', kind: 'spending' },
  { name: 'Food & dining',  color: '#3bb6a0', icon: '🍽️', kind: 'spending' },
  { name: 'Transport',      color: '#4c8dd0', icon: '🚗', kind: 'spending' },
  { name: 'Shopping',       color: '#c25b86', icon: '🛍️', kind: 'spending' },
  { name: 'Utilities',      color: '#d78a3a', icon: '💡', kind: 'spending' },
  { name: 'Subscriptions',  color: '#9b6fd0', icon: '🔁', kind: 'spending' },
  { name: 'Health',         color: '#d75c5f', icon: '🩺', kind: 'spending' },
  { name: 'Entertainment',  color: '#e0a73a', icon: '🎬', kind: 'spending' },
  { name: 'Travel',         color: '#3aa0c2', icon: '✈️', kind: 'spending' },
  { name: 'Education',      color: '#5f74c4', icon: '📚', kind: 'spending' },
  { name: 'Fees & charges', color: '#a06a9a', icon: '💳', kind: 'spending' },
  { name: 'Other',          color: '#8a8da8', icon: '•',  kind: 'spending' },
  { name: 'Income',         color: '#2aa77f', icon: '💰', kind: 'income' },
  { name: 'Refund',         color: '#3bb6a0', icon: '↩️', kind: 'income' },
]

const BY_NAME = new Map(CATEGORIES.map(c => [c.name.toLowerCase(), c]))
const PALETTE = ['#6a6eb3', '#2aa77f', '#4c8dd0', '#c25b86', '#d78a3a', '#9b6fd0', '#3aa0c2', '#a06a9a', '#e0a73a', '#5f74c4']

export const CATEGORY_NAMES = CATEGORIES.map(c => c.name)
export const SPENDING_CATEGORIES = CATEGORIES.filter(c => c.kind === 'spending')

export function categoryMeta(name?: string): { color: string; icon: string } {
  if (!name) return { color: 'var(--text3)', icon: '•' }
  const known = BY_NAME.get(name.toLowerCase())
  if (known) return { color: known.color, icon: known.icon }
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0
  return { color: PALETTE[h % PALETTE.length], icon: name[0]?.toUpperCase() ?? '•' }
}

export const categoryColor = (name?: string) => categoryMeta(name).color
