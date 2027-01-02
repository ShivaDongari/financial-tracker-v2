export const money = (n: number): string =>
  (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Today's calendar date in the user's LOCAL timezone as 'YYYY-MM-DD'.
 *  Must not use toISOString(), which is UTC — after ~6pm Central that rolls to tomorrow. */
export const todayISO = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** 'YYYY-MM' of a 'YYYY-MM-DD' date. */
export const monthOf = (date: string): string => date.slice(0, 7)

export const monthLabel = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' })
}

/** Short month label, e.g. 'Dec'. */
export const monthShort = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'short' })
}

/** 'YYYY-MM-DD' → 'Dec 12'. Parsed as a calendar date, no timezone math. */
export const shortDate = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleString('en-US', { month: 'short', day: 'numeric' })
}

/** Shift a 'YYYY-MM' by `delta` months. */
export const addMonth = (ym: string, delta: number): string => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Last calendar day of a 'YYYY-MM', as 'YYYY-MM-DD'. */
export const monthEnd = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m, 0)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The n most recent months ending at `endYm`, oldest first. */
export const lastNMonths = (n: number, endYm: string): string[] =>
  Array.from({ length: n }, (_, i) => addMonth(endYm, -(n - 1 - i)))

export const greeting = (d = new Date()): string => {
  const h = d.getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export const firstName = (name?: string | null): string =>
  (name ?? '').trim().split(/\s+/)[0] || 'there'
