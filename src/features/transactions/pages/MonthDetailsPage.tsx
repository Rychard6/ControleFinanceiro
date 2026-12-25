import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { useTransactions } from '@/features/transactions/hooks/useTransactions'
import { getWalletLabel, walletTypeOptions, type WalletType } from '@/features/wallets/wallet'
import { formatCurrency } from '@/utils/currency'
import { formatLocalDate, formatMonthLabel, getCurrentMonthKey, getMonthRange, shiftMonth } from '@/utils/date'

type AppOutletContext = {
  openTransactionModal: (initialDate?: string) => void
}

export function MonthDetailsPage() {
  const { openTransactionModal } = useOutletContext<AppOutletContext>()
  const household = useHousehold()
  const [month, setMonth] = useState(getCurrentMonthKey)
  const [walletType, setWalletType] = useState<WalletType>('main')
  const range = getMonthRange(month)
  const transactionsQuery = useTransactions({ start: range.start, end: range.end, walletType })
  const transactions = transactionsQuery.data ?? []
  const paidTransactions = useMemo(() => transactions.filter((item) => item.status === 'paid'), [transactions])
  const incomeCents = paidTransactions.reduce((sum, item) => sum + (item.type === 'income' ? item.amount_cents : 0), 0)
  const expenseCents = paidTransactions.reduce((sum, item) => sum + (item.type === 'expense' ? item.amount_cents : 0), 0)
  const groups = useMemo(() => {
    const grouped = new Map<string, typeof transactions>()
    for (const transaction of transactions) {
      const current = grouped.get(transaction.occurred_on) ?? []
      current.push(transaction)
      grouped.set(transaction.occurred_on, current)
    }
    return [...grouped.entries()]
  }, [transactions])

  return (
    <div className="page-stack month-details-page">
      <header className="page-heading page-heading-with-action">
        <div><p className="eyebrow">{getWalletLabel(walletType)}</p><h1>Detalhes do Mês</h1><p>Resumo e lançamentos da carteira selecionada.</p></div>
        {household.permissions.canCreateTransactions && <button className="primary-button page-heading-action" type="button" onClick={() => openTransactionModal()}><Plus size={18} /> Novo lançamento</button>}
      </header>
      <section className="content-card month-picker-card">
        <button className="icon-button" type="button" aria-label="Mês anterior" onClick={() => setMonth((value) => shiftMonth(value, -1))}><ChevronLeft size={20} /></button>
        <strong>{formatMonthLabel(month)}</strong>
        <button className="icon-button" type="button" aria-label="Próximo mês" onClick={() => setMonth((value) => shiftMonth(value, 1))} disabled={month >= getCurrentMonthKey()}><ChevronRight size={20} /></button>
      </section>
      <div className="wallet-filter-row" role="group" aria-label="Filtrar carteira">
        {walletTypeOptions.map((option) => <button key={option.value} type="button" className={`wallet-filter-chip${walletType === option.value ? ' active' : ''}`} aria-pressed={walletType === option.value} onClick={() => setWalletType(option.value)}>{option.label}</button>)}
      </div>
      <section className="month-summary-grid" aria-label="Resumo do mês">
        <article className="content-card month-summary-card"><span>Entradas pagas</span><strong className="positive-value">{formatCurrency(incomeCents)}</strong></article>
        <article className="content-card month-summary-card"><span>Saídas pagas</span><strong className="negative-value">{formatCurrency(expenseCents)}</strong></article>
        <article className="content-card month-summary-card"><span>Saldo do mês</span><strong>{formatCurrency(incomeCents - expenseCents)}</strong></article>
      </section>
      <section className="month-transaction-list" aria-label="Lançamentos do mês">
        {transactionsQuery.isPending ? <p className="page-status">Carregando lançamentos…</p> : null}
        {transactionsQuery.error ? <p className="page-status error-notice" role="alert">Não foi possível carregar os lançamentos.</p> : null}
        {!transactionsQuery.isPending && !transactionsQuery.error && groups.length === 0 ? <section className="content-card chart-empty-state">Nenhum lançamento nesta carteira e mês.</section> : null}
        {groups.map(([date, items]) => (
          <section className="content-card month-day-group" key={date}>
            <h2>{formatLocalDate(date)}</h2>
            {items.map((transaction) => (
              <article className="month-transaction-row" key={transaction.id}>
                <span className="transaction-category-dot" style={{ backgroundColor: transaction.categories?.color ?? '#8b5cf6' }} aria-hidden="true" />
                <div className="month-transaction-description"><strong>{transaction.description || transaction.categories?.name || 'Lançamento'}</strong><span>{transaction.categories?.name ?? 'Sem categoria'} · {transaction.status === 'paid' ? 'Pago' : 'Pendente'}</span></div>
                <strong className={transaction.type === 'income' ? 'positive-value' : 'negative-value'}>{transaction.type === 'income' ? '+' : '−'} {formatCurrency(transaction.amount_cents)}</strong>
              </article>
            ))}
          </section>
        ))}
      </section>
    </div>
  )
}
