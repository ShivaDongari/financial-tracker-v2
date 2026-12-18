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

// A "time • category" line (portal rows put this between the merchant and the amount),
// e.g. "23:00 • MISCELLANEOUS" — chrome, never a description.
const TIME_CAT_RE = /^\d{1,2}:\d{2}\b/

// Statement summary / total lines that carry an amount but are NOT transactions.
const SUMMARY_RE = /\b(sub\s*-?\s*total|^\s*total\b|new balance|previous balance|minimum payment|payment due|current due|past due|over\s*limit|available credit|credit limit|cash advance|interest charge[d]?|fees? charged|balance subject)\b/i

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

interface DateHit { text: string; index: number; iso: string }

/** Description = the line with the given date tokens and amount token stripped out. */
function describe(line: string, dateHits: DateHit[], amtMatch: RegExpMatchArray | null): string {
  let desc = line
  if (amtMatch) {
    const start = amtMatch.index ?? 0
    desc = line.slice(0, start) + ' \u0000 ' + line.slice(start + amtMatch[0].length)
  }
  for (const d of dateHits) desc = desc.replace(d.text, ' ')
  return desc
    .replace(/\u0000/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:·—–•\-]+|[\s,;:·—–•\-]+$/g, '')
    .trim()
}

/**
 * Parse pasted statement text into recognized transaction lines. Handles BOTH common
 * layouts, line by line:
 *
 *  1. One line per transaction — the line carries a date AND an amount (bank/CSV-style
 *     statement text, e.g. a PDF line like "11/12/2026  ACME FUEL 00123 TX USA  $52.63").
 *     The date is the FIRST valid date on the line (statements often show a transaction
 *     and a posting date); the amount is the LAST money token.
 *
 *  2. Grouped by date header — a line that is just a date ("16 Dec 2026") sets the date
 *     for the rows beneath it, and each transaction's amount sits on its own line (Zolve's
 *     web portal, and many bank web pages: merchant, then "time • category", then amount).
 *     The description is taken from the amount line itself, else the nearest preceding
 *     non-"time • category" line.
 *
 * Summary/total lines that carry an amount (Sub Total, New Balance, …) are ignored. An
 * amount that can't be placed (no date in sight) is counted in `skipped`. Everything is
 * shown in the preview before saving, so misreads are caught by eye.
 */
export function parseStatementText(text: string, opts?: { defaultYear?: number }): ParsedStatement {
  const defaultYear = inferYear(text, opts?.defaultYear)
  const rows: StatementLine[] = []
  let total = 0
  let skipped = 0
  let currentDate: string | null = null // the active date header for grouped rows
  let descBuffer: string[] = []          // recent non-date, non-amount lines (merchant names)

  const emit = (date: string, description: string, amount: number) => {
    rows.push({ date, description: description || 'Transaction', amount: round(amount) })
  }

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    total++

    const dateHits = [...line.matchAll(DATE_RE)]
      .map(mm => ({ text: mm[0], index: mm.index ?? 0, iso: tokenToIso(mm[0], defaultYear) }))
      .filter((d): d is DateHit => !!d.iso)
    const amtMatches = [...line.matchAll(AMOUNT_RE)]
    const amtMatch = amtMatches.length ? amtMatches[amtMatches.length - 1] : null
    const amount = amtMatch ? tokenToAmount(amtMatch[0]) : NaN
    const hasAmount = amtMatch !== null && !isNaN(amount) && round(Math.abs(amount)) !== 0

    // (1) One line per transaction: date + amount together.
    if (dateHits.length > 0 && hasAmount) {
      emit(dateHits[0].iso, describe(line, dateHits, amtMatch), amount)
      descBuffer = []
      continue
    }

    // (2a) A date-only line → a header the following grouped rows inherit. Require the
    //      line to be essentially just the date, so a merchant line that merely contains
    //      a date-like token isn't mistaken for a header.
    if (dateHits.length > 0 && !hasAmount) {
      if (describe(line, dateHits, null).length <= 3) { currentDate = dateHits[0].iso; descBuffer = []; continue }
      // else: falls through to be treated as a description candidate below
    }

    // (2b) An amount-only line → a grouped transaction under the current date header.
    if (hasAmount && dateHits.length === 0) {
      const onLine = describe(line, [], amtMatch)
      const desc = onLine || [...descBuffer].reverse().find(d => d && !TIME_CAT_RE.test(d)) || ''
      if (SUMMARY_RE.test(onLine) || (!onLine && SUMMARY_RE.test(desc))) { descBuffer = []; continue }
      if (currentDate) emit(currentDate, desc, amount)
      else skipped++ // an amount with no date anywhere to anchor it
      descBuffer = []
      continue
    }

    // (3) No usable amount → a description candidate (merchant name) for the next amount.
    descBuffer.push(line)
    if (descBuffer.length > 4) descBuffer.shift()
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
