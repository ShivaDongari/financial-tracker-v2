// ISS-22 — drill-down modals: "what makes up your net worth" and one account's full ledger
// (opening anchor + every leg, running to the balance). Read-only audit views over calc/detail.
import { useMemo } from 'react'
import { Account, Transaction } from '../types'
import { isDebt, balanceByCounterparty } from '../calc/balances'
import { netWorthBreakdown, accountLedger, NwContribution } from '../calc/detail'
import { ACCOUNT_TYPE_LABEL, hasPeopleBreakdown } from '../lib/accounts'
import { money, shortDate } from '../lib/format'
import { Modal } from './Modal'

export function NetWorthDetailModal({ accounts, transactions, onClose, onPick }: {
  accounts: Account[]; transactions: Transaction[]; onClose: () => void; onPick: (a: Account) => void
}) {
  const bd = useMemo(() => netWorthBreakdown(accounts, transactions), [accounts, transactions])
  const assets = bd.contributions.filter(c => c.side === 'asset')
  const debts = bd.contributions.filter(c => c.side === 'debt')
  return (
    <Modal title="What makes up your net worth" onClose={onClose}>
      <p className="mb-3 text-[12px] text-muted">Net worth = assets − what you owe. Tap an account to see the transactions behind its balance.</p>
      {assets.length > 0 && <NwGroup heading="Assets" rows={assets} onPick={onPick} />}
      {debts.length > 0 && <NwGroup heading="Debts (what you owe)" rows={debts} onPick={onPick} />}
      <div className="mt-4 space-y-1.5 border-t border-track pt-3 text-sm">
        <SumRow label="Total assets" value={money(bd.assetTotal)} tone="pos" />
        <SumRow label="Total debt" value={'− ' + money(bd.debtTotal)} tone="neg" />
        <div className="flex items-center justify-between pt-1.5 text-[15px] font-bold text-ink">
          <span>Net worth</span>
          <span className={`tabular-nums ${bd.net >= 0 ? 'text-pos' : 'text-neg'}`}>{money(bd.net)}</span>
        </div>
      </div>
    </Modal>
  )
}

function NwGroup({ heading, rows, onPick }: { heading: string; rows: NwContribution[]; onPick: (a: Account) => void }) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">{heading}</div>
      <div className="card divide-y divide-track overflow-hidden !p-0">
        {rows.map(c => (
          <button key={c.account.id} onClick={() => onPick(c.account)}
            className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-[var(--chip)]">
            <span className="min-w-0 pr-2">
              <span className="block truncate font-medium text-ink">{c.account.name}</span>
              <span className="block text-[11px] text-faint">{ACCOUNT_TYPE_LABEL[c.account.type]}{c.account.institution ? ` · ${c.account.institution}` : ''}</span>
            </span>
            <span className="flex shrink-0 items-center gap-2 tabular-nums">
              <span className={`font-semibold ${c.side === 'debt' ? 'text-neg' : 'text-pos'}`}>{c.side === 'debt' ? '− ' : ''}{money(c.balance)}</span>
              <span className="text-faint">›</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function SumRow({ label, value, tone }: { label: string; value: string; tone: 'pos' | 'neg' }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted">{label}</span>
      <span className={`tabular-nums ${tone === 'pos' ? 'text-pos' : 'text-neg'}`}>{value}</span>
    </div>
  )
}

export function AccountDetailModal({ account, transactions, onClose }: {
  account: Account; transactions: Transaction[]; onClose: () => void
}) {
  const L = useMemo(() => accountLedger(account, transactions), [account, transactions])
  // Only name real people here — the untagged '(unspecified)' bucket isn't a counterparty
  // (e.g. an institutional loan's paydowns), and the full ledger below lists every leg anyway.
  const perPerson = useMemo(
    () => (hasPeopleBreakdown(account.type) ? balanceByCounterparty(account, transactions) : [])
      .filter(p => p.counterparty !== '(unspecified)'),
    [account, transactions])
  const debt = isDebt(account.type)
  return (
    <Modal title={account.name} onClose={onClose}>
      <div className="mb-3 flex items-end justify-between">
        <span className="text-[12px] text-muted">{ACCOUNT_TYPE_LABEL[account.type]}{account.institution ? ` · ${account.institution}` : ''}</span>
        <span className="text-right">
          <span className={`block text-xl font-bold tabular-nums ${debt ? 'text-neg' : L.balance >= 0 ? 'text-pos' : 'text-neg'}`}>{money(L.balance)}</span>
          <span className="block text-[11px] text-faint">{debt ? 'owed' : 'current balance'}</span>
        </span>
      </div>

      {L.dropped.length > 0 && (
        <div className="mb-3 rounded-lg border border-track p-2.5 text-[12px] text-muted" style={{ background: 'var(--chip)' }}>
          <b className="text-neg">{L.dropped.length} {L.dropped.length === 1 ? 'leg is' : 'legs are'} dated before this account opened ({shortDate(L.openingDate)})</b> — they don't count toward the balance. Move the opening date back, or fix the dates:
          <ul className="mt-1 list-disc pl-5">
            {L.dropped.map(d => <li key={d.id}>{shortDate(d.date)} · {d.label} ({d.effect >= 0 ? '+' : '−'}{money(Math.abs(d.effect))})</li>)}
          </ul>
        </div>
      )}

      {perPerson.length > 0 && (
        <div className="mb-3">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-faint">By person</div>
          <div className="space-y-1">
            {perPerson.map(p => (
              <div key={p.counterparty} className="flex justify-between text-sm">
                <span className="text-muted">{p.counterparty}</span>
                <span className="tabular-nums text-ink">{money(Math.abs(p.amount))}
                  <span className="ml-1 text-[11px] text-faint">{debt ? (p.amount >= 0 ? 'you owe' : 'owes you') : (p.amount >= 0 ? 'owes you' : 'you owe')}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-faint">
        <span>Ledger</span>{debt && <span className="font-normal normal-case">higher = more owed</span>}
      </div>
      <div className="card max-h-[46vh] divide-y divide-track overflow-y-auto !p-0 text-sm">
        <div className="flex items-center justify-between px-3 py-2">
          <span className="text-muted">{shortDate(L.openingDate)} · Opening balance</span>
          <span className="tabular-nums text-ink">{money(L.openingBalance)}</span>
        </div>
        {L.rows.map(r => (
          <div key={r.id} className="flex items-center justify-between px-3 py-2">
            <span className="min-w-0 pr-2">
              <span className="block truncate text-ink">{r.label}</span>
              <span className="block text-[11px] text-faint">{shortDate(r.date)}</span>
            </span>
            <span className="flex shrink-0 items-center gap-3 tabular-nums">
              <span className={r.effect >= 0 ? 'text-pos' : 'text-neg'}>{r.effect >= 0 ? '+' : '−'}{money(Math.abs(r.effect))}</span>
              <span className="w-24 text-right font-medium text-ink">{money(r.running)}</span>
            </span>
          </div>
        ))}
        {L.rows.length === 0 && (
          <div className="px-3 py-4 text-center text-[13px] text-faint">No transactions yet — the balance is just the opening amount.</div>
        )}
      </div>
    </Modal>
  )
}
