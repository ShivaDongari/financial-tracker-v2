import { useState } from 'react'
import { Account, AccountType } from '../types'
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABEL, isCard, isDebt } from '../lib/accounts'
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

  const save = async () => {
    const account: Account = {
      id: existing?.id ?? newId(),
      name: name.trim(),
      type,
      institution: institution.trim() || undefined,
      openingBalance: Number(openingBalance) || 0,
      openingDate,
      creditLimit: isCard(type) && creditLimit ? Number(creditLimit) : undefined,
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
            <label className={labelCls}>Opening balance {isDebt(type) ? '(amount owed)' : ''}</label>
            <input className={field} type="number" value={openingBalance} onChange={e => setOpeningBalance(e.target.value)} />
          </div>
          <div>
            <label className={labelCls}>As of date</label>
            <input className={field} type="date" value={openingDate} onChange={e => setOpeningDate(e.target.value)} />
          </div>
        </div>
        {isCard(type) && (
          <div>
            <label className={labelCls}>Credit limit (optional)</label>
            <input className={field} type="number" value={creditLimit} onChange={e => setCreditLimit(e.target.value)} />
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
