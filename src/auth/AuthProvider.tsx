import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth'
import { auth, googleProvider } from '../firebase'

interface AuthValue {
  user: User | null
  authReady: boolean
  signIn: () => Promise<unknown>
  signOutFn: () => Promise<void>
}

const AuthCtx = createContext<AuthValue>(null as unknown as AuthValue)
export const useAuth = () => useContext(AuthCtx)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)

  useEffect(() => onAuthStateChanged(auth, u => { setUser(u); setAuthReady(true) }), [])

  return (
    <AuthCtx.Provider
      value={{
        user,
        authReady,
        signIn: () => signInWithPopup(auth, googleProvider),
        signOutFn: () => signOut(auth),
      }}
    >
      {children}
    </AuthCtx.Provider>
  )
}
