import { useMemo, useState } from 'react'
import { Account, Transaction, TxKind } from '../types'
import { putTransaction, putAccount, newId } from '../data/repo'
import { todayISO } from '../lib/format'
import { accountsMissingTx } from '../calc/balances'
import { Modal, field, labelCls, btn, btnGhost } from './Modal'
import { categoryMeta, definedCategories, canonicalCategoryName } from '../lib/categories'
import { useData } from '../data/DataProvider'
import { listCounterparties, canonicalCounterparty } from '../lib/counterparties'
import { customCategoriesInUse } from '../lib/categoryAdmin'

export function TransactionForm({ uid, accounts, existing, prefill, onClose }: {
  uid: string; accounts: Account[]; existing?: Transaction; prefill?: Partial<Transaction>; onClose: () => void
}) {
  const seed = existing ?? prefill ?? {}
  const [kind, setKind] = useState<TxKind>(seed.kind ?? 'expense')
  const [amount, setAmount] = useState(seed.amount != null ? String(seed.amount) : '')
  const [date, setDate] = useState(seed.date ?? todayISO())
  const [description, setDescription] = useState(seed.description ?? '')
  const [category, setCategory] = useState(seed.category ?? '')
  const [subcategory, setSubcategory] = useState(seed.subcategory ?? '')
  const [accountId, setAccountId] = useState(seed.accountId ?? '')
  const [fromAccountId, setFromAccountId] = useState(seed.fromAccountId ?? '')
  const [toAccountId, setToAccountId] = useState(seed.toAccountId ?? '')
  const [counterparty, setCounterparty] = useState(seed.counterparty ?? '')
  const [incomeType, setIncomeType] = useState<'earned' | 'unearned'>(seed.incomeType ?? 'earned')
  const [pending, setPending] = useState(seed.pending ?? false)
  // ISS-4: accounts whose opening date is after this tx's date would silently drop it.
  const [warn, setWarn] = useState<{ tx: Transaction; missing: Account[] } | null>(null)

  const active = accounts.filter(a => !a.archived)
  const opts = active.map(a => <option key={a.id} value={a.id}>{a.name}</option>)

  // Suggest counterparties already used, so names stay consistent (no new spelling variants).
  const { transactions, categoryDefs } = useData()
  const counterpartyOptions = useMemo(() => listCounterparties(transactions).map(s => s.name), [transactions])
  // ISS-17: chips = presets + user-defined categories (color/icon/kind from the store),
  // plus any in-use custom category not yet defined.
  const customCats = useMemo(() => customCategoriesInUse(transactions), [transactions])
  const chipCats = useMemo(() => {
    const base = definedCategories(kind === 'income' ? 'income' : 'spending')
      .map(c => ({ name: c.name, color: c.color, icon: c.icon }))
    const seen = new Set(base.map(c => c.name.toLowerCase()))
    const extra = kind === 'expense'
      ? customCats.filter(n => !seen.has(n.toLowerCase())).map(n => { const m = categoryMeta(n); return { name: n, color: m.color, icon: m.icon } })
      : []
    return [...base, ...extra]
  }, [kind, customCats, categoryDefs])
  // ISS-9: suggest subcategories already used within the chosen category.
  const subcatOptions = useMemo(() => {
    const cat = category.trim().toLowerCase()
    if (!cat) return []
    const set = new Set<string>()
    for (const t of transactions) {
      if ((t.category ?? '').toLowerCase() === cat && t.subcategory?.trim()) set.add(t.subcategory.trim())
    }
    return [...set].sort()
  }, [transactions, category])

  const valid = Number(amount) > 0 && (kind === 'transfer'
    ? fromAccountId && toAccountId && fromAccountId !== toAccountId
    : !!accountId)

  const buildTx = (): Transaction => {
    // ISS-24: snap counterparty/category to an existing spelling (case/space-insensitive) so a
    // case-only variant can't create a duplicate of a name already on file.
    const cp = canonicalCounterparty(counterparty, counterpartyOptions)
    const cat = canonicalCategoryName(category, customCats)
    const base = {
      id: existing?.id ?? newId(),
      date, kind, description: description.trim(),
      amount: Number(amount),
      pending: pending || undefined,
      counterparty: cp || undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      externalId: existing?.externalId,
      importBatchId: existing?.importBatchId,
    }
    if (kind === 'transfer') return { ...base, fromAccountId, toAccountId }
    const single = {
      ...base, accountId,
      category: cat || undefined,
      subcategory: (cat && subcategory.trim()) || undefined,
    }
    return kind === 'income' ? { ...single, incomeType } : single
  }

  // Write the tx, optionally backdating the given accounts' opening date to the tx date
  // so the leg actually counts (ISS-4).
  const commit = async (tx: Transaction, backdateIds: string[] = []) => {
    for (const id of backdateIds) {
      const a = accounts.find(x => x.id === id)
      if (a && tx.date < a.openingDate) await putAccount(uid, { ...a, openingDate: tx.date })
    }
    await putTransaction(uid, tx)
    onClose()
  }

  const save = async () => {
    const tx = buildTx()
    const missing = accountsMissingTx(tx, accounts)
    if (missing.length) { setWarn({ tx, missing }); return } // confirm before a silent drop
    await commit(tx)
  }

  return (
    <Modal title={existing ? 'Edit transaction' : 'Add transaction'} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={labelCls}>Kind</label>
            <select className={field} value={kind} onChange={e => setKind(e.target.value as TxKind)}>
              <option value="expense">Expense</option>
              <option value="income">Income</option>
              <option value="transfer">Transfer / Loan</option>
            </select>
          </div>
          <div>
            <label className={labelCls}>Amount</label>
            <input className={field} type="number" value={amount} onChange={e => setAmount(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>Date</label>
            <input className={field} type="date" value={date} onChange={e => setDate(e.target.value)} />
          </div>
        </div>

        <div>
          <label className={labelCls}>Description</label>
          <input className={field} value={description} onChange={e => setDescription(e.target.value)} placeholder="Trader Joe's" />
        </div>

        {kind === 'transfer' ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>From</label>
                <select className={field} value={fromAccountId} onChange={e => setFromAccountId(e.target.value)}>
                  <option value="">—</option>{opts}
                </select>
              </div>
              <div>
                <label className={labelCls}>To</label>
                <select className={field} value={toAccountId} onChange={e => setToAccountId(e.target.value)}>
                  <option value="">—</option>{opts}
                </select>
              </div>
            </div>
            <p className="text-xs text-slate-500">Lending to a friend? Make a “receivable” account for them and transfer into it.</p>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Account</label>
                <select className={field} value={accountId} onChange={e => setAccountId(e.target.value)}>
                  <option value="">—</option>{opts}
                </select>
              </div>
              <div>
                <label className={labelCls}>Category</label>
                <input className={field} value={category} onChange={e => setCategory(e.target.value)} placeholder="Pick below or type your own" list="ft-categories" />
                <datalist id="ft-categories">
                  {chipCats.map(c => <option key={c.name} value={c.name} />)}
                </datalist>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {chipCats.map(c => {
                const selected = category.trim().toLowerCase() === c.name.toLowerCase()
                return (
                  <button
                    type="button"
                    key={c.name}
                    onClick={() => setCategory(selected ? '' : c.name)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs transition ${selected ? 'border-accent bg-accent/15 text-accent' : 'border-track text-muted hover:border-accent/50'}`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                    {c.icon} {c.name}
                  </button>
                )
              })}
            </div>
            {category.trim() && (
              <div>
                <label className={labelCls}>Subcategory <span className="text-faint">(optional)</span></label>
                <input className={field} value={subcategory} onChange={e => setSubcategory(e.target.value)} placeholder="e.g. Gas, Coffee, Rent" list="ft-subcats" />
                <datalist id="ft-subcats">{subcatOptions.map(s => <option key={s} value={s} />)}</datalist>
              </div>
            )}
            {kind === 'income' && (
              <div>
                <label className={labelCls}>Income type</label>
                <div className="flex gap-2">
                  {([['earned', 'Earned', 'salary, work'], ['unearned', 'Unearned', 'gift, refund, interest']] as const).map(([val, title, hint]) => (
                    <button
                      type="button"
                      key={val}
                      onClick={() => setIncomeType(val)}
                      className={`flex-1 rounded-lg border px-3 py-2 text-left text-xs transition ${incomeType === val ? 'border-accent bg-accent/15 text-accent' : 'border-track text-muted hover:border-accent/50'}`}
                    >
                      <div className="font-semibold">{title}</div>
                      <div className="text-[11px] opacity-70">{hint}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Counterparty (optional)</label>
            <input className={field} value={counterparty} onChange={e => setCounterparty(e.target.value)} placeholder="Alex" list="ft-counterparties" />
            <datalist id="ft-counterparties">
              {counterpartyOptions.map(n => <option key={n} value={n} />)}
            </datalist>
          </div>
          <label className="flex items-center gap-2 pt-6 text-sm text-slate-300">
            <input type="checkbox" checked={pending} onChange={e => setPending(e.target.checked)} /> Pending
          </label>
        </div>

        {warn ? (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p className="font-medium text-amber-300">⚠ This transaction won’t count yet</p>
            <p className="mt-1 text-muted">
              <span className="text-ink">{warn.missing.map(a => a.name).join(', ')}</span>{' '}
              {warn.missing.length > 1 ? 'were opened' : 'was opened'} after {warn.tx.date}, so this {warn.tx.kind} would be
              dropped from {warn.missing.length > 1 ? 'their' : 'its'} balance until the opening date is moved back.
              Backdate the opening date to {warn.tx.date} so it counts?
            </p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button className={btnGhost} onClick={() => setWarn(null)}>Back</button>
              <button className={btnGhost} onClick={() => commit(warn.tx)}>Save anyway</button>
              <button className={btn} onClick={() => commit(warn.tx, warn.missing.map(a => a.id))}>Backdate &amp; save</button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2 pt-2">
            <button className={btnGhost} onClick={onClose}>Cancel</button>
            <button className={btn} disabled={!valid} onClick={save}>{existing ? 'Save' : 'Add'}</button>
          </div>
        )}
      </div>
    </Modal>
  )
}
