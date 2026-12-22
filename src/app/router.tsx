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
  return <Navigate to={household.data ? '/dashboard' : '/setup'} replace />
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
    ? returnTo ?? '/dashboard'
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
  if (household.data) return <Navigate to="/dashboard" replace />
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
                path: '/dashboard',
                element: (
                  <Suspense fallback={<RouteLoading />}>
                    <DashboardPage />
                  </Suspense>
                ),
              },
              { path: '/transactions', element: <TransactionsPage /> },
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
              { path: '/settings', element: <SettingsPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '/', element: <RootRedirect /> },
  { path: '*', element: <Navigate to="/" replace /> },
])
