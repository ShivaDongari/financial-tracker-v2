import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react'
import { Account, CustomCategory, RecurringBill, Transaction, TrashedTransaction } from '../types'
import { subscribeAccounts, subscribeCategories, subscribeRecurring, subscribeTransactions, subscribeTrash, purgeTrash, TRASH_RETENTION_DAYS } from './repo'
import { setCustomCategoryDefs } from '../lib/categories'

interface DataValue {
  uid: string
  accounts: Account[]
  transactions: Transaction[]
  recurring: RecurringBill[]
  categoryDefs: CustomCategory[]
  trash: TrashedTransaction[]
  accountsById: Record<string, Account>
  loaded: boolean
}

const DataCtx = createContext<DataValue>(null as unknown as DataValue)
export const useData = () => useContext(DataCtx)

export function DataProvider({ uid, children }: { uid: string; children: ReactNode }) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [recurring, setRecurring] = useState<RecurringBill[]>([])
  const [categoryDefs, setCategoryDefs] = useState<CustomCategory[]>([])
  const [trash, setTrash] = useState<TrashedTransaction[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setLoaded(false)
    const unsubA = subscribeAccounts(uid, setAccounts)
    const unsubT = subscribeTransactions(uid, txs => { setTransactions(txs); setLoaded(true) })
    const unsubR = subscribeRecurring(uid, setRecurring)
    const unsubC = subscribeCategories(uid, defs => { setCategoryDefs(defs); setCustomCategoryDefs(defs) })
    const unsubTr = subscribeTrash(uid, items => {
      setTrash(items)
      // No server to run a TTL, so purge expired trash whenever it loads/changes.
      const cutoff = Date.now() - TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000
      const expired = items.filter(it => Date.parse(it.deletedAt) < cutoff).map(it => it.id)
      if (expired.length) purgeTrash(uid, expired)
    })
    return () => { unsubA(); unsubT(); unsubR(); unsubC(); unsubTr() }
  }, [uid])

  const accountsById = useMemo(
    () => Object.fromEntries(accounts.map(a => [a.id, a])), [accounts])

  return (
    <DataCtx.Provider value={{ uid, accounts, transactions, recurring, categoryDefs, trash, accountsById, loaded }}>
      {children}
    </DataCtx.Provider>
  )
}
