import { useEffect, useMemo, useState } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth'
import { auth, googleProvider } from './firebase'
import { Account, AccountType, Transaction, TxKind } from './types'
import { balance, isDebt, netWorth } from './calc/balances'
import {
  newId,
  putAccount,
  putTransaction,
  removeTransaction,
  subscribeAccounts,
  subscribeTransactions,
} from './data/repo'

const ACCOUNT_TYPES: AccountType[] = [
  'checking', 'savings', 'cash', 'investment', 'credit_card', 'loan', 'receivable',
]
const todayISO = () => new Date().toISOString().slice(0, 10)
const money = (n: number) => `$${n.toFixed(2)}`

export default function App() {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [txs, setTxs] = useState<Transaction[]>([])

  useEffect(() => onAuthStateChanged(auth, u => { setUser(u); setAuthReady(true) }), [])

  useEffect(() => {
    if (!user) { setAccounts([]); setTxs([]); return }
    const unsubA = subscribeAccounts(user.uid, setAccounts)
    const unsubT = subscribeTransactions(user.uid, setTxs)
    return () => { unsubA(); unsubT() }
  }, [user])

  const accountsById = useMemo(
    () => Object.fromEntries(accounts.map(a => [a.id, a])), [accounts])

  if (!authReady) return <p>Loading…</p>

  if (!user) {
    return (
      <div>
        <h1>FinTracker v2 <span className="muted">— walking skeleton</span></h1>
        <button onClick={() => signInWithPopup(auth, googleProvider)}>Sign in with Google</button>
      </div>
    )
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>FinTracker v2 <span className="muted">— walking skeleton</span></h1>
        <button className="secondary" onClick={() => signOut(auth)}>Sign out ({user.displayName ?? user.email})</button>
      </div>
      <p className="banner">Phase 1 skeleton: proves add account → add transaction → derived balance → sync. Not styled for use.</p>

      <h2>Net worth: <span className={netWorth(accounts, txs) >= 0 ? 'pos' : 'neg'}>{money(netWorth(accounts, txs))}</span></h2>

      <AddAccount uid={user.uid} />
      <Accounts accounts={accounts} txs={txs} />
      <AddTransaction uid={user.uid} accounts={accounts} />
      <Transactions txs={txs} accountsById={accountsById} uid={user.uid} />
    </div>
  )
}

function AddAccount({ uid }: { uid: string }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<AccountType>('checking')
  const [openingBalance, setOpeningBalance] = useState('0')
  return (
    <div className="card">
      <h2>Add account</h2>
      <div className="row">
        <div><label>Name</label><input value={name} onChange={e => setName(e.target.value)} placeholder="Chase Checking" /></div>
        <div><label>Type</label>
          <select value={type} onChange={e => setType(e.target.value as AccountType)}>
            {ACCOUNT_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div><label>Opening balance {isDebt(type) ? '(amount owed)' : ''}</label>
          <input type="number" value={openingBalance} onChange={e => setOpeningBalance(e.target.value)} /></div>
        <button disabled={!name} onClick={async () => {
          await putAccount(uid, {
            id: newId(), name, type,
            openingBalance: Number(openingBalance) || 0,
            openingDate: todayISO(),
          })
          setName(''); setOpeningBalance('0')
        }}>Add</button>
      </div>
    </div>
  )
}

function Accounts({ accounts, txs }: { accounts: Account[]; txs: Transaction[] }) {
  if (accounts.length === 0) return <p className="muted">No accounts yet.</p>
  return (
    <div className="card">
      <h2>Accounts (derived balances)</h2>
      <table>
        <thead><tr><th>Name</th><th>Type</th><th>Balance</th></tr></thead>
        <tbody>
          {accounts.map(a => {
            const b = balance(a, txs)
            return <tr key={a.id}>
              <td>{a.name}</td><td className="muted">{a.type}</td>
              <td className={b >= 0 ? 'pos' : 'neg'}>{money(b)}{isDebt(a.type) ? ' owed' : ''}</td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
  )
}

function AddTransaction({ uid, accounts }: { uid: string; accounts: Account[] }) {
  const [kind, setKind] = useState<TxKind>('expense')
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [accountId, setAccountId] = useState('')
  const [fromAccountId, setFromAccountId] = useState('')
  const [toAccountId, setToAccountId] = useState('')
  const [date, setDate] = useState(todayISO())

  const opts = accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)
  const valid = Number(amount) > 0 && (kind === 'transfer'
    ? fromAccountId && toAccountId && fromAccountId !== toAccountId
    : accountId)

  return (
    <div className="card">
      <h2>Add transaction</h2>
      <div className="row">
        <div><label>Kind</label>
          <select value={kind} onChange={e => setKind(e.target.value as TxKind)}>
            <option value="expense">expense</option>
            <option value="income">income</option>
            <option value="transfer">transfer</option>
          </select>
        </div>
        <div><label>Amount</label><input type="number" value={amount} onChange={e => setAmount(e.target.value)} /></div>
        <div><label>Date</label><input type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        <div><label>Description</label><input value={description} onChange={e => setDescription(e.target.value)} /></div>

        {kind === 'transfer' ? (
          <>
            <div><label>From</label><select value={fromAccountId} onChange={e => setFromAccountId(e.target.value)}><option value="">—</option>{opts}</select></div>
            <div><label>To</label><select value={toAccountId} onChange={e => setToAccountId(e.target.value)}><option value="">—</option>{opts}</select></div>
          </>
        ) : (
          <>
            <div><label>Account</label><select value={accountId} onChange={e => setAccountId(e.target.value)}><option value="">—</option>{opts}</select></div>
            <div><label>Category</label><input value={category} onChange={e => setCategory(e.target.value)} placeholder="Food" /></div>
          </>
        )}

        <button disabled={!valid} onClick={async () => {
          const base = { id: newId(), date, kind, description, amount: Number(amount), createdAt: new Date().toISOString() }
          const tx: Transaction = kind === 'transfer'
            ? { ...base, fromAccountId, toAccountId }
            : { ...base, accountId, category: category || undefined }
          await putTransaction(uid, tx)
          setAmount(''); setDescription(''); setCategory('')
        }}>Add</button>
      </div>
    </div>
  )
}

function Transactions({ txs, accountsById, uid }: {
  txs: Transaction[]; accountsById: Record<string, Account>; uid: string
}) {
  if (txs.length === 0) return <p className="muted">No transactions yet.</p>
  const label = (id?: string) => (id ? accountsById[id]?.name ?? '?' : '')
  const sorted = [...txs].sort((a, b) => (a.date < b.date ? 1 : -1))
  return (
    <div className="card">
      <h2>Transactions</h2>
      <table>
        <thead><tr><th>Date</th><th>Kind</th><th>Description</th><th>Amount</th><th>Account(s)</th><th></th></tr></thead>
        <tbody>
          {sorted.map(t => (
            <tr key={t.id}>
              <td>{t.date}{t.pending ? ' ⏳' : ''}</td>
              <td className="muted">{t.kind}</td>
              <td>{t.description}{t.category ? ` · ${t.category}` : ''}</td>
              <td>{money(t.amount)}</td>
              <td className="muted">{t.kind === 'transfer' ? `${label(t.fromAccountId)} → ${label(t.toAccountId)}` : label(t.accountId)}</td>
              <td><button className="secondary" onClick={() => removeTransaction(uid, t.id)}>✕</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
