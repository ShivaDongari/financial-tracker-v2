// FinTracker v2 — tolerant "paste statement text" parser (pure).
//
// ISS-18: some issuers (e.g. Zolve) only provide PDF statements — no CSV/OFX/QFX
// export. This parser lets the user COPY the transaction lines out of a statement
// (or a web portal) and PASTE them in. It scans each line for a date + a money
// amount and treats the rest as the description, then feeds the SAME candidate /
// preview / dedup pipeline as the file importers (buildCandidates → putTransactions).
//
// It is deliberately institution-agnostic and tolerant: statement layouts vary, so
// lines that don't contain both a recognizable date and amount are skipped (headers,
// subtotals, page footers), and the user reviews everything in the preview before
// saving. No storage, no UI — deterministic and unit-tested.

import { round } from '../calc/balances'
import { RawRow, SignConvention } from './candidates'

/** One recognized statement line. `amount` is the STATEMENT-signed amount:
 *  positive = a charge/debit, negative = a credit/payment (CR, trailing/leading −,
 *  or parentheses). The sign convention is applied later, exactly like a CSV. */
export interface StatementLine {
  date: string
  description: string
  amount: number
}

export interface ParsedStatement {
  rows: StatementLine[]
  /** Non-blank lines that did not yield a date + amount (skipped as noise). */
  skipped: number
  /** Total non-blank lines seen. */
  total: number
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8,
  september: 9, october: 10, november: 11, december: 12,
}

const pad = (n: number) => String(n).padStart(2, '0')
const fullYear = (y: number) => (y < 100 ? 2000 + y : y)

function ymd(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  return `${y}-${pad(m)}-${pad(d)}`
}

// Candidate date tokens anywhere in a line. Over-matches on purpose (e.g. a merchant
// word followed by a number); tokenToIso() validates and rejects non-dates.
const DATE_RE = new RegExp(
  '(' +
    '\\d{4}-\\d{1,2}-\\d{1,2}' +                        // 2026-12-15
    '|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?' +           // 12/15/2026 · 12/15/26 · 12-15 · 12/15
    '|[A-Za-z]{3,9}\\.?\\s+\\d{1,2}(?:,?\\s*\\d{4})?' +  // Dec 15, 2026 · December 15 2026 · Dec 15
    '|\\d{1,2}\\s+[A-Za-z]{3,9}\\.?(?:,?\\s*\\d{4})?' +  // 15 Dec 2026 · 15 Dec
  ')',
  'g',
)

// A money amount: requires 2 decimal places so it can't grab a year or a plain count.
// Accepts $, thousands commas, leading/trailing −, wrapping parens, trailing CR/DR.
const AMOUNT_RE = /\(?\s*-?\s*\$?\s*\d[\d,]*\.\d{2}\s*-?\s*\)?(?:\s*(?:CR|DR))?/gi

/** Convert one candidate date token to YYYY-MM-DD, or null if it isn't a real date. */
function tokenToIso(tokenRaw: string, defaultYear: number): string | null {
  const token = tokenRaw.trim()
  let m: RegExpMatchArray | null

  if ((m = token.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return ymd(+m[1], +m[2], +m[3])

  // US numeric M/D[/Y]
  if ((m = token.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/))) {
    return ymd(m[3] ? fullYear(+m[3]) : defaultYear, +m[1], +m[2])
  }

  // Month-name first: Dec 15, 2026 / December 15
  if ((m = token.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?$/))) {
    const mon = MONTHS[m[1].toLowerCase()]
    if (!mon) return null
    return ymd(m[3] ? +m[3] : defaultYear, mon, +m[2])
  }

  // Day first: 15 Dec 2026 / 15 Dec
  if ((m = token.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?(?:,?\s*(\d{4}))?$/))) {
    const mon = MONTHS[m[2].toLowerCase()]
    if (!mon) return null
    return ymd(m[3] ? +m[3] : defaultYear, mon, +m[1])
  }

  return null
}

/** Signed statement amount from a matched token (charge +, credit −). */
function tokenToAmount(token: string): number {
  const magnitude = parseFloat(token.replace(/[^\d.]/g, ''))
  if (isNaN(magnitude)) return NaN
  const isDebit = /DR/i.test(token)
  const credit = !isDebit && (/^\s*\(/.test(token) || /\)\s*$/.test(token) || /CR/i.test(token) || /-/.test(token))
  return credit ? -magnitude : magnitude
}

/** Best guess at the statement's year, used for lines whose date omits it. */
function inferYear(text: string, override?: number): number {
  if (override && override >= 1900) return override
  const m = text.match(/\b(19|20)\d{2}\b/)
  if (m) return +m[0]
  return new Date().getFullYear()
}

/**
 * Parse pasted statement text into recognized transaction lines. A line is kept only
 * when it yields BOTH a valid date and a money amount; everything else is counted as
 * skipped. The row's date is the FIRST valid date on the line (statements often list a
 * transaction date and a posting date); its amount is the LAST money token (so a leading
 * reference/price in the description doesn't win over the real amount at the end).
 */
export function parseStatementText(text: string, opts?: { defaultYear?: number }): ParsedStatement {
  const defaultYear = inferYear(text, opts?.defaultYear)
  const rows: StatementLine[] = []
  let total = 0
  let skipped = 0

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    total++

    // Dates — keep only tokens that validate as real dates.
    const dateMatches = [...line.matchAll(DATE_RE)]
      .map(mm => ({ text: mm[0], index: mm.index ?? 0, iso: tokenToIso(mm[0], defaultYear) }))
      .filter(d => d.iso)

    // Amounts — the last money token on the line is the transaction amount.
    const amtMatches = [...line.matchAll(AMOUNT_RE)]
    if (dateMatches.length === 0 || amtMatches.length === 0) { skipped++; continue }

    const amtMatch = amtMatches[amtMatches.length - 1]
    const amount = tokenToAmount(amtMatch[0])
    if (isNaN(amount) || round(Math.abs(amount)) === 0) { skipped++; continue }

    // Description = the line with every date token and the chosen amount token stripped.
    const amtStart = amtMatch.index ?? 0
    const amtEnd = amtStart + amtMatch[0].length
    let desc = line.slice(0, amtStart) + ' \u0000 ' + line.slice(amtEnd) // mark the removed amount
    for (const d of dateMatches) desc = desc.replace(d.text, ' ')
    desc = desc.replace(/\u0000/g, '').replace(/\s+/g, ' ').replace(/^[\s,;:·—–-]+|[\s,;:·—–-]+$/g, '').trim()

    rows.push({ date: dateMatches[0].iso!, description: desc || 'Transaction', amount: round(amount) })
  }

  return { rows, skipped, total }
}

/**
 * Apply the sign convention to produce signed-cash RawRows for buildCandidates.
 * `out-negative`: the pasted amounts already show money-out as negative (a bank export).
 * `out-positive`: money-out is shown as a positive number — the usual credit-card
 * statement, where charges are listed positive and payments are marked CR/−.
 * In both cases negative cash = money that left the account (→ expense / card charge).
 */
export function statementLinesToRows(lines: StatementLine[], convention: SignConvention): RawRow[] {
  const f = convention === 'out-negative' ? 1 : -1
  return lines.map(l => ({ date: l.date, amount: round(l.amount * f), description: l.description }))
}
