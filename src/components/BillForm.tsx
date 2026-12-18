import { useMemo, useState } from 'react'
import { Account, RecurringBill, Transaction } from '../types'
import { putRecurring, newId } from '../data/repo'
import { money } from '../lib/format'
import { CATEGORIES } from '../lib/categories'
import { Modal, field, labelCls, btn, btnGhost } from './Modal'

export function BillForm({ uid, accounts, transactions, existing, prefill, onClose }: {
  uid: string; accounts: Account[]; transactions: Transaction[]
  existing?: RecurringBill; prefill?: Partial<RecurringBill>; onClose: () => void
}) {
  const seed = existing ?? prefill ?? {}
  const [name, setName] = useState(seed.name ?? '')
  const [matchText, setMatchText] = useState(seed.matchText ?? '')
  const [accountId, setAccountId] = useState(seed.accountId ?? '')
  const [amount, setAmount] = useState(seed.amount != null ? String(seed.amount) : '')
  const [dayOfMonth, setDayOfMonth] = useState(seed.dayOfMonth != null ? String(seed.dayOfMonth) : '1')
  const [category, setCategory] = useState(seed.category ?? '')
  const [active, setActive] = useState(seed.active !== false)

  const active_ = accounts.filter(a => !a.archived)
  const recentExpenses = useMemo(
    () => transactions.filter(t => t.kind === 'expense')
      .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 25),
    [transactions])

  const prefillFrom = (tx: Transaction) => {
    if (tx.description) { setName(tx.description); setMatchText(tx.description) }
    if (tx.accountId) setAccountId(tx.accountId)
    setAmount(String(tx.amount))
    setDayOfMonth(String(Number(tx.date.slice(8, 10))))
    if (tx.category) setCategory(tx.category)
  }

  const day = Math.round(Number(dayOfMonth))
  const valid = name.trim() && matchText.trim() && accountId && Number(amount) > 0 && day >= 1 && day <= 31

  const save = async () => {
    const bill: RecurringBill = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      matchText: matchText.trim(),
      accountId,
      amount: Number(amount),
      dayOfMonth: day,
      category: category.trim() || undefined,
      active,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    }
    await putRecurring(uid, bill)
    onClose()
  }

  return (
    <Modal title={existing ? 'Edit bill' : 'Add recurring bill'} onClose={onClose}>
      <div className="space-y-3">
        {!existing && recentExpenses.length > 0 && (
          <div>
            <label className={labelCls}>Prefill from a recent transaction (optional)</label>
            <select className={field} defaultValue="" onChange={e => {
              const tx = recentExpenses.find(t => t.id === e.target.value)
              if (tx) prefillFrom(tx)
            }}>
              <option value="">— pick a transaction —</option>
              {recentExpenses.map(t => (
                <option key={t.id} value={t.id}>{(t.description || t.category || 'expense')} · {money(t.amount)} · {t.date}</option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Name</label>
            <input className={field} value={name} onChange={e => setName(e.target.value)} placeholder="Netflix" />
          </div>
          <div>
            <label className={labelCls}>Match text (in description)</label>
            <input className={field} value={matchText} onChange={e => setMatchText(e.target.value)} placeholder="NETFLIX" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className={labelCls}>Account</label>
            <select className={field} value={accountId} onChange={e => setAccountId(e.target.value)}>
              <option value="">—</option>
              {active_.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Expected amount</label>
            <input className={field} type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="15.99" />
          </div>
          <div>
            <label className={labelCls}>Due day</label>
            <input className={field} type="number" min={1} max={31} value={dayOfMonth} onChange={e => setDayOfMonth(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Category (optional)</label>
            <input className={field} value={category} onChange={e => setCategory(e.target.value)} placeholder="Subscriptions" list="ft-categories" />
            <datalist id="ft-categories">
              {CATEGORIES.filter(c => c.kind === 'spending').map(c => <option key={c.name} value={c.name} />)}
            </datalist>
          </div>
          <label className="flex items-center gap-2 pt-6 text-sm text-muted">
            <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> Active
          </label>
        </div>

        <p className="text-xs text-faint">We'll mark this paid automatically when a matching transaction (same account, description contains the match text) shows up this month — typed or imported.</p>

        <div className="flex justify-end gap-2 pt-1">
          <button className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btn} disabled={!valid} onClick={save}>{existing ? 'Save' : 'Add bill'}</button>
        </div>
      </div>
    </Modal>
  )
}
