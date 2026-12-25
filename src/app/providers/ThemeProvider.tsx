import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/providers/AuthProvider'
import { supabase } from '@/lib/supabase'

export type Theme = 'light' | 'dark' | 'system'

type ThemeContextValue = {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

function getStoredTheme(): Theme {
  const storedTheme = localStorage.getItem('theme')
  return storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system'
    ? storedTheme
    : 'dark'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [theme, setThemeState] = useState<Theme>(getStoredTheme)
  const setTheme = useCallback((nextTheme: Theme) => {
    localStorage.setItem('theme', nextTheme)
    setThemeState(nextTheme)
    if (user) {
      void supabase.auth.updateUser({ data: { theme_preference: nextTheme } }).then(({ error }) => {
        if (error) toast.error('O tema foi alterado, mas não foi possível sincronizar a preferência da conta.')
      }).catch(() => {
        toast.error('O tema foi alterado, mas não foi possível sincronizar a preferência da conta.')
      })
    }
  }, [user])

  useEffect(() => {
    const preference = user?.user_metadata.theme_preference
    if (preference === 'light' || preference === 'dark' || preference === 'system') {
      localStorage.setItem('theme', preference)
      setThemeState(preference)
    }
  }, [user])

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && mediaQuery.matches)
      document.documentElement.classList.toggle('dark', isDark)
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', isDark ? '#080d18' : '#f2f7f5')
    }

    applyTheme()
    mediaQuery.addEventListener('change', applyTheme)
    return () => mediaQuery.removeEventListener('change', applyTheme)
  }, [theme])

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme])

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme deve ser usado dentro de ThemeProvider.')
  }
  return context
}
