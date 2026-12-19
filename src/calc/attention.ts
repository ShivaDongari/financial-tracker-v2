// ISS-21 — "Needs attention": pure checks that surface rows/accounts quietly breaking the
// derived picture, so the user doesn't have to hunt for them. NO storage, NO UI. Advisory
// only — never changes data; each finding points at a tx/account for a one-click fix.

import { Account, Transaction } from '../types'
import { accountsMissingTx } from './balances'

export type AttentionKind =
  | 'backdated-leg'          // a leg dated before the account's anchor → silently dropped (ISS-4)
  | 'uncategorized-expense'  // spending with no category → hides inside the total
  | 'looks-like-transfer'    // an expense whose description names another account (likely a transfer)
  | 'vague-category'         // tagged the catch-all "Other"
  | 'unattributed-person-leg'// a settle-up / IOU transfer with no person set

export type Severity = 'high' | 'med' | 'low'

export interface Finding {
  /** Stable key for React / dedup: `${kind}:${txId|accountId}`. */
  id: string
  kind: AttentionKind
  severity: Severity
  title: string
  detail: string
  txId?: string
  accountId?: string
}

const SEV_RANK: Record<Severity, number> = { high: 0, med: 1, low: 2 }

const money = (n: number) => `$${n.toFixed(2)}`

function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9]+/g) ?? [])
}

/**
 * True when every word token of an account `name` appears as a whole word in `desc`, with at
 * least one distinctive (≥4-char) token. Deliberately conservative: it fires only when a
 * description literally spells out another account's name, so there are ~no false positives.
 */
export function descriptionNamesAccount(desc: string, name: string): boolean {
  const nt = tokenize(name).filter(w => w.length >= 3)
  if (nt.length === 0 || !nt.some(t => t.length >= 4)) return false
  const dt = new Set(tokenize(desc))
  return nt.every(t => dt.has(t))
}

/**
 * Scan accounts + transactions for things worth a look. Returns findings sorted by severity
 * (high → low); the ledger order is preserved within a severity so results are stable.
 */
export function findAttention(accounts: Account[], txs: Transaction[]): Finding[] {
  const active = accounts.filter(a => !a.archived)
  const byId = new Map(active.map(a => [a.id, a]))
  const label = (t: Transaction) => t.description?.trim() || t.category || t.kind
  const out: Finding[] = []

  for (const t of txs) {
    // A. a leg dated before an involved account's opening anchor is silently dropped (ISS-4).
    const missing = accountsMissingTx(t, active)
    if (missing.length > 0) {
      const a = missing[0]
      out.push({
        id: `backdated-leg:${t.id}`, kind: 'backdated-leg', severity: 'high', txId: t.id, accountId: a.id,
        title: 'Dropped from balance — dated before the account opened',
        detail: `“${label(t)}” on ${t.date} is before ${a.name} opened (${a.openingDate}), so it isn't counted. Fix the date or backdate the account.`,
      })
    }

    if (t.kind === 'expense' && t.accountId && byId.has(t.accountId)) {
      const cat = t.category?.trim()
      if (!cat) {
        // B. uncategorized expense — hides inside the spending total.
        out.push({
          id: `uncategorized-expense:${t.id}`, kind: 'uncategorized-expense', severity: 'med', txId: t.id,
          title: 'Uncategorized expense',
          detail: `“${label(t)}” · ${money(t.amount)} · ${t.date} has no category, so it hides inside your spending total.`,
        })
      } else if (cat.toLowerCase() === 'other') {
        // D. vague catch-all category.
        out.push({
          id: `vague-category:${t.id}`, kind: 'vague-category', severity: 'low', txId: t.id,
          title: 'Vague category — “Other”',
          detail: `“${label(t)}” · ${money(t.amount)} · ${t.date} is tagged “Other”. Give it a real category for a cleaner breakdown.`,
        })
      }

      // C. an expense whose description names another account → probably a transfer, not spending.
      const hit = active.find(a => a.id !== t.accountId && descriptionNamesAccount(t.description ?? '', a.name))
      if (hit) {
        out.push({
          id: `looks-like-transfer:${t.id}`, kind: 'looks-like-transfer', severity: 'med', txId: t.id, accountId: hit.id,
          title: 'Looks like a transfer, not spending',
          detail: `“${label(t)}” names ${hit.name}. If this moved money to ${hit.name}, make it a transfer so it isn't counted as spending.`,
        })
      }
    }

    // E. a settle-up / IOU transfer with no person set won't show in the per-person breakdown.
    // (Institutional loans like tuition are intentionally excluded — they aren't person-based.)
    if (t.kind === 'transfer' && !t.counterparty?.trim()) {
      const legs = [t.fromAccountId, t.toAccountId].filter(Boolean) as string[]
      const personAcc = legs.map(id => byId.get(id)).find(a => a && (a.type === 'settlement' || a.type === 'receivable'))
      if (personAcc) {
        out.push({
          id: `unattributed-person-leg:${t.id}`, kind: 'unattributed-person-leg', severity: 'med', txId: t.id, accountId: personAcc.id,
          title: 'Settle-up / IOU with no person',
          detail: `“${label(t)}” · ${money(t.amount)} on ${personAcc.name} has no person set, so it won't show in the per-person breakdown.`,
        })
      }
    }
  }

  return out.sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity])
}
