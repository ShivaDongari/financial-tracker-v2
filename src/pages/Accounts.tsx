import { useState } from 'react'
import { useData } from '../data/DataProvider'
import { Account, Transaction } from '../types'
import { balance, isDebt, netWorth } from '../calc/balances'
import { ACCOUNT_TYPE_LABEL } from '../lib/accounts'
import { putAccount, removeAccount } from '../data/repo'
import { money } from '../lib/format'
import { AccountForm } from '../components/AccountForm'

export function AccountsPage() {
  const { uid, accounts, transactions } = useData()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Account | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const visible = accounts.filter(a => showArchived || !a.archived)
  const assets = visible.filter(a => !isDebt(a.type))
  const debts = visible.filter(a => isDebt(a.type))

  const totalAssets = assets.reduce((s, a) => s + balance(a, transactions), 0)
  const totalDebt = debts.reduce((s, a) => s + balance(a, transactions), 0)
  const nw = netWorth(accounts, transactions)

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Net worth" value={money(nw)} tone={nw >= 0 ? 'pos' : 'neg'} big />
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

      <AccountGroup title="Assets" accounts={assets} transactions={transactions} uid={uid} onEdit={setEditing} />
      <AccountGroup title="Debts" accounts={debts} transactions={transactions} uid={uid} onEdit={setEditing} />

      {visible.length === 0 && <p className="text-muted">No accounts yet — add your first one.</p>}

      {adding && <AccountForm uid={uid} onClose={() => setAdding(false)} />}
      {editing && <AccountForm uid={uid} existing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function AccountGroup({ title, accounts, transactions, uid, onEdit }: {
  title: string; accounts: Account[]; transactions: Transaction[]
  uid: string; onEdit: (a: Account) => void
}) {
  if (accounts.length === 0) return null
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-faint">{title}</h3>
      <div className="card divide-y divide-track overflow-hidden !p-0">
        {accounts.map(a => {
          const b = balance(a, transactions)
          const debt = isDebt(a.type)
          return (
            <div key={a.id} className={`flex items-center justify-between px-4 py-3 ${a.archived ? 'opacity-50' : ''}`}>
              <div>
                <div className="font-medium text-ink">{a.name} {a.archived && <span className="text-xs text-faint">(archived)</span>}</div>
                <div className="text-xs text-faint">{ACCOUNT_TYPE_LABEL[a.type]}{a.institution ? ` · ${a.institution}` : ''}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className={`text-right font-semibold tabular-nums ${b >= 0 ? (debt ? 'text-neg' : 'text-pos') : 'text-neg'}`}>
                  {money(b)}{debt ? <span className="ml-1 text-xs font-normal text-faint">owed</span> : ''}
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
          )
        })}
      </div>
    </div>
  )
}

function Stat({ label, value, tone, big }: { label: string; value: string; tone: 'pos' | 'neg' | 'muted'; big?: boolean }) {
  const c = tone === 'pos' ? 'text-pos' : tone === 'neg' ? 'text-neg' : 'text-muted'
  return (
    <div className="card p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-faint">{label}</div>
      <div className={`${big ? 'text-2xl' : 'text-xl'} font-bold tabular-nums ${c}`}>{value}</div>
    </div>
  )
}
