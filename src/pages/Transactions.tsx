import { useEffect, useMemo, useState } from 'react'
import { useData } from '../data/DataProvider'
import { Transaction, TxKind } from '../types'
import { trashTransactions, TRASH_RETENTION_DAYS } from '../data/repo'
import { money, monthOf, monthLabel, shortDate } from '../lib/format'
import { categoryMeta } from '../lib/categories'
import { CategorySticker } from '../lib/stickers'
import { MerchantLogo, brandDomain } from '../components/MerchantLogo'
import { TransactionForm } from '../components/TransactionForm'
import { ImportModal } from '../components/ImportModal'
import { consumeBankSync, BankSyncTx } from '../import/bankSync'
import { CounterpartiesModal } from '../components/CounterpartiesModal'
import { CategoriesModal } from '../components/CategoriesModal'
import { TrashModal } from '../components/TrashModal'

export function TransactionsPage() {
  const { uid, accounts, transactions, accountsById, trash } = useData()
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  const [showTrash, setShowTrash] = useState(false)
  // ISS-18: a FinTracker Sync extension payload (captured at startup) opens the importer seeded.
  const [bankSyncSeed, setBankSyncSeed] = useState<BankSyncTx[] | null>(null)
  const [managingPeople, setManagingPeople] = useState(false)
  const [managingCats, setManagingCats] = useState(false)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [accFilter, setAccFilter] = useState('')
  const [kindFilter, setKindFilter] = useState<'' | TxKind>('')
  const [monthFilter, setMonthFilter] = useState('')
  const [catFilter, setCatFilter] = useState('')
  // Multi-select for bulk actions (scoped to the currently visible/filtered rows).
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const seed = consumeBankSync()
    if (seed) { setBankSyncSeed(seed); setImporting(true) }
  }, [])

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

  const existingExternalIds = useMemo(
    () => new Set(transactions.map(t => t.externalId).filter(Boolean) as string[]), [transactions])
  const existingTransfers = useMemo(
    () => transactions.filter(t => t.kind === 'transfer'), [transactions])

  // Keep the selection scoped to what's visible: drop any selected rows the filters hide.
  useEffect(() => {
    const visible = new Set(filtered.map(t => t.id))
    setSelected(prev => {
      const next = new Set<string>()
      prev.forEach(id => { if (visible.has(id)) next.add(id) })
      return next.size === prev.size ? prev : next
    })
  }, [filtered])

  const allSelected = filtered.length > 0 && filtered.every(t => selected.has(t.id))
  const someSelected = selected.size > 0 && !allSelected
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(filtered.map(t => t.id)))
  const toggleOne = (id: string) =>
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n })
  const bulkDelete = async () => {
    const rows = filtered.filter(t => selected.has(t.id))
    if (rows.length === 0) return
    if (!confirm(`Move ${rows.length} transaction${rows.length > 1 ? 's' : ''} to trash? You can restore within ${TRASH_RETENTION_DAYS} days.`)) return
    setDeleting(true)
    try {
      await trashTransactions(uid, rows)
      setSelected(new Set())
    } finally {
      setDeleting(false)
    }
  }

  const label = (id?: string) => (id ? accountsById[id]?.name ?? '—' : '')
  const sel = 'rounded-lg border border-track bg-[var(--field-bg)] px-2 py-1.5 text-sm text-ink outline-none focus:border-accent'

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-ink">Transactions <span className="text-sm text-faint">({filtered.length})</span></h2>
        <div className="flex items-center gap-2">
          <button className="btn-ghost" onClick={() => setManagingCats(true)}>Categories</button>
          <button className="btn-ghost" onClick={() => setManagingPeople(true)}>People</button>
          <button className="btn-ghost" onClick={() => setShowTrash(true)}>Trash{trash.length ? ` (${trash.length})` : ''}</button>
          <button className="btn-ghost" onClick={() => setImporting(true)}>Import</button>
          <button className="btn" onClick={() => setAdding(true)}>+ Add transaction</button>
        </div>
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
          <button className="text-xs text-muted hover:text-ink"
            onClick={() => { setAccFilter(''); setKindFilter(''); setCatFilter(''); setMonthFilter('') }}>Clear</button>
        )}
      </div>

      {selected.size > 0 && (
        <div className="flex items-center justify-between rounded-lg border border-track bg-[var(--chip)] px-3 py-2 text-sm">
          <span className="text-ink">{selected.size} selected</span>
          <div className="flex items-center gap-4">
            <button className="text-xs text-muted hover:text-ink" onClick={() => setSelected(new Set())}>Clear</button>
            <button className="text-xs font-medium text-neg hover:opacity-80 disabled:opacity-50"
              disabled={deleting} onClick={bulkDelete}>
              {deleting ? 'Deleting…' : `Delete ${selected.size} selected`}
            </button>
          </div>
        </div>
      )}

      <div className="card overflow-hidden !p-0">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase text-faint">
            <tr className="border-b border-track">
              <th className="px-3 py-2.5 text-left">
                <input type="checkbox" aria-label="Select all"
                  checked={allSelected}
                  ref={el => { if (el) el.indeterminate = someSelected }}
                  onChange={toggleAll}
                  style={{ accentColor: 'var(--accent)' }}
                  className="h-4 w-4 cursor-pointer align-middle" />
              </th>
              <th className="px-3 py-2.5 text-left font-semibold">Date</th>
              <th className="px-3 py-2.5 text-left font-semibold">Description</th>
              <th className="px-3 py-2.5 text-left font-semibold">Kind</th>
              <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
              <th className="px-3 py-2.5 text-left font-semibold">Account(s)</th>
              <th className="px-3 py-2.5"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-track">
            {filtered.map(t => (
              <tr key={t.id} className={`hover:bg-[var(--chip)] ${selected.has(t.id) ? 'bg-[var(--chip)]' : ''}`}>
                <td className="px-3 py-2.5">
                  <input type="checkbox" aria-label="Select transaction"
                    checked={selected.has(t.id)}
                    onChange={() => toggleOne(t.id)}
                    style={{ accentColor: 'var(--accent)' }}
                    className="h-4 w-4 cursor-pointer align-middle" />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-muted">{shortDate(t.date)}{t.pending && <span title="pending"> ⏳</span>}</td>
                <td className="px-3 py-2.5 text-ink">
                  <div className="flex items-center gap-2.5">
                    {t.kind !== 'transfer' && brandDomain(t.description)
                      ? <MerchantLogo name={t.description} size={26} />
                      : <CategorySticker category={t.category} kind={t.kind} size={26} radius={8} />}
                    <span className="min-w-0">
                      {t.description || <span className="text-faint">—</span>}
                      {t.category && <CatChip name={t.category} />}
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2.5 capitalize text-muted">{t.kind}</td>
                <td className={`px-3 py-2.5 text-right font-medium tabular-nums ${t.kind === 'income' ? 'text-pos' : t.kind === 'expense' ? 'text-neg' : 'text-muted'}`}>
                  {t.kind === 'income' ? '+' : t.kind === 'expense' ? '-' : ''}{money(t.amount)}
                </td>
                <td className="px-3 py-2.5 text-muted">{t.kind === 'transfer' ? `${label(t.fromAccountId)} → ${label(t.toAccountId)}` : label(t.accountId)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right">
                  <button onClick={() => setEditing(t)} className="text-xs text-muted hover:text-ink">Edit</button>
                  <button onClick={() => trashTransactions(uid, [t])} className="ml-3 text-xs text-neg hover:opacity-80" title={`Moves to trash — restorable for ${TRASH_RETENTION_DAYS} days`}>Delete</button>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={7} className="px-3 py-8 text-center text-faint">No transactions{transactions.length > 0 ? ' match the filters' : ' yet'}.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {adding && <TransactionForm uid={uid} accounts={accounts} onClose={() => setAdding(false)} />}
      {editing && <TransactionForm uid={uid} accounts={accounts} existing={editing} onClose={() => setEditing(null)} />}
      {importing && <ImportModal uid={uid} accounts={accounts} existing={existingExternalIds} existingTransfers={existingTransfers} seed={bankSyncSeed} onClose={() => { setImporting(false); setBankSyncSeed(null) }} />}
      {managingPeople && <CounterpartiesModal uid={uid} accounts={accounts} transactions={transactions} onClose={() => setManagingPeople(false)} />}
      {managingCats && <CategoriesModal uid={uid} transactions={transactions} onClose={() => setManagingCats(false)} />}
      {showTrash && <TrashModal onClose={() => setShowTrash(false)} />}
    </div>
  )
}

function CatChip({ name }: { name: string }) {
  const { color } = categoryMeta(name)
  return (
    <span className="ml-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ background: 'var(--chip)', color: 'var(--text2)' }}>
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />{name}
    </span>
  )
}
