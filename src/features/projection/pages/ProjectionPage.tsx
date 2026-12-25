import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { CircleDollarSign, PiggyBank, TrendingDown, TrendingUp } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getCategoryIcon } from '@/features/categories/categoryIcons'
import { useCategories } from '@/features/categories/hooks/useCategories'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { useRecurringItems } from '@/features/recurring/hooks/useRecurringItems'
import { WalletSelector } from '@/features/wallets/WalletSelector'
import { matchesWallet } from '@/features/wallets/wallet'
import type { WalletFilter } from '@/features/wallets/wallet'
import {
  getRecurringOccurrences,
  getRecurringTotalThroughMonth,
} from '@/features/recurring/recurrence'
import { useTransactions } from '@/features/transactions/hooks/useTransactions'
import { supabase } from '@/lib/supabase'
import { formatCurrency } from '@/utils/currency'
import {
  formatMonthLabel,
  getCurrentMonthKey,
  getMonthRange,
  getTodayLocalDate,
  shiftMonth,
} from '@/utils/date'

type CategoryTotal = {
  id: string
  name: string
  color: string
  icon: string
  amount: number
  percentage: number
}

const percentageFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  maximumFractionDigits: 1,
})

export function ProjectionPage() {
  const household = useHousehold()
  const categoriesQuery = useCategories()
  const recurringQuery = useRecurringItems()
  const [walletFilter, setWalletFilter] = useState<WalletFilter>('main')
  const householdId = household.data?.household.id
  const primaryAccountId = household.primaryAccountId
  const currentMonth = getCurrentMonthKey()
  const today = getTodayLocalDate()
  const endMonth = shiftMonth(currentMonth, 5)
  const dateRange = getMonthRange(shiftMonth(endMonth, 1))
  const transactionsQuery = useTransactions({
    start: getMonthRange(currentMonth).start,
    end: dateRange.start,
    walletType: walletFilter === 'all' ? undefined : walletFilter,
  })
  const balanceQuery = useQuery({
    queryKey: ['account-balances', householdId, primaryAccountId],
    enabled: Boolean(householdId && primaryAccountId),
    queryFn: async () => {
      if (!householdId || !primaryAccountId) {
        throw new Error('Conta principal não encontrada.')
      }
      const { data, error } = await supabase
        .from('account_balances')
        .select(
          'current_balance_cents, initial_balance_cents, current_va_balance_cents, initial_va_balance_cents, current_vr_balance_cents, initial_vr_balance_cents',
        )
        .eq('id', primaryAccountId)
        .eq('household_id', householdId)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })

  const transactions = transactionsQuery.data ?? []
  const recurringItems = recurringQuery.data ?? []
  const months = Array.from({ length: 6 }, (_value, index) => shiftMonth(currentMonth, index))
  const mainBalanceCents =
    balanceQuery.data?.current_balance_cents ??
    balanceQuery.data?.initial_balance_cents ??
    0
  const vaBalanceCents =
    balanceQuery.data?.current_va_balance_cents ??
    balanceQuery.data?.initial_va_balance_cents ??
    0
  const vrBalanceCents =
    balanceQuery.data?.current_vr_balance_cents ??
    balanceQuery.data?.initial_vr_balance_cents ??
    0
  const currentBalanceCents =
    walletFilter === 'va' ? vaBalanceCents : walletFilter === 'vr' ? vrBalanceCents : mainBalanceCents
  let projectedBalance = currentBalanceCents

  const monthData = months.map((month) => {
    const monthTransactions = transactions.filter((transaction) =>
      transaction.occurred_on.startsWith(month) &&
      matchesWallet(transaction.wallet_type, walletFilter),
    )
    const recurring = getRecurringOccurrences(recurringItems, month)
      .filter((item) => matchesWallet(item.wallet_type, walletFilter))
    const projectedRecurring =
      month === currentMonth
        ? recurring.filter(
            (item) => item.kind === 'emergency_fund' || item.due_on >= today,
          )
        : recurring
    const realizedIncome = monthTransactions.reduce(
      (total, transaction) =>
        transaction.status === 'paid' && transaction.type === 'income'
          ? total + transaction.amount_cents
          : total,
      0,
    )
    const realizedExpense = monthTransactions.reduce(
      (total, transaction) =>
        transaction.status === 'paid' && transaction.type === 'expense'
          ? total + transaction.amount_cents
          : total,
      0,
    )
    const plannedIncome =
      monthTransactions.reduce(
        (total, transaction) =>
          transaction.status === 'pending' && transaction.type === 'income'
            ? total + transaction.amount_cents
            : total,
        0,
      ) +
      projectedRecurring.reduce(
        (total, item) => item.kind === 'income' ? total + item.amount_cents : total,
        0,
      )
    const plannedExpense =
      monthTransactions.reduce(
        (total, transaction) =>
          transaction.status === 'pending' && transaction.type === 'expense'
            ? total + transaction.amount_cents
            : total,
        0,
      ) +
      projectedRecurring.reduce(
        (total, item) => item.kind === 'expense' ? total + item.amount_cents : total,
        0,
      )
    const reserve = recurring.reduce(
      (total, item) =>
        item.kind === 'emergency_fund' ? total + item.amount_cents : total,
      0,
    )
    const forecastFlow = plannedIncome - plannedExpense - projectedRecurring.reduce(
      (total, item) =>
        item.kind === 'emergency_fund' ? total + item.amount_cents : total,
      0,
    )
    projectedBalance += forecastFlow

    return {
      key: month,
      month: formatMonthLabel(month).replace(/\s+\d{4}$/, ''),
      income: realizedIncome + plannedIncome,
      expenses: realizedExpense + plannedExpense,
      reserve,
      realizedIncome,
      realizedExpense,
      plannedIncome,
      plannedExpense,
      projectedBalance,
      recurring,
      projectedRecurring,
      monthTransactions,
    }
  })

  const categoryTotals = new Map<string, CategoryTotal>()
  const categoryById = new Map(
    (categoriesQuery.data ?? []).map((category) => [category.id, category]),
  )
  const firstMonth = monthData[0]
  for (const transaction of firstMonth?.monthTransactions ?? []) {
    if (transaction.type !== 'expense') continue
    const categoryId = transaction.category_id ?? 'uncategorized'
    const existing = categoryTotals.get(categoryId)
    if (existing) {
      existing.amount += transaction.amount_cents
    } else {
      categoryTotals.set(categoryId, {
        id: categoryId,
        name: transaction.categories?.name ?? 'Sem categoria',
        color: transaction.categories?.color ?? '#78716c',
        icon: transaction.categories?.icon ?? 'tag',
        amount: transaction.amount_cents,
        percentage: 0,
      })
    }
  }
  for (const item of firstMonth?.projectedRecurring ?? []) {
    if (item.kind !== 'expense' || !item.category_id) continue
    const category = categoryById.get(item.category_id)
    const existing = categoryTotals.get(item.category_id)
    if (existing) {
      existing.amount += item.amount_cents
    } else {
      categoryTotals.set(item.category_id, {
        id: item.category_id,
        name: category?.name ?? 'Sem categoria',
        color: category?.color ?? '#78716c',
        icon: category?.icon ?? 'tag',
        amount: item.amount_cents,
        percentage: 0,
      })
    }
  }
  const categoryTotalAmount = [...categoryTotals.values()].reduce(
    (total, category) => total + category.amount,
    0,
  )
  const categoryData = [...categoryTotals.values()]
    .sort((left, right) => right.amount - left.amount)
    .map((category) => ({
      ...category,
      percentage: categoryTotalAmount ? category.amount / categoryTotalAmount : 0,
    }))

  const plannedIncomeTotal = monthData.reduce((total, item) => total + item.plannedIncome, 0)
  const plannedExpenseTotal = monthData.reduce((total, item) => total + item.plannedExpense, 0)
  const reserveThisMonth = firstMonth?.reserve ?? 0
  const reserveAccumulated = getRecurringTotalThroughMonth(
    walletFilter === 'va' || walletFilter === 'vr'
      ? []
      : recurringItems,
    'emergency_fund',
    endMonth,
  )

  if (
    household.isPending ||
    (Boolean(household.data) &&
      (transactionsQuery.isPending ||
        balanceQuery.isPending ||
        categoriesQuery.isPending ||
        recurringQuery.isPending))
  ) {
    return <p className="page-status">Calculando projeção…</p>
  }
  if (
    household.error ||
    !household.data ||
    !primaryAccountId ||
    transactionsQuery.error ||
    balanceQuery.error ||
    categoriesQuery.error ||
    recurringQuery.error
  ) {
    return (
      <p className="page-status error-notice" role="alert">
        Não foi possível calcular a projeção financeira.
      </p>
    )
  }

  return (
    <div className="page-stack projection-page">
      <header className="page-heading">
        <p className="eyebrow">Próximos seis meses</p>
        <h1>Gráficos e projeção</h1>
        <p>
          Valores realizados e previstos, com receitas fixas, despesas recorrentes e aportes programados.
        </p>
      </header>

      <WalletSelector
        value={walletFilter}
        onChange={setWalletFilter}
        label="Filtrar gráficos e projeção por carteira"
        includeAll={false}
      />

      <section className="projection-summary-grid" aria-label="Indicadores dos próximos seis meses">
        <article className="summary-card income-card">
          <span className="summary-card-icon"><TrendingUp size={19} aria-hidden="true" /></span>
          <span className="summary-card-label">Entradas previstas</span>
          <strong>{formatCurrency(plannedIncomeTotal)}</strong>
          <span className="summary-card-caption">Lançamentos pendentes e receitas fixas</span>
        </article>
        <article className="summary-card expense-card">
          <span className="summary-card-icon"><TrendingDown size={19} aria-hidden="true" /></span>
          <span className="summary-card-label">Despesas previstas</span>
          <strong>{formatCurrency(plannedExpenseTotal)}</strong>
          <span className="summary-card-caption">Lançamentos pendentes e despesas fixas</span>
        </article>
        <article className="summary-card reserve-card">
          <span className="summary-card-icon"><PiggyBank size={19} aria-hidden="true" /></span>
          <span className="summary-card-label">Reserva este mês</span>
          <strong>{formatCurrency(reserveThisMonth)}</strong>
          <span className="summary-card-caption">
            {formatCurrency(reserveAccumulated)} programados até {formatMonthLabel(endMonth)}
          </span>
        </article>
        <article className={`summary-card projection-balance-card${(monthData[5]?.projectedBalance ?? 0) < 0 ? ' negative' : ''}`}>
          <span className="summary-card-icon"><CircleDollarSign size={19} aria-hidden="true" /></span>
          <span className="summary-card-label">Saldo previsto em {formatMonthLabel(endMonth)}</span>
          <strong>{formatCurrency(monthData[5]?.projectedBalance ?? currentBalanceCents)}</strong>
          <span className="summary-card-caption">
            Saldo atual mais os compromissos futuros líquidos
          </span>
        </article>
      </section>

      <section className="projection-chart-grid">
        <article className="content-card chart-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Realizado + previsto</p>
              <h2>Fluxo mensal</h2>
            </div>
          </div>
          <p className="chart-caption">A reserva é exibida separada das despesas comuns.</p>
          <div className="projection-chart">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={monthData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5e4" />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  tick={{ fontSize: 10 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={55}
                  tick={{ fontSize: 10 }}
                  tickFormatter={formatCompactCurrency}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value ?? 0))}
                  contentStyle={{ borderRadius: 12, borderColor: '#e7e5e4' }}
                />
                <Legend wrapperStyle={{ fontSize: '0.72rem' }} />
                <Bar dataKey="income" name="Receitas" fill="#16a34a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Despesas" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="reserve" name="Reserva" fill="#0d9488" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="content-card chart-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Saldo acumulado</p>
              <h2>Projeção do saldo</h2>
            </div>
          </div>
          <p className="chart-caption">Parte do saldo atual e subtrai despesas e aportes previstos.</p>
          <div className="projection-chart">
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={monthData} margin={{ top: 12, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5e4" />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  tick={{ fontSize: 10 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={55}
                  tick={{ fontSize: 10 }}
                  tickFormatter={formatCompactCurrency}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value ?? 0))}
                  contentStyle={{ borderRadius: 12, borderColor: '#e7e5e4' }}
                />
                <Line
                  type="monotone"
                  dataKey="projectedBalance"
                  name="Saldo previsto"
                  stroke="#6d28d9"
                  strokeWidth={3}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="content-card chart-card projection-category-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{formatMonthLabel(currentMonth)}</p>
              <h2>Despesas por categoria</h2>
            </div>
            <strong>{formatCurrency(categoryTotalAmount)}</strong>
          </div>
          <p className="chart-caption">Inclui lançamentos do mês e compromissos ainda previstos.</p>
          {categoryData.length ? (
            <div className="projection-category-layout">
              <div className="donut-chart">
                <ResponsiveContainer width="100%" height={240}>
                  <PieChart>
                    <Pie
                      data={categoryData}
                      dataKey="amount"
                      nameKey="name"
                      innerRadius="58%"
                      outerRadius="84%"
                      paddingAngle={2}
                      stroke="none"
                    >
                      {categoryData.map((category) => (
                        <Cell key={category.id} fill={category.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatCurrency(Number(value ?? 0))}
                      contentStyle={{ borderRadius: 12, borderColor: '#e7e5e4' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="projection-category-legend">
                {categoryData.map((category) => {
                  const Icon = getCategoryIcon(category.icon)
                  return (
                    <li key={category.id}>
                      <span className="chart-category-mark" style={{ color: category.color }}>
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <span className="chart-category-name">{category.name}</span>
                      <strong className="chart-category-amount">{formatCurrency(category.amount)}</strong>
                      <span className="chart-category-percent">
                        {percentageFormatter.format(category.percentage)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : (
            <div className="chart-empty-state">Nenhuma despesa planejada para este mês.</div>
          )}
        </article>
      </section>
    </div>
  )
}

function formatCompactCurrency(cents: number) {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(cents / 100)
}
