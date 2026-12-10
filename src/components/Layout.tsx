import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

const linkCls = ({ isActive }: { isActive: boolean }) =>
  `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'}`

export function Layout() {
  const { user, signOutFn } = useAuth()
  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-bold">FinTracker <span className="text-slate-500">v2</span></h1>
          <nav className="flex gap-1">
            <NavLink to="/accounts" className={linkCls}>Accounts</NavLink>
            <NavLink to="/transactions" className={linkCls}>Transactions</NavLink>
          </nav>
        </div>
        <button onClick={() => signOutFn()} className="text-xs text-slate-400 hover:text-slate-200">
          Sign out · {user?.displayName ?? user?.email}
        </button>
      </header>
      <Outlet />
    </div>
  )
}
