import { useState } from 'react'
import { Account, Transaction, TxKind } from '../types'
import { putTransaction, newId } from '../data/repo'
import { todayISO } from '../lib/format'
import { Modal, field, labelCls, btn, btnGhost } from './Modal'
import { CATEGORIES } from '../lib/categories'

export function TransactionForm({ uid, accounts, existing, prefill, onClose }: {
  uid: string; accounts: Account[]; existing?: Transaction; prefill?: Partial<Transaction>; onClose: () => void
}) {
  const seed = existing ?? prefill ?? {}
  const [kind, setKind] = useState<TxKind>(seed.kind ?? 'expense')
  const [amount, setAmount] = useState(seed.amount != null ? String(seed.amount) : '')
  const [date, setDate] = useState(seed.date ?? todayISO())
  const [description, setDescription] = useState(seed.description ?? '')
  const [category, setCategory] = useState(seed.category ?? '')
  const [accountId, setAccountId] = useState(seed.accountId ?? '')
  const [fromAccountId, setFromAccountId] = useState(seed.fromAccountId ?? '')
  const [toAccountId, setToAccountId] = useState(seed.toAccountId ?? '')
  const [counterparty, setCounterparty] = useState(seed.counterparty ?? '')
  const [pending, setPending] = useState(seed.pending ?? false)

  const active = accounts.filter(a => !a.archived)
  const opts = active.map(a => <option key={a.id} value={a.id}>{a.name}</option>)

  const valid = Number(amount) > 0 && (kind === 'transfer'
    ? fromAccountId && toAccountId && fromAccountId !== toAccountId
    : !!accountId)

  const save = async () => {
    const base = {
      id: existing?.id ?? newId(),
      date, kind, description: description.trim(),
      amount: Number(amount),
      pending: pending || undefined,
      counterparty: counterparty.trim() || undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
      externalId: existing?.externalId,
      importBatchId: existing?.importBatchId,
    }
    const tx: Transaction = kind === 'transfer'
      ? { ...base, fromAccountId, toAccountId }
      : { ...base, accountId, category: category.trim() || undefined }
    await putTransaction(uid, tx)
    onClose()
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
                  {CATEGORIES.filter(c => kind === 'income' ? c.kind === 'income' : c.kind === 'spending').map(c => (
                    <option key={c.name} value={c.name} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.filter(c => kind === 'income' ? c.kind === 'income' : c.kind === 'spending').map(c => {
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
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Counterparty (optional)</label>
            <input className={field} value={counterparty} onChange={e => setCounterparty(e.target.value)} placeholder="Alex" />
          </div>
          <label className="flex items-center gap-2 pt-6 text-sm text-slate-300">
            <input type="checkbox" checked={pending} onChange={e => setPending(e.target.checked)} /> Pending
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btn} disabled={!valid} onClick={save}>{existing ? 'Save' : 'Add'}</button>
        </div>
      </div>
    </Modal>
  )
}
