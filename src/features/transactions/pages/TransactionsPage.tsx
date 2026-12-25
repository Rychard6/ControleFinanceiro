import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Plus, Search, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { toast } from 'sonner'
import { getCategoryIcon } from '@/features/categories/categoryIcons'
import { useCategories } from '@/features/categories/hooks/useCategories'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { useTransactions } from '@/features/transactions/hooks/useTransactions'
import { getWalletLabel, walletOptions, type WalletFilter } from '@/features/wallets/wallet'
import { supabase } from '@/lib/supabase'
import { formatCurrency } from '@/utils/currency'
import { formatLocalDate, formatMonthLabel, getCurrentMonthKey, getMonthRange, shiftMonth } from '@/utils/date'

type AppOutletContext = {
  openTransactionModal: (initialDate?: string) => void
}

type TypeFilter = 'all' | 'expense' | 'income'
type StatusFilter = 'all' | 'paid' | 'pending'

export function TransactionsPage() {
  const { openTransactionModal } = useOutletContext<AppOutletContext>()
  const householdQuery = useHousehold()
  const categoriesQuery = useCategories()
  const householdId = householdQuery.data?.household.id
  const canEditTransactions = householdQuery.permissions.canEditTransactions
  const [month, setMonth] = useState(getCurrentMonthKey)
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [walletFilter, setWalletFilter] = useState<WalletFilter>('all')
  const [search, setSearch] = useState('')
  const range = getMonthRange(month)
  const transactionsQuery = useTransactions({ start: range.start, end: range.end })
  const queryClient = useQueryClient()

  const refreshTransactions = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['transactions', householdId] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['account-balances'] }),
    ])
  }

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'paid' | 'pending' }) => {
      if (!householdId || !canEditTransactions) throw new Error('Permissão negada.')
      const { data, error } = await supabase
        .from('transactions')
        .update({ status })
        .eq('id', id)
        .eq('household_id', householdId)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Lançamento não encontrado.')
    },
    onSuccess: async () => {
      await refreshTransactions()
      toast.success('Status do lançamento atualizado.')
    },
    onError: () => toast.error('Não foi possível atualizar o status do lançamento.'),
  })

  const deleteTransaction = useMutation({
    mutationFn: async (id: string) => {
      if (!householdId || !canEditTransactions) throw new Error('Permissão negada.')
      const { data, error } = await supabase
        .from('transactions')
        .delete()
        .eq('id', id)
        .eq('household_id', householdId)
        .select('id')
        .maybeSingle()
      if (error) throw error
      if (!data) throw new Error('Lançamento não encontrado.')
    },
    onSuccess: async () => {
      await refreshTransactions()
      toast.success('Lançamento excluído.')
    },
    onError: () => toast.error('Não foi possível excluir o lançamento.'),
  })

  const visibleTransactions = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('pt-BR')
    return (transactionsQuery.data ?? []).filter((transaction) => {
      if (typeFilter !== 'all' && transaction.type !== typeFilter) return false
      if (categoryFilter && transaction.category_id !== categoryFilter) return false
      if (statusFilter !== 'all' && transaction.status !== statusFilter) return false
      if (walletFilter !== 'all' && transaction.wallet_type !== walletFilter) return false
      if (
        normalizedSearch &&
        ![
          transaction.description,
          transaction.categories?.name ?? '',
          transaction.profiles?.display_name ?? '',
        ]
          .join(' ')
          .toLocaleLowerCase('pt-BR')
          .includes(normalizedSearch)
      ) {
        return false
      }
      return true
    })
  }, [categoryFilter, search, statusFilter, transactionsQuery.data, typeFilter, walletFilter])

  if (householdQuery.isPending) {
    return <p className="page-status">Carregando lançamentos…</p>
  }
  if (
    householdQuery.error ||
    !householdQuery.data ||
    categoriesQuery.error ||
    transactionsQuery.error
  ) {
    return (
      <p className="page-status error-notice" role="alert">
        Não foi possível carregar os lançamentos.
      </p>
    )
  }
  if (categoriesQuery.isPending || transactionsQuery.isPending) {
    return <p className="page-status">Carregando lançamentos…</p>
  }

  const categories = categoriesQuery.data ?? []

  return (
    <div className="page-stack transactions-page">
      <header className="page-heading transactions-page-heading">
        <div>
          <p className="eyebrow">Movimentações do ambiente</p>
          <h1>Lançamentos</h1>
          <p>Consulte e filtre as entradas e despesas do ambiente.</p>
        </div>
        {householdQuery.permissions.canCreateTransactions && (
          <button
            className="primary-button page-heading-action"
            type="button"
            onClick={() =>
              openTransactionModal(month === getCurrentMonthKey() ? undefined : range.start)
            }
          >
            <Plus size={18} aria-hidden="true" />
            Novo lançamento
          </button>
        )}
      </header>

      <section className="content-card transaction-ledger-card">
        <div className="ledger-toolbar">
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
          <div className="ledger-toolbar-info">
            {month > getCurrentMonthKey() && <span className="count-badge">Visão prevista</span>}
            <span className="count-badge">
              {visibleTransactions.length}{' '}
              {visibleTransactions.length === 1 ? 'lançamento' : 'lançamentos'}
            </span>
          </div>
        </div>

        <div className="transaction-filters">
          <label className="search-field">
            <Search size={17} aria-hidden="true" />
            <input
              className="text-input"
              type="search"
              placeholder="Buscar descrição, categoria ou pessoa"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <select
            className="text-input"
            aria-label="Filtrar por tipo"
            value={typeFilter}
            onChange={(event) => {
              const value = event.currentTarget.value
              setTypeFilter(value === 'expense' || value === 'income' ? value : 'all')
            }}
          >
            <option value="all">Todos</option>
            <option value="income">Entradas</option>
            <option value="expense">Despesas</option>
          </select>
          <select
            className="text-input"
            aria-label="Filtrar por carteira"
            value={walletFilter}
            onChange={(event) => {
              const value = event.currentTarget.value
              setWalletFilter(value === 'main' || value === 'va' || value === 'vr' ? value : 'all')
            }}
          >
            {walletOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select
            className="text-input"
            aria-label="Filtrar por categoria"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
          >
            <option value="">Todas as categorias</option>
            {categories.map((category) => (
              <option value={category.id} key={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <select
            className="text-input"
            aria-label="Filtrar por status"
            value={statusFilter}
            onChange={(event) => {
              const value = event.currentTarget.value
              setStatusFilter(value === 'paid' || value === 'pending' ? value : 'all')
            }}
          >
            <option value="all">Todos os status</option>
            <option value="paid">Pago</option>
            <option value="pending">Pendente</option>
          </select>
        </div>

        {visibleTransactions.length ? (
          <ul className="ledger-list">
            {visibleTransactions.map((transaction) => {
              const Icon = getCategoryIcon(transaction.categories?.icon)
              const isIncome = transaction.type === 'income'
              const isWorking =
                (updateStatus.variables?.id === transaction.id && updateStatus.isPending) ||
                (deleteTransaction.variables === transaction.id && deleteTransaction.isPending)

              return (
                <li className="ledger-row" key={transaction.id}>
                  <span
                    className="ledger-category-icon"
                    style={{
                      color: transaction.categories?.color ?? '#78716c',
                      backgroundColor: transaction.categories
                        ? `${transaction.categories.color}1A`
                        : undefined,
                    }}
                  >
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <div className="ledger-main">
                    <strong>{transaction.description || transaction.categories?.name || 'Lançamento'}</strong>
                    <span>
                      {transaction.categories?.name ?? 'Sem categoria'} ·{' '}
                      {formatLocalDate(transaction.occurred_on)} ·{' '}
                      {transaction.profiles?.display_name ?? 'Participante'}
                      {transaction.wallet_type !== 'main' && (
                        <> · <span className="wallet-badge">{getWalletLabel(transaction.wallet_type)}</span></>
                      )}
                    </span>
                  </div>
                  <span className={`transaction-status status-${transaction.status}`}>
                    {transaction.status === 'paid' ? 'Pago' : 'Pendente'}
                  </span>
                  <strong className={`ledger-amount ${isIncome ? 'income-value' : 'expense-value'}`}>
                    {isIncome ? '+' : '−'}{formatCurrency(transaction.amount_cents)}
                  </strong>
                  {canEditTransactions && (
                    <div className="ledger-actions">
                      <button
                        className="quiet-button"
                        type="button"
                        disabled={isWorking}
                        onClick={() =>
                          updateStatus.mutate({
                            id: transaction.id,
                            status: transaction.status === 'paid' ? 'pending' : 'paid',
                          })
                        }
                      >
                        Marcar como {transaction.status === 'paid' ? 'pendente' : 'pago'}
                      </button>
                      <button
                        className="icon-button danger-icon-button"
                        type="button"
                        aria-label={`Excluir ${transaction.description || 'lançamento'}`}
                        title="Excluir lançamento"
                        disabled={isWorking}
                        onClick={() => {
                          if (window.confirm('Deseja excluir este lançamento?')) {
                            deleteTransaction.mutate(transaction.id)
                          }
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="ledger-empty-state">
            <span className="empty-state-icon"><Search size={22} aria-hidden="true" /></span>
            <h2>Nenhum lançamento encontrado</h2>
            <p>Ajuste os filtros ou registre uma nova entrada ou despesa.</p>
            {householdQuery.permissions.canCreateTransactions && (
              <button
                className="secondary-button"
                type="button"
                onClick={() =>
                  openTransactionModal(month === getCurrentMonthKey() ? undefined : range.start)
                }
              >
                <Plus size={17} aria-hidden="true" />
                Novo lançamento
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
