import { describe, it, expect } from 'vitest'
import { Transaction } from '../../types'
import { listCounterparties, renameCounterpartyTxs } from '../counterparties'

const tx = (id: string, counterparty?: string): Transaction =>
  ({ id, kind: 'expense', amount: 1, date: '2026-12-01', counterparty } as Transaction)

describe('listCounterparties', () => {
  it('counts distinct names, ignores blanks, sorts by count then name', () => {
    const txs = [tx('1', 'GravityNet'), tx('2', 'GravityNet'), tx('3', 'Sravan'), tx('4', '  '), tx('5'), tx('6', 'Alex')]
    expect(listCounterparties(txs)).toEqual([
      { name: 'GravityNet', count: 2 },
      { name: 'Alex', count: 1 },
      { name: 'Sravan', count: 1 },
    ])
  })

  it('trims names when grouping', () => {
    expect(listCounterparties([tx('1', ' GravityNet '), tx('2', 'GravityNet')]))
      .toEqual([{ name: 'GravityNet', count: 2 }])
  })
})

describe('renameCounterpartyTxs', () => {
  it('re-tags only the matching transactions', () => {
    const txs = [tx('1', 'GRAVITYNET'), tx('2', 'Nyc GravityNet'), tx('3', 'GRAVITYNET')]
    const changed = renameCounterpartyTxs(txs, 'GRAVITYNET', 'NYC GravityNet')
    expect(changed.map(t => t.id)).toEqual(['1', '3'])
    expect(changed.every(t => t.counterparty === 'NYC GravityNet')).toBe(true)
  })

  it('merges by renaming one variant to an existing name', () => {
    const txs = [tx('1', 'Nyc GravityNet'), tx('2', 'NYC GravityNet')]
    const changed = renameCounterpartyTxs(txs, 'Nyc GravityNet', 'NYC GravityNet')
    expect(changed.map(t => t.id)).toEqual(['1'])
    expect(changed[0].counterparty).toBe('NYC GravityNet')
  })

  it('trims the target and matches the trimmed source', () => {
    const changed = renameCounterpartyTxs([tx('1', ' GravityNet ')], 'GravityNet', '  NYC GravityNet ')
    expect(changed).toHaveLength(1)
    expect(changed[0].counterparty).toBe('NYC GravityNet')
  })

  it('is a no-op for same name or empty from/to', () => {
    const txs = [tx('1', 'Alex')]
    expect(renameCounterpartyTxs(txs, 'Alex', 'Alex')).toEqual([])
    expect(renameCounterpartyTxs(txs, 'Alex', '  ')).toEqual([])
    expect(renameCounterpartyTxs(txs, '', 'Bob')).toEqual([])
  })
})
