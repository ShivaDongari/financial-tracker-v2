// FinTracker v2 — the ONE write path + live subscriptions. See spec §6.
// The UI never writes to Firestore directly; it goes through here.
// v2 data is isolated from v1 under users/{uid}/v2_accounts and /v2_transactions.

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { firestore } from '../firebase'
import { Account, CustomCategory, RecurringBill, Transaction } from '../types'

const accCol = (uid: string) => collection(firestore, 'users', uid, 'v2_accounts')
const txCol = (uid: string) => collection(firestore, 'users', uid, 'v2_transactions')
const billCol = (uid: string) => collection(firestore, 'users', uid, 'v2_recurring')
const catCol = (uid: string) => collection(firestore, 'users', uid, 'v2_categories')

export const newId = (): string => crypto.randomUUID()

// ---- live reads (real-time; drive derived balances in the UI) ----
export function subscribeAccounts(uid: string, cb: (accounts: Account[]) => void) {
  return onSnapshot(accCol(uid), snap => cb(snap.docs.map(d => d.data() as Account)))
}
export function subscribeTransactions(uid: string, cb: (txs: Transaction[]) => void) {
  return onSnapshot(txCol(uid), snap => cb(snap.docs.map(d => d.data() as Transaction)))
}
export function subscribeRecurring(uid: string, cb: (bills: RecurringBill[]) => void) {
  return onSnapshot(billCol(uid), snap => cb(snap.docs.map(d => d.data() as RecurringBill)))
}

// ---- the single write path ----
export async function putAccount(uid: string, account: Account): Promise<void> {
  await setDoc(doc(accCol(uid), account.id), account)
}
export async function putTransaction(uid: string, tx: Transaction): Promise<void> {
  await setDoc(doc(txCol(uid), tx.id), tx)
}
/** Bulk write (statement import). Firestore batches cap at 500 ops. */
export async function putTransactions(uid: string, txs: Transaction[]): Promise<void> {
  const col = txCol(uid)
  for (let i = 0; i < txs.length; i += 450) {
    const batch = writeBatch(firestore)
    for (const tx of txs.slice(i, i + 450)) batch.set(doc(col, tx.id), tx)
    await batch.commit()
  }
}
export async function removeAccount(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(accCol(uid), id))
}
export async function removeTransaction(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(txCol(uid), id))
}
/** Bulk delete (multi-select). Firestore batches cap at 500 ops. */
export async function removeTransactions(uid: string, ids: string[]): Promise<void> {
  const col = txCol(uid)
  for (let i = 0; i < ids.length; i += 450) {
    const batch = writeBatch(firestore)
    for (const id of ids.slice(i, i + 450)) batch.delete(doc(col, id))
    await batch.commit()
  }
}
export async function putRecurring(uid: string, bill: RecurringBill): Promise<void> {
  await setDoc(doc(billCol(uid), bill.id), bill)
}
export async function removeRecurring(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(billCol(uid), id))
}

// ISS-17 Phase 2: custom category definitions (doc id = name).
export function subscribeCategories(uid: string, cb: (cats: CustomCategory[]) => void) {
  return onSnapshot(catCol(uid), snap => cb(snap.docs.map(d => d.data() as CustomCategory)))
}
export async function putCategory(uid: string, cat: CustomCategory): Promise<void> {
  await setDoc(doc(catCol(uid), cat.name), cat)
}
export async function removeCategory(uid: string, name: string): Promise<void> {
  await deleteDoc(doc(catCol(uid), name))
}

/** Import dedup: has a transaction with this bank-provided id already landed? */
export async function transactionExists(uid: string, externalId: string): Promise<boolean> {
  const snap = await getDocs(query(txCol(uid), where('externalId', '==', externalId)))
  return !snap.empty
}
