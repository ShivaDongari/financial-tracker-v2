import { describe, it, expect, afterEach } from 'vitest'
import { categoryMeta, categoryKind, definedCategories, setCustomCategoryDefs } from '../categories'
import { CustomCategory } from '../../types'

const def = (name: string, kind: 'spending' | 'income', icon = '•', color = '#111111'): CustomCategory =>
  ({ name, color, icon, kind, createdAt: 'x' })

afterEach(() => setCustomCategoryDefs([]))

describe('ISS-17 Phase 2 — custom category registry', () => {
  it('categoryMeta prefers a preset, then a custom def, then hash fallback', () => {
    expect(categoryMeta('Groceries').icon).toBe('🛒')
    setCustomCategoryDefs([def('Trips', 'spending', '🏖️', '#123456')])
    expect(categoryMeta('Trips')).toEqual({ color: '#123456', icon: '🏖️' })
    expect(categoryMeta('Nope').icon).toBe('N')
  })

  it('categoryKind resolves preset, then def, then default spending', () => {
    expect(categoryKind('Income')).toBe('income')
    setCustomCategoryDefs([def('Side gig', 'income', '💵')])
    expect(categoryKind('Side gig')).toBe('income')
    expect(categoryKind('Random')).toBe('spending')
  })

  it('definedCategories merges presets with custom defs of that kind, no dupes', () => {
    setCustomCategoryDefs([
      def('Pets', 'spending', '🐶'),
      def('Side gig', 'income', '💵'),
      def('Groceries', 'spending', '🥦'), // duplicate of a preset → ignored
    ])
    const spend = definedCategories('spending').map(c => c.name)
    expect(spend).toContain('Pets')
    expect(spend).not.toContain('Side gig')
    expect(spend.filter(n => n === 'Groceries')).toHaveLength(1)
    expect(definedCategories('income').map(c => c.name)).toContain('Side gig')
  })
})
