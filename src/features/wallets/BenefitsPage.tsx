import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, CalendarDays, CircleAlert } from 'lucide-react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useQuery } from '@tanstack/react-query'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { useTransactions } from '@/features/transactions/hooks/useTransactions'
import { supabase } from '@/lib/supabase'
import { formatCurrency } from '@/utils/currency'
import { formatLocalDate, getCurrentMonthKey, getMonthRange, shiftMonth } from '@/utils/date'

export function BenefitsPage() {
  const household = useHousehold()
  const householdId = household.data?.household.id
  const accountId = household.primaryAccountId
  const [month, setMonth] = useState(getCurrentMonthKey)
  const [tab, setTab] = useState<'overview' | 'details'>('overview')
  const range = getMonthRange(month)
  const transactionsQuery = useTransactions()
  const balanceQuery = useQuery({
    queryKey: ['account-balances', householdId, accountId],
    enabled: Boolean(householdId && accountId),
    queryFn: async () => {
      if (!householdId || !accountId) throw new Error('Conta principal não encontrada.')
      const { data, error } = await supabase
        .from('account_balances')
        .select('current_va_balance_cents, current_vr_balance_cents')
        .eq('id', accountId)
        .eq('household_id', householdId)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })

  const benefitTransactions = useMemo(
    () =>
      (transactionsQuery.data ?? []).filter(
        (transaction) => transaction.wallet_type === 'va' || transaction.wallet_type === 'vr',
      ),
    [transactionsQuery.data],
  )
  const monthBenefitTransactions = useMemo(
    () => benefitTransactions.filter((transaction) => transaction.occurred_on.startsWith(month)),
    [benefitTransactions, month],
  )
  const trend = useMemo(() => {
    const paid = benefitTransactions.filter((transaction) => transaction.status === 'paid')
    const transactionsSinceMonthStart = paid.filter((transaction) => transaction.occurred_on >= range.start)
    const deltaSinceMonthStart = (wallet: 'va' | 'vr') =>
      transactionsSinceMonthStart
        .filter((transaction) => transaction.wallet_type === wallet)
        .reduce(
          (total, transaction) =>
            total + (transaction.type === 'income' ? transaction.amount_cents : -transaction.amount_cents),
          0,
        )
    let va = (balanceQuery.data?.current_va_balance_cents ?? 0) - deltaSinceMonthStart('va')
    let vr = (balanceQuery.data?.current_vr_balance_cents ?? 0) - deltaSinceMonthStart('vr')
    const daily = new Map<string, { va: number; vr: number }>()
    for (const transaction of paid.filter((item) => item.occurred_on.startsWith(month))) {
      const row = daily.get(transaction.occurred_on) ?? { va: 0, vr: 0 }
      const delta = transaction.type === 'income' ? transaction.amount_cents : -transaction.amount_cents
      if (transaction.wallet_type === 'va') row.va += delta
      else row.vr += delta
      daily.set(transaction.occurred_on, row)
    }
    return [...daily.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, change]) => {
        va += change.va
        vr += change.vr
        return { date: date.slice(8), va, vr }
      })
  }, [balanceQuery.data, benefitTransactions, month, range.start])

  if (household.isPending || transactionsQuery.isPending || balanceQuery.isPending) {
    return <p className="page-status">Carregando saldos de benefícios…</p>
  }
  if (household.error || !householdId || !accountId || transactionsQuery.error || balanceQuery.error) {
    return <p className="page-status error-notice" role="alert">Não foi possível carregar os benefícios.</p>
  }

  const vaBalance = balanceQuery.data?.current_va_balance_cents ?? 0
  const vrBalance = balanceQuery.data?.current_vr_balance_cents ?? 0

  return (
    <div className="page-stack benefits-page">
      <header className="page-heading">
        <p className="eyebrow">Carteiras independentes</p>
        <h1>Vale-Alimentação e Vale-Refeição</h1>
        <p>Consulte cada saldo e seu histórico sem misturá-los ao dinheiro disponível para as contas.</p>
      </header>

      <div className="benefits-tabs" role="tablist" aria-label="Visão dos benefícios">
        <button type="button" role="tab" aria-selected={tab === 'overview'} className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>Visão Geral</button>
        <button type="button" role="tab" aria-selected={tab === 'details'} className={tab === 'details' ? 'active' : ''} onClick={() => setTab('details')}>Detalhes</button>
      </div>

      <section className="benefit-balance-grid">
        <article className="summary-card va-card">
          <span className="summary-card-label">Vale-Alimentação</span>
          <strong>{formatCurrency(vaBalance)}</strong>
          <span className="summary-card-caption">Saldo exclusivo para alimentação</span>
        </article>
        <article className="summary-card vr-card">
          <span className="summary-card-label">Vale-Refeição</span>
          <strong>{formatCurrency(vrBalance)}</strong>
          <span className="summary-card-caption">Saldo exclusivo para refeições</span>
        </article>
      </section>

      <div className="form-notice benefit-use-note">
        <CircleAlert size={18} aria-hidden="true" />
        <span>VA e VR são exclusivos para alimentação e refeição; não podem pagar contas da casa nem reserva de emergência.</span>
      </div>

      <section className="content-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">{tab === 'overview' ? 'Saldos separados' : 'Histórico diário'}</p>
            <h2>{tab === 'overview' ? 'Evolução no mês' : `Movimentações de ${month}`}</h2>
          </div>
          <div className="month-selector">
            <button className="icon-button" type="button" aria-label="Mês anterior" onClick={() => setMonth((value) => shiftMonth(value, -1))}>‹</button>
            <strong><CalendarDays size={15} aria-hidden="true" /> {month}</strong>
            <button className="icon-button" type="button" aria-label="Próximo mês" onClick={() => setMonth((value) => shiftMonth(value, 1))} disabled={month >= getCurrentMonthKey()}>›</button>
          </div>
        </div>
        <div className="benefit-chart">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" />
              <YAxis tickFormatter={(value: number) => formatCurrency(value)} width={88} />
              <Tooltip formatter={(value) => formatCurrency(Number(value ?? 0))} />
              <Legend />
              <Line type="monotone" dataKey="va" name="Vale-Alimentação" stroke="#8b5cf6" strokeWidth={3} dot={false} />
              <Line type="monotone" dataKey="vr" name="Vale-Refeição" stroke="#f97316" strokeWidth={3} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {tab === 'details' && (
        <section className="content-card">
          <div className="section-heading">
            <div><p className="eyebrow">Extrato exclusivo</p><h2>Movimentações</h2></div>
          </div>
          {monthBenefitTransactions.length ? (
            <ul className="recent-transaction-list">
              {monthBenefitTransactions.map((transaction) => (
                <li className="recent-transaction-row" key={transaction.id}>
                  <span className={`wallet-dot wallet-dot-${transaction.wallet_type}`} aria-hidden="true">
                    {transaction.type === 'income' ? <ArrowDownLeft size={17} /> : <ArrowUpRight size={17} />}
                  </span>
                  <span className="recent-transaction-description">
                    <strong>{transaction.description || (transaction.wallet_type === 'va' ? 'Vale-Alimentação' : 'Vale-Refeição')}</strong>
                    <span>{formatLocalDate(transaction.occurred_on)} · {transaction.wallet_type === 'va' ? 'VA' : 'VR'}</span>
                  </span>
                  <strong className={transaction.type === 'income' ? 'income-value' : 'expense-value'}>
                    {transaction.type === 'income' ? '+' : '−'}{formatCurrency(transaction.amount_cents)}
                  </strong>
                </li>
              ))}
            </ul>
          ) : <div className="chart-empty-state">Nenhum lançamento de VA ou VR neste mês.</div>}
        </section>
      )}
    </div>
  )
}
