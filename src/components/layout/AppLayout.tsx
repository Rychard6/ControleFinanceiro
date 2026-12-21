import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/providers/AuthProvider'
import { useTheme } from '@/app/providers/ThemeProvider'

function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const isDark = theme === 'dark'

  return (
    <button
      className="theme-toggle"
      type="button"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={`Ativar tema ${isDark ? 'claro' : 'escuro'}`}
    >
      <span aria-hidden="true">{isDark ? '☀' : '☾'}</span>
      <span>{isDark ? 'Tema claro' : 'Tema escuro'}</span>
    </button>
  )
}

function NavigationLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="app-nav" aria-label="Navegação principal">
      <NavLink
        to="/dashboard"
        onClick={onNavigate}
        className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
      >
        <span aria-hidden="true">⌂</span>
        Início
      </NavLink>
      <NavLink
        to="/settings"
        onClick={onNavigate}
        className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
      >
        <span aria-hidden="true">⚙</span>
        Configurações
      </NavLink>
    </nav>
  )
}

export function AppLayout() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const handleSignOut = async () => {
    try {
      await signOut()
      toast.success('Você saiu da sua conta.')
      navigate('/login', { replace: true })
    } catch {
      toast.error('Não foi possível sair agora. Tente novamente.')
    }
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink className="sidebar-brand" to="/dashboard">
          <span className="brand-mark" aria-hidden="true">
            $
          </span>
          <span>Finanças a dois</span>
        </NavLink>
        <NavigationLinks />
        <div className="sidebar-bottom">
          <ThemeToggle />
          <div className="account-summary">{user?.email}</div>
          <button className="nav-link signout-button" type="button" onClick={handleSignOut}>
            <span aria-hidden="true">↪</span>
            Sair
          </button>
        </div>
      </aside>

      <div className="app-content">
        <header className="mobile-header">
          <NavLink className="sidebar-brand" to="/dashboard">
            <span className="brand-mark" aria-hidden="true">
              $
            </span>
            <span>Finanças a dois</span>
          </NavLink>
          <ThemeToggle />
        </header>
        <main className="route-content">
          <Outlet />
        </main>
      </div>

      <div className="mobile-nav-wrap">
        {mobileMenuOpen && (
          <div className="mobile-account-menu">
            <p>{user?.email}</p>
            <button className="nav-link signout-button" type="button" onClick={handleSignOut}>
              <span aria-hidden="true">↪</span>
              Sair
            </button>
          </div>
        )}
        <div className="mobile-bottom-nav">
          <NavigationLinks onNavigate={() => setMobileMenuOpen(false)} />
          <button
            className={`mobile-account-button${mobileMenuOpen ? ' active' : ''}`}
            type="button"
            aria-label={mobileMenuOpen ? 'Fechar menu da conta' : 'Abrir menu da conta'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            <span aria-hidden="true">⋯</span>
            Conta
          </button>
        </div>
      </div>
    </div>
  )
}
