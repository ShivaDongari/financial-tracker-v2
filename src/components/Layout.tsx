import { NavLink, Outlet } from 'react-router-dom'
import { ReactNode } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { useTheme } from '../lib/theme'

const link = ({ isActive }: { isActive: boolean }) => `navlink${isActive ? ' active' : ''}`

const accentGradient = { background: 'linear-gradient(135deg, var(--accent2), var(--accent))' }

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
    <div className="flex min-h-screen">
      <aside className="side">
        <div className="side-logo" title="FinTracker">F</div>

        <nav className="flex flex-1 flex-col gap-1.5">
          <NavLink to="/dashboard" className={link} title="Dashboard" aria-label="Dashboard">
            <Icon><rect x="3" y="3" width="7" height="8" rx="1.6" /><rect x="14" y="3" width="7" height="5" rx="1.6" /><rect x="14" y="11" width="7" height="10" rx="1.6" /><rect x="3" y="14" width="7" height="7" rx="1.6" /></Icon>
          </NavLink>
          <NavLink to="/accounts" className={link} title="Accounts" aria-label="Accounts">
            <Icon><rect x="3" y="5" width="18" height="14" rx="2.4" /><path d="M3 10h18" /></Icon>
          </NavLink>
          <NavLink to="/transactions" className={link} title="Transactions" aria-label="Transactions">
            <Icon><path d="M4 7h16M4 12h16M4 17h10" /></Icon>
          </NavLink>
          <NavLink to="/bills" className={link} title="Bills" aria-label="Bills">
            <Icon><path d="M6 2h9l3 3v17l-3-2-3 2-3-2-3 2V2z" /><path d="M9 8h6M9 12h6" /></Icon>
          </NavLink>
        </nav>

        <div className="flex flex-col items-center gap-2">
          <button className="navlink" onClick={toggle} title="Toggle light / dark" aria-label="Toggle theme">
            <span className="text-[17px] leading-none">{theme === 'dark' ? '☀' : '☾'}</span>
          </button>
          <div className="grid h-[38px] w-[38px] place-items-center rounded-full text-xs font-semibold text-white"
            style={accentGradient} title={user?.displayName ?? user?.email ?? ''}>
            {initials(user?.displayName, user?.email)}
          </div>
          <button className="navlink" onClick={() => signOutFn()} title="Sign out" aria-label="Sign out">
            <Icon><path d="M15 17l5-5-5-5M20 12H9M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" /></Icon>
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <main className="px-6 py-6 md:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

function Icon({ children }: { children: ReactNode }) {
  return <svg className="i" viewBox="0 0 24 24" style={{ width: 21, height: 21 }}>{children}</svg>
}
