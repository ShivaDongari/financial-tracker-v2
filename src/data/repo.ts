// FinTracker v2 — the ONE write path + live subscriptions. See spec §6.
// The UI never writes to Firestore directly; it goes through here.
// In demo mode every function uses an in-memory store instead, so Firestore is never touched.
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
import { isDemo } from '../demo/mode'
import { demoStore } from '../demo/store'
import { Account, CustomCategory, RecurringBill, Transaction, TrashedTransaction } from '../types'

const accCol = (uid: string) => collection(firestore, 'users', uid, 'v2_accounts')
const txCol = (uid: string) => collection(firestore, 'users', uid, 'v2_transactions')
const billCol = (uid: string) => collection(firestore, 'users', uid, 'v2_recurring')
const catCol = (uid: string) => collection(firestore, 'users', uid, 'v2_categories')
const trashCol = (uid: string) => collection(firestore, 'users', uid, 'v2_trash')

/** How long a deleted transaction is kept before it auto-purges (client-side; no server). */
export const TRASH_RETENTION_DAYS = 3

export const newId = (): string => crypto.randomUUID()

// ---- live reads (real-time; drive derived balances in the UI) ----
export function subscribeAccounts(uid: string, cb: (accounts: Account[]) => void) {
  if (isDemo) return demoStore().accounts.subscribe(cb)
  return onSnapshot(accCol(uid), snap => cb(snap.docs.map(d => d.data() as Account)))
}
export function subscribeTransactions(uid: string, cb: (txs: Transaction[]) => void) {
  if (isDemo) return demoStore().transactions.subscribe(cb)
  return onSnapshot(txCol(uid), snap => cb(snap.docs.map(d => d.data() as Transaction)))
}
export function subscribeRecurring(uid: string, cb: (bills: RecurringBill[]) => void) {
  if (isDemo) return demoStore().recurring.subscribe(cb)
  return onSnapshot(billCol(uid), snap => cb(snap.docs.map(d => d.data() as RecurringBill)))
}

// ---- the single write path ----
export async function putAccount(uid: string, account: Account): Promise<void> {
  if (isDemo) return demoStore().accounts.put([account])
  await setDoc(doc(accCol(uid), account.id), account)
}
export async function putTransaction(uid: string, tx: Transaction): Promise<void> {
  if (isDemo) return demoStore().transactions.put([tx])
  await setDoc(doc(txCol(uid), tx.id), tx)
}
/** Bulk write (statement import). Firestore batches cap at 500 ops. */
export async function putTransactions(uid: string, txs: Transaction[]): Promise<void> {
  if (isDemo) return demoStore().transactions.put(txs)
  const col = txCol(uid)
  for (let i = 0; i < txs.length; i += 450) {
    const batch = writeBatch(firestore)
    for (const tx of txs.slice(i, i + 450)) batch.set(doc(col, tx.id), tx)
    await batch.commit()
  }
}
export async function removeAccount(uid: string, id: string): Promise<void> {
  if (isDemo) return demoStore().accounts.remove([id])
  await deleteDoc(doc(accCol(uid), id))
}
export async function removeTransaction(uid: string, id: string): Promise<void> {
  if (isDemo) return demoStore().transactions.remove([id])
  await deleteDoc(doc(txCol(uid), id))
}

// ---- trash (soft delete): see TrashedTransaction. Held in v2_trash, auto-purged after 3 days. ----
export function subscribeTrash(uid: string, cb: (items: TrashedTransaction[]) => void) {
  if (isDemo) return demoStore().trash.subscribe(cb)
  return onSnapshot(trashCol(uid), snap => cb(snap.docs.map(d => d.data() as TrashedTransaction)))
}

/** Soft-delete: move transactions out of the ledger into the trash, stamped with the delete time.
 *  Each row is 2 ops (write trash + delete ledger), so chunk at 220 to stay under the 500-op cap. */
export async function trashTransactions(uid: string, txs: Transaction[], at = new Date().toISOString()): Promise<void> {
  if (isDemo) {
    demoStore().trash.put(txs.map(t => ({ ...t, deletedAt: at })))
    return demoStore().transactions.remove(txs.map(t => t.id))
  }
  const tx = txCol(uid), tr = trashCol(uid)
  for (let i = 0; i < txs.length; i += 220) {
    const batch = writeBatch(firestore)
    for (const t of txs.slice(i, i + 220)) {
      batch.set(doc(tr, t.id), { ...t, deletedAt: at })
      batch.delete(doc(tx, t.id))
    }
    await batch.commit()
  }
}

/** Restore trashed rows back into the ledger (drops the deletedAt stamp). */
export async function restoreTransactions(uid: string, items: TrashedTransaction[]): Promise<void> {
  if (isDemo) {
    demoStore().transactions.put(items.map(({ deletedAt: _deletedAt, ...t }) => t))
    return demoStore().trash.remove(items.map(t => t.id))
  }
  const tx = txCol(uid), tr = trashCol(uid)
  for (let i = 0; i < items.length; i += 220) {
    const batch = writeBatch(firestore)
    for (const it of items.slice(i, i + 220)) {
      const restored = { ...it } as Partial<TrashedTransaction>
      delete restored.deletedAt
      batch.set(doc(tx, it.id), restored as Transaction)
      batch.delete(doc(tr, it.id))
    }
    await batch.commit()
  }
}

/** Permanently delete trashed rows (no recovery). */
export async function purgeTrash(uid: string, ids: string[]): Promise<void> {
  if (isDemo) return demoStore().trash.remove(ids)
  const tr = trashCol(uid)
  for (let i = 0; i < ids.length; i += 450) {
    const batch = writeBatch(firestore)
    for (const id of ids.slice(i, i + 450)) batch.delete(doc(tr, id))
    await batch.commit()
  }
}
export async function putRecurring(uid: string, bill: RecurringBill): Promise<void> {
  if (isDemo) return demoStore().recurring.put([bill])
  await setDoc(doc(billCol(uid), bill.id), bill)
}
export async function removeRecurring(uid: string, id: string): Promise<void> {
  if (isDemo) return demoStore().recurring.remove([id])
  await deleteDoc(doc(billCol(uid), id))
}

// ISS-17 Phase 2: custom category definitions (doc id = name).
export function subscribeCategories(uid: string, cb: (cats: CustomCategory[]) => void) {
  if (isDemo) return demoStore().categories.subscribe(cb)
  return onSnapshot(catCol(uid), snap => cb(snap.docs.map(d => d.data() as CustomCategory)))
}
export async function putCategory(uid: string, cat: CustomCategory): Promise<void> {
  if (isDemo) return demoStore().categories.put([cat])
  await setDoc(doc(catCol(uid), cat.name), cat)
}
export async function removeCategory(uid: string, name: string): Promise<void> {
  if (isDemo) return demoStore().categories.remove([name])
  await deleteDoc(doc(catCol(uid), name))
}

/** Import dedup: has a transaction with this bank-provided id already landed? */
export async function transactionExists(uid: string, externalId: string): Promise<boolean> {
  if (isDemo) return demoStore().transactions.all().some(t => t.externalId === externalId)
  const snap = await getDocs(query(txCol(uid), where('externalId', '==', externalId)))
  return !snap.empty
}
