import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Pencil,
  Plus,
  ReceiptText,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/Modal'
import { getCategoryIcon } from '@/features/categories/categoryIcons'
import { useCategories } from '@/features/categories/hooks/useCategories'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { useRecurringItems } from '@/features/recurring/hooks/useRecurringItems'
import {
  getMonthDistance,
  getRecurringOccurrences,
  getRecurringTotalThroughMonth,
} from '@/features/recurring/recurrence'
import { useTransactions } from '@/features/transactions/hooks/useTransactions'
import { WalletSelector } from '@/features/wallets/WalletSelector'
import { getWalletLabel, matchesWallet } from '@/features/wallets/wallet'
import type { WalletFilter } from '@/features/wallets/wallet'
import { supabase } from '@/lib/supabase'
import { formatCurrency, parseCurrencyToCents } from '@/utils/currency'
import {
  formatLocalDate,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayLocalDate,
  getMonthRange,
  shiftMonth,
} from '@/utils/date'

type AppOutletContext = {
  openTransactionModal: (initialDate?: string) => void
}

type CategoryExpense = {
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

export function DashboardPage() {
  const { openTransactionModal } = useOutletContext<AppOutletContext>()
  const householdQuery = useHousehold()
  const categoriesQuery = useCategories()
  const recurringQuery = useRecurringItems()
  const [month, setMonth] = useState(getCurrentMonthKey)
  const [walletFilter, setWalletFilter] = useState<WalletFilter>('main')
  const [adjustBalanceOpen, setAdjustBalanceOpen] = useState(false)
  const household = householdQuery.data
  const householdId = household?.household.id
  const primaryAccountId = householdQuery.primaryAccountId
  const currentMonth = getCurrentMonthKey()
  const today = getTodayLocalDate()
  const range = getMonthRange(month)
  const transactionStartMonth =
    month >= currentMonth ? currentMonth : shiftMonth(month, -5)
  const transactionRange = getMonthRange(transactionStartMonth)
  const transactionsQuery = useTransactions({ start: transactionRange.start, end: range.end })
  const recentQuery = useTransactions({
    limit: 5,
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
          'current_balance_cents, initial_balance_cents, current_benefit_balance_cents, initial_benefit_balance_cents',
        )
        .eq('id', primaryAccountId)
        .eq('household_id', householdId)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })

  const transactions = transactionsQuery.data ?? []
  const monthTransactions = useMemo(
    () =>
      transactions.filter(
        (transaction) =>
          transaction.occurred_on.startsWith(month) &&
          matchesWallet(transaction.wallet_type, walletFilter),
      ),
    [month, transactions, walletFilter],
  )
  const paidTransactions = monthTransactions.filter((transaction) => transaction.status === 'paid')
  const pendingTransactions = monthTransactions.filter((transaction) => transaction.status === 'pending')
  const incomeRealizedCents = paidTransactions.reduce(
    (total, transaction) =>
      transaction.type === 'income' ? total + transaction.amount_cents : total,
    0,
  )
  const expenseRealizedCents = paidTransactions.reduce(
    (total, transaction) =>
      transaction.type === 'expense' ? total + transaction.amount_cents : total,
    0,
  )
  const monthRecurringItems = getRecurringOccurrences(recurringQuery.data ?? [], month)
  const plannedMonthRecurringItems =
    month < currentMonth
      ? []
      : month === currentMonth
        ? monthRecurringItems.filter(
            (item) =>
              matchesWallet(item.wallet_type, walletFilter) &&
              (item.kind === 'emergency_fund' || item.due_on >= today),
          )
        : monthRecurringItems.filter((item) => matchesWallet(item.wallet_type, walletFilter))
  const incomePlannedCents =
    pendingTransactions.reduce(
      (total, transaction) =>
        transaction.type === 'income' ? total + transaction.amount_cents : total,
      0,
    ) +
    plannedMonthRecurringItems.reduce(
      (total, item) => item.kind === 'income' ? total + item.amount_cents : total,
      0,
    )
  const expensePlannedCents =
    pendingTransactions.reduce(
      (total, transaction) =>
        transaction.type === 'expense' ? total + transaction.amount_cents : total,
      0,
    ) +
    plannedMonthRecurringItems.reduce(
      (total, item) => item.kind === 'expense' ? total + item.amount_cents : total,
      0,
    )
  const reserveMonthCents = plannedMonthRecurringItems.reduce(
    (total, item) =>
      item.kind === 'emergency_fund' ? total + item.amount_cents : total,
    0,
  )
  const incomeCents = incomeRealizedCents + incomePlannedCents
  const expenseCents = expenseRealizedCents + expensePlannedCents
  const netCents = incomeRealizedCents - expenseRealizedCents
  const mainBalanceCents =
    balanceQuery.data?.current_balance_cents ??
    balanceQuery.data?.initial_balance_cents ??
    0
  const benefitBalanceCents =
    balanceQuery.data?.current_benefit_balance_cents ??
    balanceQuery.data?.initial_benefit_balance_cents ??
    0
  const currentBalanceCents =
    walletFilter === 'benefit'
      ? benefitBalanceCents
      : walletFilter === 'all'
        ? mainBalanceCents + benefitBalanceCents
        : mainBalanceCents
  const projectionMonthKeys =
    month >= currentMonth
      ? Array.from(
          { length: getMonthDistance(currentMonth, month) + 1 },
          (_value, index) => shiftMonth(currentMonth, index),
        )
      : []
  const projectedFlowCents = projectionMonthKeys.reduce((total, key) => {
    const plannedTransactions = transactions.filter(
      (transaction) =>
        transaction.occurred_on.startsWith(key) &&
        transaction.status === 'pending' &&
        matchesWallet(transaction.wallet_type, walletFilter),
    )
    const recurringItems = getRecurringOccurrences(recurringQuery.data ?? [], key).filter(
      (item) =>
        matchesWallet(item.wallet_type, walletFilter) &&
        (key !== currentMonth || item.kind === 'emergency_fund' || item.due_on >= today),
    )
    const transactionFlow = plannedTransactions.reduce(
      (sum, transaction) =>
        sum +
        (transaction.type === 'income' ? transaction.amount_cents : -transaction.amount_cents),
      0,
    )
    const recurringFlow = recurringItems.reduce(
      (sum, item) =>
        sum +
        (item.kind === 'income'
          ? item.amount_cents
          : item.kind === 'expense' || item.kind === 'emergency_fund'
            ? -item.amount_cents
            : 0),
      0,
    )
    return total + transactionFlow + recurringFlow
  }, 0)
  const projectedBalanceCents =
    month >= currentMonth ? currentBalanceCents + projectedFlowCents : netCents
  const reserveAccumulatedCents = getRecurringTotalThroughMonth(
    walletFilter === 'benefit' ? [] : recurringQuery.data ?? [],
    'emergency_fund',
    month,
  )

  const categoryExpenses = useMemo<CategoryExpense[]>(() => {
    const totals = new Map<string, CategoryExpense>()
    const categoriesById = new Map((categoriesQuery.data ?? []).map((category) => [category.id, category]))
    for (const transaction of monthTransactions) {
      if (transaction.type !== 'expense') continue
      const categoryId = transaction.category_id ?? 'uncategorized'
      const category = totals.get(categoryId)
      if (category) {
        category.amount += transaction.amount_cents
      } else {
        totals.set(categoryId, {
          id: categoryId,
          name: transaction.categories?.name ?? 'Sem categoria',
          color: transaction.categories?.color ?? '#78716c',
          icon: transaction.categories?.icon ?? 'tag',
          amount: transaction.amount_cents,
          percentage: 0,
        })
      }
    }
    for (const item of plannedMonthRecurringItems) {
      if (item.kind !== 'expense' || !item.category_id) continue
      const category = categoriesById.get(item.category_id)
      const categoryId = item.category_id
      const existing = totals.get(categoryId)
      if (existing) {
        existing.amount += item.amount_cents
      } else {
        totals.set(categoryId, {
          id: categoryId,
          name: category?.name ?? 'Sem categoria',
          color: category?.color ?? '#78716c',
          icon: category?.icon ?? 'tag',
          amount: item.amount_cents,
          percentage: 0,
        })
      }
    }

    const chartExpenseCents = [...totals.values()].reduce(
      (total, category) => total + category.amount,
      0,
    )

    return [...totals.values()]
      .sort((left, right) => right.amount - left.amount)
      .map((category) => ({
        ...category,
        percentage: chartExpenseCents ? category.amount / chartExpenseCents : 0,
      }))
  }, [categoriesQuery.data, monthTransactions, plannedMonthRecurringItems])

  const monthKeys = useMemo(
    () => Array.from({ length: 6 }, (_value, index) => shiftMonth(month, index - 5)),
    [month],
  )
  const chartData = monthKeys.map((key) => {
    const monthRows = transactions.filter(
      (transaction) =>
        transaction.occurred_on.startsWith(key) &&
        matchesWallet(transaction.wallet_type, walletFilter),
    )
    const recurringItems = getRecurringOccurrences(recurringQuery.data ?? [], key)
      .filter((item) => matchesWallet(item.wallet_type, walletFilter))
    return {
      month: formatMonthLabel(key).replace(/\s+\d{4}$/, ''),
      income: monthRows.reduce(
        (total, transaction) =>
          transaction.type === 'income' ? total + transaction.amount_cents : total,
        0,
      ) + recurringItems
        .filter((item) => item.kind === 'income')
        .reduce((total, item) => total + item.amount_cents, 0),
      expenses: monthRows.reduce(
        (total, transaction) =>
          transaction.type === 'expense' ? total + transaction.amount_cents : total,
        0,
      ) +
        recurringItems
          .filter((item) => item.kind === 'expense')
          .reduce((total, item) => total + item.amount_cents, 0),
      reserve: recurringItems
        .filter((item) => item.kind === 'emergency_fund')
        .reduce((total, item) => total + item.amount_cents, 0),
    }
  })

  if (
    householdQuery.isPending ||
    (Boolean(household) &&
      (transactionsQuery.isPending ||
        recentQuery.isPending ||
        balanceQuery.isPending ||
        categoriesQuery.isPending ||
        recurringQuery.isPending))
  ) {
    return <p className="page-status">Carregando o resumo financeiro…</p>
  }
  if (
    householdQuery.error ||
    !household ||
    !primaryAccountId ||
    transactionsQuery.error ||
    recentQuery.error ||
    balanceQuery.error ||
    categoriesQuery.error ||
    recurringQuery.error
  ) {
    return (
      <p className="page-status error-notice" role="alert">
        Não foi possível carregar o resumo financeiro.
      </p>
    )
  }

  const recentTransactions = recentQuery.data ?? []
  const onlyOneMember = household.members.length === 1
  const balanceCardLabel =
    walletFilter === 'benefit'
      ? 'Saldo do Ticket (VA/VR)'
      : walletFilter === 'all'
        ? 'Saldo total'
        : 'Saldo Atual'

  return (
    <div className="page-stack dashboard-page">
      <header className="page-heading dashboard-heading">
        <div>
          <p className="eyebrow">{household.household.name}</p>
          <h1>Resumo financeiro</h1>
          <p>
            {month > currentMonth
              ? 'Projeção com lançamentos e itens fixos previstos.'
              : month === currentMonth
                ? 'Realizado até agora e compromissos ainda previstos.'
                : 'Valores realizados e lançamentos pendentes do período.'}
          </p>
        </div>
        <div className="dashboard-heading-actions">
          <div className="month-selector" aria-label="Selecionar mês">
            <button
              className="icon-button"
              type="button"
              aria-label="Mês anterior"
              onClick={() => setMonth((current) => shiftMonth(current, -1))}
            >
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <strong>{formatMonthLabel(month)}</strong>
            <button
              className="icon-button"
              type="button"
              aria-label="Próximo mês"
              onClick={() => setMonth((current) => shiftMonth(current, 1))}
            >
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>
          {householdQuery.permissions.canCreateTransactions && (
            <button
              className="primary-button page-heading-action"
              type="button"
              onClick={() => openTransactionModal(month === currentMonth ? today : range.start)}
            >
              <Plus size={18} aria-hidden="true" />
              Novo lançamento
            </button>
          )}
        </div>
      </header>

      <WalletSelector
        value={walletFilter}
        onChange={setWalletFilter}
        label="Filtrar resumo financeiro por carteira"
      />

      <section className="dashboard-summary-grid" aria-label="Resumo do mês">
        <article className="summary-card balance-card">
          <span className="summary-card-icon"><CircleDollarSign size={19} /></span>
          <span className="summary-card-label">{balanceCardLabel}</span>
          <strong>{formatCurrency(currentBalanceCents)}</strong>
          {householdQuery.permissions.canManageBalance && (
            <button
              className="text-button summary-action"
              type="button"
              onClick={() => setAdjustBalanceOpen(true)}
            >
              <Pencil size={14} aria-hidden="true" />
              Ajustar saldos iniciais
            </button>
          )}
        </article>
        <article className="summary-card income-card">
          <span className="summary-card-icon"><ArrowDownLeft size={19} /></span>
          <span className="summary-card-label">Entradas do mês</span>
          <strong>{formatCurrency(incomeCents)}</strong>
          <span className="summary-card-caption">
            {formatCurrency(incomeRealizedCents)} realizado · {formatCurrency(incomePlannedCents)} previsto
          </span>
        </article>
        <article className="summary-card expense-card">
          <span className="summary-card-icon"><ArrowUpRight size={19} /></span>
          <span className="summary-card-label">Saídas do mês</span>
          <strong>{formatCurrency(expenseCents)}</strong>
          <span className="summary-card-caption">
            {formatCurrency(expenseRealizedCents)} realizado · {formatCurrency(expensePlannedCents)} previsto
          </span>
        </article>
        {walletFilter !== 'benefit' && (
          <article className="summary-card reserve-card">
            <span className="summary-card-icon"><CircleDollarSign size={19} /></span>
            <span className="summary-card-label">Reserva de emergência</span>
            <strong>{formatCurrency(reserveMonthCents)}</strong>
            <span className="summary-card-caption">
              Aporte no mês · {formatCurrency(reserveAccumulatedCents)} programado no total
            </span>
          </article>
        )}
        <article className={`summary-card net-card${projectedBalanceCents < 0 ? ' negative' : ''}`}>
          <span className="summary-card-icon"><ReceiptText size={19} /></span>
          <span className="summary-card-label">
            {month < currentMonth ? 'Resultado realizado' : 'Saldo previsto'}
          </span>
          <strong>{formatCurrency(projectedBalanceCents)}</strong>
          <span className="summary-card-caption">
            {month < currentMonth
              ? 'Entradas menos despesas realizadas'
              : `Saldo atual + previsões até ${formatMonthLabel(month)}`}
          </span>
        </article>
        {walletFilter !== 'benefit' && (
          <article className="summary-card benefit-card">
            <span className="summary-card-icon"><CircleDollarSign size={19} /></span>
            <span className="summary-card-label">Saldo do Ticket (VA/VR)</span>
            <strong>{formatCurrency(benefitBalanceCents)}</strong>
            <span className="summary-card-caption">Benefício separado do dinheiro livre</span>
          </article>
        )}
      </section>

      <section className="dashboard-chart-grid">
        <article className="content-card chart-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Realizadas e previstas</p>
              <h2>Por categoria</h2>
            </div>
            <strong>{formatCurrency(expenseCents)}</strong>
          </div>
          {categoryExpenses.length ? (
            <div className="category-chart-layout">
              <div className="donut-chart">
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie
                      data={categoryExpenses}
                      dataKey="amount"
                      nameKey="name"
                      innerRadius="58%"
                      outerRadius="88%"
                      paddingAngle={2}
                      stroke="none"
                    >
                      {categoryExpenses.map((category) => (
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
              <ul className="category-chart-legend">
                {categoryExpenses.map((category) => {
                  const Icon = getCategoryIcon(category.icon)
                  return (
                    <li key={category.id}>
                      <span className="chart-category-mark" style={{ color: category.color }}>
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <span className="chart-category-name">{category.name}</span>
                      <span className="chart-category-amount">{formatCurrency(category.amount)}</span>
                      <span className="chart-category-percent">
                        {percentageFormatter.format(category.percentage)}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : (
            <div className="chart-empty-state">Nenhuma despesa registrada ou prevista neste mês.</div>
          )}
        </article>

        <article className="content-card chart-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Janela de seis meses</p>
              <h2>Receitas, despesas e reserva</h2>
            </div>
          </div>
          <p className="chart-caption">Valores realizados, pendentes e compromissos recorrentes.</p>
          <div className="bar-chart">
            <ResponsiveContainer width="100%" height={290}>
              <BarChart data={chartData} margin={{ top: 10, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e7e5e4" />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  interval="preserveStartEnd"
                  minTickGap={8}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={70}
                  tickFormatter={(value: number) => formatCompactCurrency(value)}
                />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value ?? 0))}
                  contentStyle={{ borderRadius: 12, borderColor: '#e7e5e4' }}
                />
                <Legend wrapperStyle={{ fontSize: '0.75rem' }} />
                <Bar dataKey="income" name="Entradas" fill="#16a34a" radius={[5, 5, 0, 0]} />
                <Bar dataKey="expenses" name="Saídas" fill="#ef4444" radius={[5, 5, 0, 0]} />
                <Bar dataKey="reserve" name="Reserva" fill="#0d9488" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>
      </section>

      <section className="dashboard-lower-grid">
        <article className="content-card recent-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Atividade recente</p>
              <h2>Últimos lançamentos</h2>
            </div>
            <Link className="text-link" to="/transactions">Ver todos</Link>
          </div>
          {recentTransactions.length ? (
            <ul className="recent-transaction-list">
              {recentTransactions.map((transaction) => {
                const isIncome = transaction.type === 'income'
                const Icon = getCategoryIcon(transaction.categories?.icon)
                return (
                  <li className="recent-transaction-row" key={transaction.id}>
                    <span
                      className="recent-category-icon"
                      style={{
                        color: transaction.categories?.color ?? '#78716c',
                        backgroundColor: transaction.categories
                          ? `${transaction.categories.color}1A`
                          : undefined,
                      }}
                    >
                      <Icon size={18} aria-hidden="true" />
                    </span>
                    <span className="recent-transaction-description">
                      <strong>{transaction.description || transaction.categories?.name || 'Lançamento'}</strong>
                      <span>
                        {formatLocalDate(transaction.occurred_on)} · {transaction.categories?.name ?? 'Sem categoria'}
                        {transaction.wallet_type === 'benefit' && (
                          <> · <span className="wallet-badge">{getWalletLabel('benefit')}</span></>
                        )}
                      </span>
                    </span>
                    <strong className={isIncome ? 'income-value' : 'expense-value'}>
                      {isIncome ? '+' : '−'}{formatCurrency(transaction.amount_cents)}
                    </strong>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="chart-empty-state">Nenhum lançamento registrado ainda.</div>
          )}
        </article>

        <article className="content-card participants-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Ambiente financeiro</p>
              <h2>Participantes do casal</h2>
            </div>
            <span className="count-badge">{household.members.length}/2</span>
          </div>
          <ul className="member-list compact-member-list">
            {household.members.map((member) => (
              <li className="member-row" key={member.user_id}>
                <span className="member-avatar" aria-hidden="true">
                  {(member.profiles.display_name?.[0] ?? '?').toLocaleUpperCase('pt-BR')}
                </span>
                <div className="member-info">
                  <strong>{member.profiles.display_name ?? 'Nome não informado'}</strong>
                  <span>{member.role === 'admin' ? 'Administrador' : 'Participante'}</span>
                </div>
              </li>
            ))}
          </ul>
          {onlyOneMember && householdQuery.isAdmin && (
            <Link className="secondary-button button-link participant-invite-link" to="/settings">
              Convidar participante
            </Link>
          )}
          {onlyOneMember && !householdQuery.isAdmin && (
            <p className="muted-text">Aguardando o administrador convidar outra pessoa.</p>
          )}
        </article>
      </section>

      {adjustBalanceOpen && (
        <InitialBalanceDialog
          householdId={household.household.id}
          accountId={primaryAccountId}
          initialBalanceCents={balanceQuery.data?.initial_balance_cents ?? 0}
          initialBenefitBalanceCents={balanceQuery.data?.initial_benefit_balance_cents ?? 0}
          onClose={() => setAdjustBalanceOpen(false)}
        />
      )}
    </div>
  )
}

function InitialBalanceDialog({
  householdId,
  accountId,
  initialBalanceCents,
  initialBenefitBalanceCents,
  onClose,
}: {
  householdId: string
  accountId: string
  initialBalanceCents: number
  initialBenefitBalanceCents: number
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [mainValue, setMainValue] = useState(formatCurrency(initialBalanceCents))
  const [benefitValue, setBenefitValue] = useState(formatCurrency(initialBenefitBalanceCents))
  const [errorMessage, setErrorMessage] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage('')

    let mainCents: number
    let benefitCents: number
    try {
      mainCents = parseCurrencyToCents(mainValue)
      benefitCents = parseCurrencyToCents(benefitValue)
    } catch {
      setErrorMessage('Informe valores iniciais válidos.')
      return
    }

    setSaving(true)
    try {
      const { error } = await supabase
        .from('accounts')
        .update({
          initial_balance_cents: mainCents,
          initial_benefit_balance_cents: benefitCents,
        })
        .eq('id', accountId)
        .eq('household_id', householdId)
      if (error) throw error

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['account-balances'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      toast.success('Saldos iniciais atualizados.')
      onClose()
    } catch {
      setErrorMessage('Não foi possível atualizar o saldo inicial.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Ajustar saldos iniciais" onClose={onClose}>
      <form className="modal-form" onSubmit={save} noValidate>
        <p className="muted-text">
          Os saldos atuais são calculados separadamente a partir destes valores e dos lançamentos pagos.
        </p>
        <label className="form-field">
          <span>Saldo inicial da Conta / Salário</span>
          <input
            className="text-input"
            autoFocus
            inputMode="decimal"
            value={mainValue}
            onChange={(event) => setMainValue(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span>Saldo inicial do Ticket (VA/VR)</span>
          <input
            className="text-input"
            inputMode="decimal"
            value={benefitValue}
            onChange={(event) => setBenefitValue(event.target.value)}
          />
        </label>
        {errorMessage && <p className="field-error" role="alert">{errorMessage}</p>}
        <div className="modal-actions">
          <button className="quiet-button" type="button" onClick={onClose}>Cancelar</button>
          <button className="primary-button" type="submit" disabled={saving}>
            {saving ? 'Salvando…' : 'Salvar saldos'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function formatCompactCurrency(cents: number) {
  const reais = cents / 100
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(reais)
}
