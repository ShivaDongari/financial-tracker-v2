// FinTracker v2 — statement parsing (pure). CSV + OFX/QFX → normalized rows.
// No storage, no UI. Everything here is deterministic and unit-tested.

/** Detect file type from its contents (OFX/QFX are SGML-ish; else treat as CSV). */
export function detectFormat(text: string): 'ofx' | 'csv' {
  return /OFXHEADER|<OFX>|<STMTTRN>/i.test(text) ? 'ofx' : 'csv'
}

const pad = (s: string) => s.padStart(2, '0')

/** Parse common bank date formats → 'YYYY-MM-DD' (US MM/DD assumed). null if unparseable. */
export function parseDate(input: string): string | null {
  const s = input.trim()
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return `${m[3]}-${pad(m[1])}-${pad(m[2])}`
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/))) return `20${m[3]}-${pad(m[1])}-${pad(m[2])}`
  if ((m = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/))) return `${m[3]}-${pad(m[1])}-${pad(m[2])}`
  if ((m = s.match(/^(\d{8})/))) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` // OFX DTPOSTED
  const d = new Date(s)
  if (!isNaN(d.getTime())) return `${d.getFullYear()}-${pad(String(d.getMonth() + 1))}-${pad(String(d.getDate()))}`
  return null
}

/** Parse a money string like "$1,234.56" or "(45.00)" → number (parens = negative). */
export function parseAmount(input: string): number {
  let s = input.trim()
  if (!s) return NaN
  let sign = 1
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1) }
  s = s.replace(/[$,\s]/g, '')
  const n = parseFloat(s)
  return isNaN(n) ? NaN : n * sign
}

/** Minimal RFC-4180-ish CSV parser (handles quotes, commas, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let field = ''
  let row: string[] = []
  let inQuotes = false
  const endField = () => { row.push(field); field = '' }
  const endRow = () => { endField(); rows.push(row); row = [] }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') endField()
    else if (c === '\n') endRow()
    else if (c === '\r') { /* skip */ }
    else field += c
  }
  if (field !== '' || row.length) endRow()
  // drop fully-blank rows
  return rows.filter(r => r.some(f => f.trim() !== ''))
}

export interface OfxTxn { fitid?: string; date: string; amount: number; name: string; type?: string }

/** Parse OFX/QFX <STMTTRN> blocks → raw transactions. */
export function parseOfx(text: string): OfxTxn[] {
  const out: OfxTxn[] = []
  const blocks = text.split(/<STMTTRN>/i).slice(1)
  for (const b of blocks) {
    const seg = b.split(/<\/STMTTRN>/i)[0]
    const tag = (name: string): string => {
      const m = seg.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'))
      return m ? m[1].trim() : ''
    }
    const amount = parseFloat(tag('TRNAMT'))
    const date = parseDate(tag('DTPOSTED').slice(0, 8))
    if (isNaN(amount) || !date) continue
    out.push({
      fitid: tag('FITID') || undefined,
      date,
      amount,
      name: tag('NAME') || tag('MEMO') || 'Transaction',
      type: tag('TRNTYPE') || undefined,
    })
  }
  return out
}

/** Stable FNV-1a hash (hex) for building a dedup id when the file has none. */
export function hashId(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}
