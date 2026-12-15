import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { DataProvider } from './data/DataProvider'
import { Layout } from './components/Layout'
import { DashboardPage } from './pages/Dashboard'
import { AccountsPage } from './pages/Accounts'
import { TransactionsPage } from './pages/Transactions'
import { BillsPage } from './pages/Bills'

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
        </div>
      </div>
    )
  }

  return (
    <DataProvider uid={user.uid}>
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
