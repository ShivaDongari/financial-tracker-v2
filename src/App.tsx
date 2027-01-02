import { useEffect } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { DataProvider, useData } from './data/DataProvider'
import { Layout } from './components/Layout'
import { DashboardPage } from './pages/Dashboard'
import { AccountsPage } from './pages/Accounts'
import { TransactionsPage } from './pages/Transactions'
import { BillsPage } from './pages/Bills'
import { exitDemo, isDemo } from './demo/mode'

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  )
}

function Shell() {
  const { user, authReady, signIn } = useAuth()

  if (!authReady) {
    return <div className="grid min-h-screen place-items-center text-muted">Loading…</div>
  }

  if (!user) {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="card max-w-sm p-8 text-center">
          <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl text-xl font-extrabold text-white"
            style={{ background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }}>F</div>
          <h1 className="mb-1 text-2xl font-bold text-ink">FinTracker <span className="text-faint">v2</span></h1>
          <p className="mb-6 text-sm text-muted">One honest picture of your money.</p>
          <button className="btn w-full" onClick={() => signIn()}>Sign in with Google</button>
          <a className="mt-4 block text-sm font-semibold text-accent hover:underline" href="?demo">Try the demo, no sign-in needed</a>
        </div>
      </div>
    )
  }

  return (
    <DataProvider uid={user.uid}>
      {/* The sync extension must only ever see the real ledger. */}
      {isDemo ? <DemoNotice /> : <BankSyncBridge />}
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/accounts" element={<AccountsPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/bills" element={<BillsPage />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </DataProvider>
  )
}

function DemoNotice() {
  return (
    <div className="card fixed bottom-3 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap !rounded-full px-4 py-2 text-[12px] text-muted">
      <span><b className="text-ink">Demo</b> · made-up data, changes reset on reload</span>
      <button type="button" className="font-semibold text-accent hover:underline" onClick={exitDemo}>Exit</button>
    </div>
  )
}

/**
 * ISS-18: bridge for the FinTracker Sync extension's dedup. The extension's content script
 * on this page mirrors the keys we broadcast into chrome.storage, so its popup can mark which
 * bank rows are already imported. We re-broadcast whenever the ledger changes and whenever the
 * extension announces itself (BRIDGE_READY). The app is the source of truth.
 */
function BankSyncBridge() {
  const { transactions } = useData()
  useEffect(() => {
    const broadcast = () => {
      const keys = transactions.map(t => `${t.date}|${t.description ?? ''}|${t.amount}`)
      window.postMessage({ source: 'fintracker-app', type: 'SYNC_KEYS', keys }, '*')
    }
    broadcast()
    const onMsg = (e: MessageEvent) => {
      if (e.source === window && e.data?.source === 'fintracker-extension' && e.data?.type === 'BRIDGE_READY') broadcast()
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [transactions])
  return null
}
