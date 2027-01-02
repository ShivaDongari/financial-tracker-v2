// In-memory stand-in for Firestore, used only in demo mode. Changes last until the page reloads.

import { Account, CustomCategory, RecurringBill, Transaction, TrashedTransaction } from '../types'
import { todayISO } from '../lib/format'
import { buildDemoData } from './data'

export class MemoryCollection<T> {
  private rows: Map<string, T>
  private listeners = new Set<(rows: T[]) => void>()

  constructor(private key: (row: T) => string, rows: T[] = []) {
    this.rows = new Map(rows.map(r => [key(r), r]))
  }
  all(): T[] { return [...this.rows.values()] }
  subscribe(cb: (rows: T[]) => void): () => void {
    this.listeners.add(cb)
    cb(this.all())
    return () => { this.listeners.delete(cb) }
  }
  put(rows: T[]): void {
    for (const r of rows) this.rows.set(this.key(r), r)
    this.emit()
  }
  remove(ids: string[]): void {
    for (const id of ids) this.rows.delete(id)
    this.emit()
  }
  private emit(): void { this.listeners.forEach(cb => cb(this.all())) }
}

function createDemoStore() {
  const data = buildDemoData(todayISO())
  return {
    accounts: new MemoryCollection<Account>(a => a.id, data.accounts),
    transactions: new MemoryCollection<Transaction>(t => t.id, data.transactions),
    recurring: new MemoryCollection<RecurringBill>(b => b.id, data.recurring),
    categories: new MemoryCollection<CustomCategory>(c => c.name),
    trash: new MemoryCollection<TrashedTransaction>(t => t.id),
  }
}

let store: ReturnType<typeof createDemoStore> | null = null
export const demoStore = () => (store ??= createDemoStore())
