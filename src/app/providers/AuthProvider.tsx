import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

type AuthContextValue = {
  session: Session | null
  user: User | null
  loading: boolean
  error: Error | null
  isPasswordRecovery: boolean
  signOut: () => Promise<void>
  finishPasswordRecovery: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => {
    const url = new URL(window.location.href)
    const hashParams = new URLSearchParams(url.hash.slice(1))
    return (
      url.searchParams.get('type') === 'recovery' ||
      hashParams.get('type') === 'recovery'
    )
  })

  useEffect(() => {
    let active = true
    let authEventReceived = false

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      authEventReceived = true
      if (!active) return

      setSession(nextSession)
      setUser(nextSession?.user ?? null)
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true)
      if (event === 'SIGNED_OUT') setIsPasswordRecovery(false)
      setLoading(false)
      setError(null)
    })

    supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active || authEventReceived) return
        setSession(data.session)
        setUser(data.session?.user ?? null)
        setError(sessionError)
        setLoading(false)
      })
      .catch((sessionError: Error) => {
        if (!active || authEventReceived) return
        setError(sessionError)
        setLoading(false)
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const signOut = useCallback(async () => {
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) throw signOutError
  }, [])

  const finishPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false)
  }, [])

  const value = useMemo(
    () => ({
      session,
      user,
      loading,
      error,
      isPasswordRecovery,
      signOut,
      finishPasswordRecovery,
    }),
    [session, user, loading, error, isPasswordRecovery, signOut, finishPasswordRecovery],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider.')
  }
  return context
}
