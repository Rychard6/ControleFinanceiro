import { lazy, Suspense } from 'react'
import { Navigate, Outlet, createBrowserRouter, useLocation } from 'react-router-dom'
import { useAuth } from '@/app/providers/AuthProvider'
import { AppLayout } from '@/components/layout/AppLayout'
import { ForgotPasswordPage } from '@/features/auth/pages/ForgotPasswordPage'
import { LoginPage } from '@/features/auth/pages/LoginPage'
import { RegisterPage } from '@/features/auth/pages/RegisterPage'
import { ResetPasswordPage } from '@/features/auth/pages/ResetPasswordPage'
import { CategoriesPage } from '@/features/categories/pages/CategoriesPage'
import { JoinPage } from '@/features/households/pages/JoinPage'
import { SettingsPage } from '@/features/households/pages/SettingsPage'
import { SetupPage } from '@/features/households/pages/SetupPage'
import { TransactionsPage } from '@/features/transactions/pages/TransactionsPage'
import { pendingInviteStorageKey } from '@/features/households/invites'
import { useHousehold } from '@/features/households/hooks/useHousehold'

const DashboardPage = lazy(async () => {
  const module = await import('@/features/dashboard/pages/DashboardPage')
  return { default: module.DashboardPage }
})

const RecurringPage = lazy(async () => {
  const module = await import('@/features/recurring/pages/RecurringPage')
  return { default: module.RecurringPage }
})

const ProjectionPage = lazy(async () => {
  const module = await import('@/features/projection/pages/ProjectionPage')
  return { default: module.ProjectionPage }
})

const BenefitsPage = lazy(async () => {
  const module = await import('@/features/wallets/BenefitsPage')
  return { default: module.BenefitsPage }
})

const GoalsPage = lazy(async () => {
  const module = await import('@/features/goals/GoalsPage')
  return { default: module.GoalsPage }
})

const SpendingLimitsPage = lazy(async () => {
  const module = await import('@/features/limits/SpendingLimitsPage')
  return { default: module.SpendingLimitsPage }
})

const BackupPage = lazy(async () => {
  const module = await import('@/features/households/pages/BackupPage')
  return { default: module.BackupPage }
})

const AboutPage = lazy(async () => {
  const module = await import('@/features/households/pages/AboutPage')
  return { default: module.AboutPage }
})

const MonthDetailsPage = lazy(async () => {
  const module = await import('@/features/transactions/pages/MonthDetailsPage')
  return { default: module.MonthDetailsPage }
})

function RouteLoading() {
  return (
    <main className="route-state" role="status">
      <span className="loading-indicator" aria-hidden="true" />
      <p>Carregando…</p>
    </main>
  )
}

function RouteError({ onRetry }: { onRetry?: () => void }) {
  return (
    <main className="route-state">
      <h1>Não foi possível carregar seus dados</h1>
      <p>Verifique sua conexão e tente novamente.</p>
      {onRetry && (
        <button className="primary-button" type="button" onClick={onRetry}>
          Tentar novamente
        </button>
      )}
    </main>
  )
}

function getSafeReturnTo(state: unknown) {
  if (!state || typeof state !== 'object' || !('returnTo' in state)) return null
  const returnTo = state.returnTo
  if (
    typeof returnTo !== 'string' ||
    !returnTo.startsWith('/') ||
    returnTo.startsWith('//') ||
    [
      '/login',
      '/register',
      '/forgot-password',
      '/redefinir-senha',
      '/join',
      '/setup',
    ].includes(returnTo)
  ) {
    return null
  }
  return returnTo
}

function RootRedirect() {
  const { user, loading, isPasswordRecovery } = useAuth()
  const household = useHousehold()

  if (isPasswordRecovery) return <Navigate to="/redefinir-senha" replace />
  if (loading || (user && household.isPending)) return <RouteLoading />
  if (!user) return <Navigate to="/login" replace />
  if (household.error) return <RouteError onRetry={() => void household.refetch()} />
  if (sessionStorage.getItem(pendingInviteStorageKey)) {
    return <Navigate to="/join" replace />
  }
  return <Navigate to={household.data ? '/inicio' : '/setup'} replace />
}

function PublicOnlyRoute() {
  const { user, loading, isPasswordRecovery } = useAuth()
  const household = useHousehold()
  const location = useLocation()

  if (isPasswordRecovery) return <Navigate to="/redefinir-senha" replace />
  if (!user) return loading ? <RouteLoading /> : <Outlet />
  if (sessionStorage.getItem(pendingInviteStorageKey)) {
    return <Navigate to="/join" replace />
  }
  if (household.isPending) return <RouteLoading />
  if (household.error) return <RouteError onRetry={() => void household.refetch()} />

  const returnTo = getSafeReturnTo(location.state)
  const destination = household.data
    ? returnTo ?? '/inicio'
    : '/setup'

  return <Navigate to={destination} replace />
}

function RequireAuth() {
  const { user, loading, isPasswordRecovery } = useAuth()
  const location = useLocation()

  if (isPasswordRecovery) return <Navigate to="/redefinir-senha" replace />
  if (loading) return <RouteLoading />
  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ returnTo: `${location.pathname}${location.search}` }}
      />
    )
  }
  return <Outlet />
}

function SetupRoute() {
  const household = useHousehold()

  if (household.isPending) return <RouteLoading />
  if (household.error) return <RouteError onRetry={() => void household.refetch()} />
  if (household.data) return <Navigate to="/inicio" replace />
  return <SetupPage />
}

function HouseholdRoute() {
  const household = useHousehold()

  if (household.isPending) return <RouteLoading />
  if (household.error) return <RouteError onRetry={() => void household.refetch()} />
  if (!household.data) return <Navigate to="/setup" replace />
  return <Outlet />
}

export const router = createBrowserRouter([
  {
    path: '/redefinir-senha',
    element: <ResetPasswordPage />,
  },
  {
    element: <PublicOnlyRoute />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
    ],
  },
  { path: '/join', element: <JoinPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/setup', element: <SetupRoute /> },
      {
        element: <HouseholdRoute />,
        children: [
          {
            element: <AppLayout />,
            children: [
              {
                path: '/inicio',
                element: (
                  <Suspense fallback={<RouteLoading />}>
                    <DashboardPage />
                  </Suspense>
                ),
              },
              { path: '/mes', element: <Suspense fallback={<RouteLoading />}><MonthDetailsPage /></Suspense> },
              { path: '/beneficios', element: <Suspense fallback={<RouteLoading />}><BenefitsPage /></Suspense> },
              { path: '/lancamentos', element: <TransactionsPage /> },
              { path: '/metas', element: <Suspense fallback={<RouteLoading />}><GoalsPage /></Suspense> },
              { path: '/dashboard', element: <Navigate to="/inicio" replace /> },
              { path: '/transactions', element: <Navigate to="/lancamentos" replace /> },
              {
                path: '/recurring',
                element: (
                  <Suspense fallback={<RouteLoading />}>
                    <RecurringPage />
                  </Suspense>
                ),
              },
              {
                path: '/projection',
                element: (
                  <Suspense fallback={<RouteLoading />}>
                    <ProjectionPage />
                  </Suspense>
                ),
              },
              { path: '/categories', element: <CategoriesPage /> },
              { path: '/perfil', element: <SettingsPage /> },
              { path: '/perfil/limites', element: <Suspense fallback={<RouteLoading />}><SpendingLimitsPage /></Suspense> },
              { path: '/perfil/backup', element: <Suspense fallback={<RouteLoading />}><BackupPage /></Suspense> },
              { path: '/perfil/sobre', element: <Suspense fallback={<RouteLoading />}><AboutPage /></Suspense> },
              { path: '/settings', element: <Navigate to="/perfil" replace /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '/', element: <RootRedirect /> },
  { path: '*', element: <Navigate to="/" replace /> },
])
