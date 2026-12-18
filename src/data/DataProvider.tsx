import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from 'react'
import { Account, CustomCategory, RecurringBill, Transaction } from '../types'
import { subscribeAccounts, subscribeCategories, subscribeRecurring, subscribeTransactions } from './repo'
import { setCustomCategoryDefs } from '../lib/categories'

interface DataValue {
  uid: string
  accounts: Account[]
  transactions: Transaction[]
  recurring: RecurringBill[]
  categoryDefs: CustomCategory[]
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
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setLoaded(false)
    const unsubA = subscribeAccounts(uid, setAccounts)
    const unsubT = subscribeTransactions(uid, txs => { setTransactions(txs); setLoaded(true) })
    const unsubR = subscribeRecurring(uid, setRecurring)
    const unsubC = subscribeCategories(uid, defs => { setCategoryDefs(defs); setCustomCategoryDefs(defs) })
    return () => { unsubA(); unsubT(); unsubR(); unsubC() }
  }, [uid])

  const accountsById = useMemo(
    () => Object.fromEntries(accounts.map(a => [a.id, a])), [accounts])

  return (
    <DataCtx.Provider value={{ uid, accounts, transactions, recurring, categoryDefs, accountsById, loaded }}>
      {children}
    </DataCtx.Provider>
  )
}
