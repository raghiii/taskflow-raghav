import {
  createContext,
  useCallback,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import type { User } from '@/lib/types'

const TOKEN_KEY = 'taskflow_token'
const USER_KEY = 'taskflow_user'

type AuthState = {
  token: string | null
  user: User | null
}

export type AuthContextValue = AuthState & {
  login: (token: string, user: User) => void
  logout: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)

function readStored(): AuthState {
  try {
    const token = localStorage.getItem(TOKEN_KEY)
    const raw = localStorage.getItem(USER_KEY)
    if (!token || !raw) return { token: null, user: null }
    const user = JSON.parse(raw) as User
    if (!user?.id || !user?.email) return { token: null, user: null }
    return { token, user }
  } catch {
    return { token: null, user: null }
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState(() => readStored())

  const login = useCallback((nextToken: string, nextUser: User) => {
    localStorage.setItem(TOKEN_KEY, nextToken)
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser))
    setAuth({ token: nextToken, user: nextUser })
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    setAuth({ token: null, user: null })
  }, [])

  const value = useMemo(
    () => ({
      token: auth.token,
      user: auth.user,
      login,
      logout,
    }),
    [auth.token, auth.user, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
