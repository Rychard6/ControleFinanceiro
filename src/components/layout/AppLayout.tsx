import {
  House,
  LogOut,
  Plus,
  BarChart3,
  CalendarDays,
  ReceiptText,
  Settings,
  Tags,
} from 'lucide-react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/providers/AuthProvider'
import { useTheme } from '@/app/providers/ThemeProvider'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { TransactionModal } from '@/features/transactions/components/TransactionModal'
import { useState } from 'react'
import { getTodayLocalDate } from '@/utils/date'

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

function NavigationLinks({
  compact = false,
}: {
  compact?: boolean
}) {
  const items = compact
    ? [
        { to: '/dashboard', label: 'Início', Icon: House, end: true },
        { to: '/transactions', label: 'Lançamentos', Icon: ReceiptText },
        { to: '/recurring', label: 'Fixos', Icon: CalendarDays },
        { to: '/projection', label: 'Projeção', Icon: BarChart3 },
      ]
    : [
        { to: '/dashboard', label: 'Início', Icon: House, end: true },
        { to: '/transactions', label: 'Lançamentos', Icon: ReceiptText },
        { to: '/categories', label: 'Categorias', Icon: Tags },
        { to: '/settings', label: 'Configurações', Icon: Settings },
      ]

  return (
    <nav className={`app-nav${compact ? ' compact-app-nav' : ''}`} aria-label="Navegação principal">
      {items.map((item) => (
        <span className="nav-item-slot" key={item.to}>
          <NavLink
            to={item.to}
            end={item.end}
            className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
          >
            <item.Icon size={18} aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        </span>
      ))}
    </nav>
  )
}

export function AppLayout() {
  const { user, signOut } = useAuth()
  const household = useHousehold()
  const navigate = useNavigate()
  const [transactionModalOpen, setTransactionModalOpen] = useState(false)
  const [transactionDate, setTransactionDate] = useState(getTodayLocalDate)
  const canCreateTransactions = household.permissions.canCreateTransactions

  const handleSignOut = async () => {
    try {
      await signOut()
      toast.success('Você saiu da sua conta.')
      navigate('/login', { replace: true })
    } catch {
      toast.error('Não foi possível sair agora. Tente novamente.')
    }
  }

  const openTransactionModal = (initialDate?: string) => {
    setTransactionDate(initialDate ?? getTodayLocalDate())
    setTransactionModalOpen(true)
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
        {canCreateTransactions && (
          <button
            className="new-transaction-button"
            type="button"
            onClick={() => openTransactionModal()}
          >
            <Plus size={18} aria-hidden="true" />
            Novo lançamento
          </button>
        )}
        <NavigationLinks />
        <div className="sidebar-bottom">
          <ThemeToggle />
          <div className="account-summary">{user?.email}</div>
          <button className="nav-link signout-button" type="button" onClick={handleSignOut}>
            <LogOut size={18} aria-hidden="true" />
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
          <div className="mobile-header-actions">
            <ThemeToggle />
            <button
              className="mobile-signout-button"
              type="button"
              onClick={handleSignOut}
              aria-label="Sair da conta"
            >
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </header>
        <main className="route-content">
          <Outlet context={{ openTransactionModal }} />
        </main>
      </div>

      <div className="mobile-nav-wrap">
        <NavigationLinks compact />
        {canCreateTransactions && (
          <button
            className="mobile-new-transaction"
            type="button"
            onClick={() => openTransactionModal()}
            aria-label="Novo lançamento"
          >
            <Plus size={23} aria-hidden="true" />
          </button>
        )}
      </div>

      {transactionModalOpen && (
        <TransactionModal
          initialDate={transactionDate}
          onClose={() => setTransactionModalOpen(false)}
        />
      )}
    </div>
  )
}
