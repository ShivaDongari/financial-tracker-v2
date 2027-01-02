import { describe, it, expect } from 'vitest'
import { todayISO } from '../format'

describe('todayISO', () => {
  it('uses LOCAL calendar parts, not UTC', () => {
    // 7pm local on Jan 2 — in Chicago (UTC-6) this is 01:00 UTC on Jan 3.
    // The old toISOString()-based impl returned the UTC day (the 3rd); we want the 2nd.
    const evening = new Date(2027, 0, 2, 19, 0, 0)
    expect(todayISO(evening)).toBe('2027-01-02')
  })

  it('zero-pads month and day', () => {
    expect(todayISO(new Date(2027, 2, 5, 9, 30))).toBe('2027-03-05')
  })

  it('matches the machine-local date by default', () => {
    const n = new Date()
    const expected = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
    expect(todayISO()).toBe(expected)
  })
})
