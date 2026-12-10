import { useMemo, useState } from 'react'
import { useData } from '../data/DataProvider'
import { Transaction, TxKind } from '../types'
import { removeTransaction } from '../data/repo'
import { money, monthOf, monthLabel } from '../lib/format'
import { TransactionForm } from '../components/TransactionForm'
import { btn } from '../components/Modal'

export function TransactionsPage() {
  const { uid, accounts, transactions, accountsById } = useData()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [accFilter, setAccFilter] = useState('')
  const [kindFilter, setKindFilter] = useState<'' | TxKind>('')
  const [monthFilter, setMonthFilter] = useState('')
  const [catFilter, setCatFilter] = useState('')

  const months = useMemo(
    () => [...new Set(transactions.map(t => monthOf(t.date)))].sort().reverse(), [transactions])
  const categories = useMemo(
    () => [...new Set(transactions.map(t => t.category).filter(Boolean) as string[])].sort(), [transactions])

  const filtered = useMemo(() => transactions.filter(t => {
    if (accFilter && t.accountId !== accFilter && t.fromAccountId !== accFilter && t.toAccountId !== accFilter) return false
    if (kindFilter && t.kind !== kindFilter) return false
    if (monthFilter && monthOf(t.date) !== monthFilter) return false
    if (catFilter && t.category !== catFilter) return false
    return true
  }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)), [transactions, accFilter, kindFilter, monthFilter, catFilter])

  const label = (id?: string) => (id ? accountsById[id]?.name ?? '—' : '')
  const sel = 'rounded-lg border border-slate-600 bg-slate-950 px-2 py-1.5 text-sm'

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Transactions <span className="text-sm text-slate-500">({filtered.length})</span></h2>
        <button className={btn} onClick={() => setAdding(true)}>+ Add transaction</button>
      </div>

      <div className="flex flex-wrap gap-2">
        <select className={sel} value={accFilter} onChange={e => setAccFilter(e.target.value)}>
          <option value="">All accounts</option>
          {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select className={sel} value={kindFilter} onChange={e => setKindFilter(e.target.value as '' | TxKind)}>
          <option value="">All kinds</option>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
          <option value="transfer">Transfer</option>
        </select>
        <select className={sel} value={catFilter} onChange={e => setCatFilter(e.target.value)}>
          <option value="">All categories</option>
          {categories.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className={sel} value={monthFilter} onChange={e => setMonthFilter(e.target.value)}>
          <option value="">All months</option>
          {months.map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        {(accFilter || kindFilter || catFilter || monthFilter) && (
          <button className="text-xs text-slate-400 hover:text-slate-100"
            onClick={() => { setAccFilter(''); setKindFilter(''); setCatFilter(''); setMonthFilter('') }}>Clear</button>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <thead className="bg-slate-900 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Description</th>
              <th className="px-3 py-2 text-left">Kind</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2 text-left">Account(s)</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {filtered.map(t => (
              <tr key={t.id} className="hover:bg-slate-900/50">
                <td className="whitespace-nowrap px-3 py-2 text-slate-400">{t.date}{t.pending && <span title="pending"> ⏳</span>}</td>
                <td className="px-3 py-2">{t.description || <span className="text-slate-600">—</span>}{t.category && <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-xs text-slate-400">{t.category}</span>}</td>
                <td className="px-3 py-2 text-slate-400">{t.kind}</td>
                <td className={`px-3 py-2 text-right font-medium ${t.kind === 'income' ? 'text-emerald-400' : t.kind === 'expense' ? 'text-red-400' : 'text-slate-300'}`}>
                  {t.kind === 'income' ? '+' : t.kind === 'expense' ? '-' : ''}{money(t.amount)}
                </td>
                <td className="px-3 py-2 text-slate-400">{t.kind === 'transfer' ? `${label(t.fromAccountId)} → ${label(t.toAccountId)}` : label(t.accountId)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button onClick={() => setEditing(t)} className="text-xs text-slate-400 hover:text-slate-100">Edit</button>
                  <button onClick={() => { if (confirm('Delete this transaction?')) removeTransaction(uid, t.id) }} className="ml-3 text-xs text-red-400 hover:text-red-300">Delete</button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No transactions{transactions.length > 0 ? ' match the filters' : ' yet'}.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {adding && <TransactionForm uid={uid} accounts={accounts} onClose={() => setAdding(false)} />}
      {editing && <TransactionForm uid={uid} accounts={accounts} existing={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
