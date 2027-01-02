// Demo mode: open the app with `?demo` to explore it with made-up data and no sign-in.
// It is fixed for the life of the page, so a demo session can never write to a real account.

export const isDemo =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo')

export const DEMO_USER = { uid: 'demo', displayName: 'Alex Demo', email: 'demo@example.com' }

export const exitDemo = (): void => window.location.assign(window.location.pathname)
