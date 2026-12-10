import { useState } from 'react'
import { useData } from '../data/DataProvider'
import { Account } from '../types'
import { balance, isDebt, netWorth } from '../calc/balances'
import { ACCOUNT_TYPE_LABEL } from '../lib/accounts'
import { putAccount, removeAccount } from '../data/repo'
import { money } from '../lib/format'
import { AccountForm } from '../components/AccountForm'
import { btn } from '../components/Modal'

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
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-4">
        <Stat label="Net worth" value={money(nw)} tone={nw >= 0 ? 'pos' : 'neg'} big />
        <Stat label="Assets" value={money(totalAssets)} tone="pos" />
        <Stat label="Debt" value={money(totalDebt)} tone={totalDebt > 0 ? 'neg' : 'muted'} />
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Accounts</h2>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-slate-400">
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> Show archived
          </label>
          <button className={btn} onClick={() => setAdding(true)}>+ Add account</button>
        </div>
      </div>

      <AccountGroup title="Assets" accounts={assets} transactions={transactions}
        uid={uid} onEdit={setEditing} />
      <AccountGroup title="Debts" accounts={debts} transactions={transactions}
        uid={uid} onEdit={setEditing} />

      {visible.length === 0 && <p className="text-slate-500">No accounts yet — add your first one.</p>}

      {adding && <AccountForm uid={uid} onClose={() => setAdding(false)} />}
      {editing && <AccountForm uid={uid} existing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function AccountGroup({ title, accounts, transactions, uid, onEdit }: {
  title: string; accounts: Account[]; transactions: ReturnType<typeof useData>['transactions']
  uid: string; onEdit: (a: Account) => void
}) {
  if (accounts.length === 0) return null
  return (
    <div>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</h3>
      <div className="divide-y divide-slate-800 rounded-xl border border-slate-800 bg-slate-900">
        {accounts.map(a => {
          const b = balance(a, transactions)
          return (
            <div key={a.id} className={`flex items-center justify-between px-4 py-3 ${a.archived ? 'opacity-50' : ''}`}>
              <div>
                <div className="font-medium">{a.name} {a.archived && <span className="text-xs text-slate-500">(archived)</span>}</div>
                <div className="text-xs text-slate-500">{ACCOUNT_TYPE_LABEL[a.type]}{a.institution ? ` · ${a.institution}` : ''}</div>
              </div>
              <div className="flex items-center gap-3">
                <div className={`text-right font-semibold ${b >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {money(b)}{isDebt(a.type) ? <span className="ml-1 text-xs font-normal text-slate-500">owed</span> : ''}
                </div>
                <button onClick={() => onEdit(a)} className="text-xs text-slate-400 hover:text-slate-100">Edit</button>
                <button
                  onClick={() => putAccount(uid, { ...a, archived: !a.archived })}
                  className="text-xs text-slate-400 hover:text-slate-100"
                >{a.archived ? 'Restore' : 'Archive'}</button>
                <button
                  onClick={() => { if (confirm(`Delete “${a.name}”? Its transactions stay but will be orphaned.`)) removeAccount(uid, a.id) }}
                  className="text-xs text-red-400 hover:text-red-300"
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
  const c = tone === 'pos' ? 'text-emerald-400' : tone === 'neg' ? 'text-red-400' : 'text-slate-300'
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`${big ? 'text-2xl' : 'text-xl'} font-bold ${c}`}>{value}</div>
    </div>
  )
}
