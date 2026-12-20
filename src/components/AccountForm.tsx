import { useState } from 'react'
import { Account, AccountType } from '../types'
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABEL, isCard, isDebt, isSettlement } from '../lib/accounts'
import { putAccount, newId } from '../data/repo'
import { todayISO } from '../lib/format'
import { Modal, field, labelCls, btn, btnGhost } from './Modal'

export function AccountForm({ uid, existing, onClose }: { uid: string; existing?: Account; onClose: () => void }) {
  const [name, setName] = useState(existing?.name ?? '')
  const [type, setType] = useState<AccountType>(existing?.type ?? 'checking')
  const [institution, setInstitution] = useState(existing?.institution ?? '')
  const [openingBalance, setOpeningBalance] = useState(String(existing?.openingBalance ?? 0))
  const [openingDate, setOpeningDate] = useState(existing?.openingDate ?? todayISO())
  const [creditLimit, setCreditLimit] = useState(String(existing?.creditLimit ?? ''))
  const [statementDay, setStatementDay] = useState(String(existing?.statementDay ?? ''))
  const [dueDay, setDueDay] = useState(String(existing?.dueDay ?? ''))
  const [minimumDue, setMinimumDue] = useState(String(existing?.minimumDue ?? ''))

  const dayOrUndef = (s: string) => {
    const n = Math.round(Number(s))
    return isCard(type) && n >= 1 && n <= 31 ? n : undefined
  }

  const save = async () => {
    const account: Account = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      type,
      institution: institution.trim() || undefined,
      openingBalance: Number(openingBalance) || 0,
      openingDate,
      creditLimit: isCard(type) && creditLimit ? Number(creditLimit) : undefined,
      statementDay: dayOrUndef(statementDay),
      dueDay: dayOrUndef(dueDay),
      minimumDue: isCard(type) && minimumDue ? Number(minimumDue) : undefined,
      archived: existing?.archived,
    }
    await putAccount(uid, account)
    onClose()
  }

  return (
    <Modal title={existing ? 'Edit account' : 'Add account'} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <label className={labelCls}>Name</label>
          <input className={field} value={name} onChange={e => setName(e.target.value)} placeholder="Chase Checking" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Type</label>
            <select className={field} value={type} onChange={e => setType(e.target.value as AccountType)}>
              {ACCOUNT_TYPES.map(t => <option key={t} value={t}>{ACCOUNT_TYPE_LABEL[t]}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Institution (optional)</label>
            <input className={field} value={institution} onChange={e => setInstitution(e.target.value)} placeholder="Chase" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Opening balance {isDebt(type) ? '(amount owed)' : isSettlement(type) ? '(+ in your favor / − you owe)' : ''}</label>
            <input className={field} type="number" value={openingBalance} onChange={e => setOpeningBalance(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>As of date</label>
            <input className={field} type="date" value={openingDate} onChange={e => setOpeningDate(e.target.value)} />
          </div>
        </div>
        {isCard(type) && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={labelCls}>Credit limit</label>
                <input className={field} type="number" value={creditLimit} onChange={e => setCreditLimit(e.target.value)} placeholder="5000" />
              </div>
              <div>
                <label className={labelCls}>Statement day</label>
                <input className={field} type="number" min={1} max={31} value={statementDay} onChange={e => setStatementDay(e.target.value)} placeholder="10" />
              </div>
              <div>
                <label className={labelCls}>Due day</label>
                <input className={field} type="number" min={1} max={31} value={dueDay} onChange={e => setDueDay(e.target.value)} placeholder="28" />
              </div>
            </div>
            <div>
              <label className={labelCls}>Minimum payment due</label>
              <input className={field} type="number" value={minimumDue} onChange={e => setMinimumDue(e.target.value)} placeholder="35" />
              <p className="mt-1 text-[11px] text-faint">From your latest statement. The statement balance &amp; due date are worked out from the ledger.</p>
            </div>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button className={btnGhost} onClick={onClose}>Cancel</button>
          <button className={btn} disabled={!name.trim()} onClick={save}>{existing ? 'Save' : 'Add'}</button>
        </div>
      </div>
    </Modal>
  )
}
