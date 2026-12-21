import { useState } from 'react'
import { useData } from '../data/DataProvider'
import { Account, Transaction } from '../types'
import { balance, isDebt, netWorth, balanceByCounterparty } from '../calc/balances'
import { cardStatementDue, CardDueStatus } from '../calc/cards'
import { ACCOUNT_TYPE_LABEL, isSettlement, hasPeopleBreakdown, isCard } from '../lib/accounts'
import { putAccount, removeAccount } from '../data/repo'
import { money, shortDate, todayISO } from '../lib/format'
import { AccountForm } from '../components/AccountForm'
import { NetWorthDetailModal, AccountDetailModal } from '../components/DetailModals'

export function AccountsPage() {
  const { uid, accounts, transactions } = useData()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  // ISS-22: drill-down detail for net worth and each account.
  const [nwOpen, setNwOpen] = useState(false)
  const [detail, setDetail] = useState<Account | null>(null)

  const visible = accounts.filter(a => showArchived || !a.archived)
  const settlements = visible.filter(a => isSettlement(a.type))
  const assets = visible.filter(a => !isDebt(a.type) && !isSettlement(a.type))
  const debts = visible.filter(a => isDebt(a.type))

  let totalAssets = assets.reduce((s, a) => s + balance(a, transactions), 0)
  let totalDebt = debts.reduce((s, a) => s + balance(a, transactions), 0)
  // A settle-up pool nets both ways: a positive balance is money owed to you (an asset),
  // a negative one is money you owe (a debt). Route each by sign so the tiles reconcile.
  for (const s of settlements) {
    const b = balance(s, transactions)
    if (b >= 0) totalAssets += b
    else totalDebt += -b
  }
  const nw = netWorth(accounts, transactions)

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Net worth" value={money(nw)} tone={nw >= 0 ? 'pos' : 'neg'} big onClick={() => setNwOpen(true)} />
        <Stat label="Assets" value={money(totalAssets)} tone="pos" />
        <Stat label="Debt" value={money(totalDebt)} tone={totalDebt > 0 ? 'neg' : 'muted'} />
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink">Accounts</h2>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-muted">
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> Show archived
          </label>
          <button className="btn" onClick={() => setAdding(true)}>+ Add account</button>
        </div>
      </div>

      <AccountGroup title="Assets" accounts={assets} transactions={transactions} uid={uid} onEdit={setEditing} onDetail={setDetail} />
      <AccountGroup title="Debts" accounts={debts} transactions={transactions} uid={uid} onEdit={setEditing} onDetail={setDetail} />
      <AccountGroup title="Shared / Settle-up" accounts={settlements} transactions={transactions} uid={uid} onEdit={setEditing} onDetail={setDetail} />

      {visible.length === 0 && <p className="text-muted">No accounts yet — add your first one.</p>}

      {adding && <AccountForm uid={uid} onClose={() => setAdding(false)} />}
      {editing && <AccountForm uid={uid} existing={editing} onClose={() => setEditing(null)} />}
      {nwOpen && <NetWorthDetailModal accounts={accounts} transactions={transactions}
        onClose={() => setNwOpen(false)} onPick={a => { setNwOpen(false); setDetail(a) }} />}
      {detail && <AccountDetailModal account={detail} transactions={transactions} onClose={() => setDetail(null)} />}
    </div>
  )
}

function AccountGroup({ title, accounts, transactions, uid, onEdit, onDetail }: {
  title: string; accounts: Account[]; transactions: Transaction[]
  uid: string; onEdit: (a: Account) => void; onDetail: (a: Account) => void
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  if (accounts.length === 0) return null
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">{title}</h3>
      <div className="card divide-y divide-track overflow-hidden !p-0">
        {accounts.map(a => {
          const b = balance(a, transactions)
          const debt = isDebt(a.type)
          const settle = isSettlement(a.type)
          // ISS-6: per-person breakdown for Borrowed (loan) / Lent (receivable) / Settle-up.
          const perPerson = hasPeopleBreakdown(a.type) ? balanceByCounterparty(a, transactions) : []
          const canExpand = perPerson.length > 0
          const isOpen = !!expanded[a.id]
          // Credit-card statement obligation (derived): what's due this cycle + min + due date.
          const cardDue = isCard(a.type) ? cardStatementDue(a, transactions, todayISO()) : null
          return (
            <div key={a.id} className={a.archived ? 'opacity-50' : ''}>
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-2">
                  {canExpand && (
                    <button
                      onClick={() => setExpanded(e => ({ ...e, [a.id]: !e[a.id] }))}
                      className="text-xs text-faint hover:text-ink"
                      aria-label={isOpen ? 'Collapse' : 'Expand'}
                    >{isOpen ? '▾' : '▸'}</button>
                  )}
                  <button type="button" onClick={() => onDetail(a)} className="text-left" title="See what makes up this balance">
                    <div className="font-medium text-ink hover:text-accent">{a.name} {a.archived && <span className="text-xs text-faint">(archived)</span>}</div>
                    <div className="text-xs text-faint">
                      {ACCOUNT_TYPE_LABEL[a.type]}{a.institution ? ` · ${a.institution}` : ''}
                      {canExpand && <> · {perPerson.length} {perPerson.length === 1 ? 'person' : 'people'}</>}
                    </div>
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <div className={`text-right font-semibold tabular-nums ${b >= 0 ? (debt ? 'text-neg' : 'text-pos') : 'text-neg'}`}>
                    {settle ? money(Math.abs(b)) : money(b)}
                    {debt && <span className="ml-1 text-xs font-normal text-faint">owed</span>}
                    {settle && <span className="ml-1 text-xs font-normal text-faint">{b >= 0 ? 'in your favor' : 'you owe'}</span>}
                  </div>
                  <button onClick={() => onEdit(a)} className="text-xs text-muted hover:text-ink">Edit</button>
                  <button
                    onClick={() => putAccount(uid, { ...a, archived: !a.archived })}
                    className="text-xs text-muted hover:text-ink"
                  >{a.archived ? 'Restore' : 'Archive'}</button>
                  <button
                    onClick={() => { if (confirm(`Delete "${a.name}"? Its transactions stay but will be orphaned.`)) removeAccount(uid, a.id) }}
                    className="text-xs text-neg hover:opacity-80"
                  >Delete</button>
                </div>
              </div>
              {cardDue && cardDue.status !== 'none' && <StatementStrip due={cardDue} />}
              {canExpand && isOpen && (
                <div className="space-y-1 border-t border-track bg-black/10 px-4 py-2 pl-10">
                  {perPerson.map(p => (
                    <div key={p.counterparty} className="flex items-center justify-between text-sm">
                      <span className="text-muted">{p.counterparty}</span>
                      <span className="tabular-nums text-ink">
                        {money(Math.abs(p.amount))}
                        <span className="ml-1 text-xs text-faint">
                          {debt
                            ? (p.amount >= 0 ? 'you owe' : 'owes you')
                            : (p.amount >= 0 ? 'owes you' : 'you owe')}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

const DUE_CHIP: Record<Exclude<CardDueStatus, 'none'>, { cls: string; label: (d: string | null) => string }> = {
  paid: { cls: 'badge-up', label: () => 'Paid' },
  upcoming: { cls: 'chip-tag', label: d => (d ? `Due ${shortDate(d)}` : 'Due') },
  overdue: { cls: 'badge-down', label: d => (d ? `Overdue ${shortDate(d)}` : 'Overdue') },
}

function CardDueChip({ status, dueDate }: { status: CardDueStatus; dueDate: string | null }) {
  if (status === 'none') return null
  const m = DUE_CHIP[status]
  return <span className={`badge ${m.cls} w-[112px] justify-center`}>{m.label(dueDate)}</span>
}

function StatementStrip({ due }: { due: ReturnType<typeof cardStatementDue> }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-track px-4 py-2 pl-10 text-xs" style={{ background: 'var(--chip)' }}>
      <span className="text-muted">
        Statement <span className="font-semibold tabular-nums text-ink">{money(due.statement)}</span>
      </span>
      {due.minimum != null && (
        <span className="text-muted" title={due.minimumEstimated ? 'Estimated from the statement — enter the figure off your bill to make it exact' : undefined}>
          min <span className="font-semibold tabular-nums text-ink">{due.minimumEstimated ? '~' : ''}{money(due.minimum)}</span>
          {due.minimumEstimated && <span className="text-faint"> est</span>}
        </span>
      )}
      {due.status === 'paid' && due.paidToward > 0 && (
        <span className="text-faint">paid {money(due.paidToward)}</span>
      )}
      <span className="ml-auto"><CardDueChip status={due.status} dueDate={due.dueDate} /></span>
    </div>
  )
}

function Stat({ label, value, tone, big, onClick }: { label: string; value: string; tone: 'pos' | 'neg' | 'muted'; big?: boolean; onClick?: () => void }) {
  const c = tone === 'pos' ? 'text-pos' : tone === 'neg' ? 'text-neg' : 'text-muted'
  const inner = (
    <>
      <div className="text-xs font-semibold uppercase tracking-wide text-faint">{label}{onClick && <span className="ml-1 font-normal normal-case text-faint">· breakdown ›</span>}</div>
      <div className={`${big ? 'text-2xl' : 'text-xl'} font-bold tabular-nums ${c}`}>{value}</div>
    </>
  )
  return onClick
    ? <button type="button" onClick={onClick} className="card p-4 text-left hover:border-accent">{inner}</button>
    : <div className="card p-4">{inner}</div>
}
