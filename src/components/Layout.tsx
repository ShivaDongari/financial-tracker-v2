import { NavLink, Outlet } from 'react-router-dom'
import { ReactNode } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useTheme } from '../lib/theme'

const pill = ({ isActive }: { isActive: boolean }) => `navpill${isActive ? ' active' : ''}`

const accentGradient = { background: 'linear-gradient(135deg, var(--accent), var(--accent2))' }

function initials(name?: string | null, email?: string | null): string {
  const base = (name ?? email ?? '?').trim()
  const parts = base.split(/\s+/)
  if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase()
  return base.slice(0, 2).toUpperCase()
}

export function Layout() {
  const { user, signOutFn } = useAuth()
  const { theme, toggle } = useTheme()

  return (
    <div className="mx-auto max-w-[1240px] px-5 py-5 md:px-6">
      <header className="mb-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 text-[17px] font-semibold text-ink">
          <span className="grid h-[30px] w-[30px] place-items-center rounded-[9px] text-sm font-extrabold text-white" style={accentGradient}>F</span>
          <span className="hidden sm:inline">FinTracker</span>
        </div>

        <nav className="navpills">
          <NavLink to="/dashboard" className={pill}>
            <Icon><rect x="3" y="3" width="7" height="8" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="11" width="7" height="10" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></Icon>
            <span className="hidden sm:inline">Dashboard</span>
          </NavLink>
          <NavLink to="/accounts" className={pill}>
            <Icon><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18" /></Icon>
            <span className="hidden sm:inline">Accounts</span>
          </NavLink>
          <NavLink to="/transactions" className={pill}>
            <Icon><path d="M4 7h16M4 12h16M4 17h10" /></Icon>
            <span className="hidden sm:inline">Transactions</span>
          </NavLink>
          <NavLink to="/bills" className={pill}>
            <Icon><path d="M6 2h9l3 3v17l-3-2-3 2-3-2-3 2V2z" /><path d="M9 8h6M9 12h6" /></Icon>
            <span className="hidden sm:inline">Bills</span>
          </NavLink>
        </nav>

        <div className="flex items-center gap-2.5">
          <button className="iconbtn" onClick={toggle} title="Toggle light / dark" aria-label="Toggle theme">
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          <div className="grid h-[38px] w-[38px] place-items-center rounded-full text-xs font-semibold text-white" style={accentGradient} title={user?.displayName ?? user?.email ?? ''}>
            {initials(user?.displayName, user?.email)}
          </div>
          <button className="iconbtn" onClick={() => signOutFn()} title="Sign out" aria-label="Sign out">
            <Icon><path d="M15 17l5-5-5-5M20 12H9M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" /></Icon>
          </button>
        </div>
      </header>
      <Outlet />
    </div>
  )
}

function Icon({ children }: { children: ReactNode }) {
  return <svg className="i" viewBox="0 0 24 24">{children}</svg>
}
