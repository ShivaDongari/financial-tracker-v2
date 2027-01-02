import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth'
import { auth, googleProvider } from '../firebase'
import { DEMO_USER, exitDemo, isDemo } from '../demo/mode'

interface AuthValue {
  user: User | null
  authReady: boolean
  signIn: () => Promise<unknown>
  signOutFn: () => Promise<void>
}

const AuthCtx = createContext<AuthValue>(null as unknown as AuthValue)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(isDemo ? (DEMO_USER as User) : null)
  const [authReady, setAuthReady] = useState(isDemo)

  useEffect(() => {
    if (isDemo) return
    return onAuthStateChanged(auth, u => { setUser(u); setAuthReady(true) })
  }, [])

  return (
    <AuthCtx.Provider
      value={{
        user,
        authReady,
        signIn: () => signInWithPopup(auth, googleProvider),
        signOutFn: async () => (isDemo ? exitDemo() : signOut(auth)),
      }}
    >
      {children}
    </AuthCtx.Provider>
  )
}
