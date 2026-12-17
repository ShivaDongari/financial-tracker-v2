import { describe, it, expect } from 'vitest'
import { Transaction } from '../../types'
import { listCategoriesInUse, customCategoriesInUse, recategorizeTxs } from '../categoryAdmin'

const tx = (id: string, category?: string): Transaction =>
  ({ id, kind: 'expense', amount: 1, date: '2026-12-01', category } as Transaction)

describe('listCategoriesInUse', () => {
  it('counts, ignores blanks, flags presets, sorts by count then name', () => {
    const txs = [tx('1', 'Trips'), tx('2', 'Trips'), tx('3', 'Groceries'), tx('4', '  '), tx('5'), tx('6', 'Pets')]
    expect(listCategoriesInUse(txs)).toEqual([
      { name: 'Trips', count: 2, color: expect.any(String), icon: expect.any(String), preset: false },
      { name: 'Groceries', count: 1, color: expect.any(String), icon: expect.any(String), preset: true },
      { name: 'Pets', count: 1, color: expect.any(String), icon: expect.any(String), preset: false },
    ])
  })
})

describe('customCategoriesInUse', () => {
  it('returns only non-preset names', () => {
    const txs = [tx('1', 'Trips'), tx('2', 'Groceries'), tx('3', 'Pets'), tx('4', 'Transport')]
    expect(customCategoriesInUse(txs)).toEqual(['Pets', 'Trips'])
  })
})

describe('recategorizeTxs', () => {
  it('renames only the matching transactions', () => {
    const txs = [tx('1', 'Trps'), tx('2', 'Trps'), tx('3', 'Groceries')]
    const changed = recategorizeTxs(txs, 'Trps', 'Trips')
    expect(changed.map(t => t.id)).toEqual(['1', '2'])
    expect(changed.every(t => t.category === 'Trips')).toBe(true)
  })

  it('merges into an existing category', () => {
    const changed = recategorizeTxs([tx('1', 'Travel'), tx('2', 'Trips')], 'Travel', 'Trips')
    expect(changed.map(t => t.id)).toEqual(['1'])
    expect(changed[0].category).toBe('Trips')
  })

  it('clears the category (delete → uncategorized) when target is empty', () => {
    const changed = recategorizeTxs([tx('1', 'Pets'), tx('2', 'Pets')], 'Pets', '')
    expect(changed).toHaveLength(2)
    expect(changed.every(t => t.category === undefined)).toBe(true)
  })

  it('is a no-op for same name or empty from', () => {
    const txs = [tx('1', 'Trips')]
    expect(recategorizeTxs(txs, 'Trips', 'Trips')).toEqual([])
    expect(recategorizeTxs(txs, '', 'Trips')).toEqual([])
  })
})
