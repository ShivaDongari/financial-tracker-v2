import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthProvider'
import { DataProvider } from './data/DataProvider'
import { Layout } from './components/Layout'
import { AccountsPage } from './pages/Accounts'
import { TransactionsPage } from './pages/Transactions'
import { btn } from './components/Modal'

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
    return <div className="grid min-h-screen place-items-center text-slate-400">Loading…</div>
  }

  if (!user) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="text-center">
          <h1 className="mb-1 text-2xl font-bold">FinTracker <span className="text-slate-500">v2</span></h1>
          <p className="mb-6 text-sm text-slate-400">One honest picture of your money.</p>
          <button className={btn} onClick={() => signIn()}>Sign in with Google</button>
        </div>
      </div>
    )
  }

  return (
    <DataProvider uid={user.uid}>
      <HashRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/accounts" replace />} />
            <Route path="/accounts" element={<AccountsPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="*" element={<Navigate to="/accounts" replace />} />
          </Route>
        </Routes>
      </HashRouter>
    </DataProvider>
  )
}
