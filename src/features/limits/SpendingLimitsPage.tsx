import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, CircleGauge, Pencil, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/Modal'
import { useCategories } from '@/features/categories/hooks/useCategories'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { useTransactions } from '@/features/transactions/hooks/useTransactions'
import { getWalletLabel, walletTypeOptions } from '@/features/wallets/wallet'
import { parseWalletType } from '@/features/wallets/wallet'
import type { WalletType } from '@/features/wallets/wallet'
import { supabase } from '@/lib/supabase'
import { formatCurrency, parseCurrencyToCents } from '@/utils/currency'
import { getCurrentMonthKey, getMonthRange } from '@/utils/date'

type LimitForm = {
  walletType: WalletType
  categoryId: string
  amount: string
}

export function SpendingLimitsPage() {
  const household = useHousehold()
  const householdId = household.data?.household.id
  const queryClient = useQueryClient()
  const categoriesQuery = useCategories()
  const [formOpen, setFormOpen] = useState(false)
  const [editingLimitId, setEditingLimitId] = useState<string | null>(null)
  const [form, setForm] = useState<LimitForm>({ walletType: 'main', categoryId: '', amount: '' })
  const [errorMessage, setErrorMessage] = useState('')
  const monthRange = getMonthRange(getCurrentMonthKey())
  const transactionsQuery = useTransactions({ start: monthRange.start, end: monthRange.end })
  const limitsQuery = useQuery({
    queryKey: ['spending-limits', householdId],
    enabled: Boolean(householdId),
    queryFn: async () => {
      if (!householdId) throw new Error('Ambiente não encontrado.')
      const { data, error } = await supabase.from('spending_limits').select('*').eq('household_id', householdId).eq('is_active', true)
      if (error) throw error
      return data
    },
  })

  const categories = categoriesQuery.data ?? []
  const availableCategories = categories.filter(
    (category) =>
      category.type === 'expense' &&
      !category.is_archived &&
      category.allowed_wallets.includes(form.walletType),
  )
  const activeLimits = limitsQuery.data ?? []
  const spendByLimit = useMemo(() => {
    const transactions = transactionsQuery.data ?? []
    return new Map(
      activeLimits.map((limit) => [
        limit.id,
        transactions
          .filter(
            (transaction) =>
              transaction.status === 'paid' &&
              transaction.type === 'expense' &&
              transaction.wallet_type === limit.wallet_type &&
              (!limit.category_id || transaction.category_id === limit.category_id),
          )
          .reduce((total, transaction) => total + transaction.amount_cents, 0),
      ]),
    )
  }, [activeLimits, transactionsQuery.data])

  const saveLimit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage('')
    if (!householdId || !household.permissions.canManageBalance) {
      setErrorMessage('Somente quem gerencia o saldo pode alterar os limites.')
      return
    }
    try {
      const amountCents = parseCurrencyToCents(form.amount)
      if (amountCents <= 0) throw new Error('O limite precisa ser maior que zero.')
      const values = {
        wallet_type: form.walletType,
        category_id: form.categoryId || null,
        amount_cents: amountCents,
      }
      if (editingLimitId) {
        const { data, error } = await supabase
          .from('spending_limits')
          .update(values)
          .eq('id', editingLimitId)
          .eq('household_id', householdId)
          .select('id')
          .maybeSingle()
        if (error) throw error
        if (!data) throw new Error('Limite não encontrado.')
      } else {
        const { error } = await supabase.from('spending_limits').insert({ household_id: householdId, ...values })
        if (error) throw error
      }
      await queryClient.invalidateQueries({ queryKey: ['spending-limits', householdId] })
      setForm({ walletType: 'main', categoryId: '', amount: '' })
      setEditingLimitId(null)
      setFormOpen(false)
      toast.success(editingLimitId ? 'Limite atualizado.' : 'Limite criado.')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível salvar o limite.')
    }
  }

  const editLimit = (limit: NonNullable<typeof limitsQuery.data>[number]) => {
    setForm({
      walletType: parseWalletType(limit.wallet_type),
      categoryId: limit.category_id ?? '',
      amount: formatCurrency(limit.amount_cents),
    })
    setEditingLimitId(limit.id)
    setErrorMessage('')
    setFormOpen(true)
  }

  const deactivateLimit = async (id: string) => {
    if (!householdId || !household.permissions.canManageBalance) return
    try {
      const { error } = await supabase.from('spending_limits').update({ is_active: false }).eq('id', id).eq('household_id', householdId)
      if (error) throw error
      await queryClient.invalidateQueries({ queryKey: ['spending-limits', householdId] })
      toast.success('Limite removido da visão ativa.')
    } catch {
      toast.error('Não foi possível remover o limite.')
    }
  }

  if (household.isPending || categoriesQuery.isPending || limitsQuery.isPending || transactionsQuery.isPending) {
    return <p className="page-status">Carregando limites…</p>
  }
  if (household.error || !householdId || categoriesQuery.error || limitsQuery.error || transactionsQuery.error) {
    return <p className="page-status error-notice" role="alert">Não foi possível carregar os limites.</p>
  }

  return (
    <div className="page-stack limits-page">
      <header className="page-heading page-heading-with-action">
        <div><p className="eyebrow">Acompanhamento mensal</p><h1>Limites de Gastos</h1><p>Os gastos e os limites permanecem separados por carteira.</p></div>
        {household.permissions.canManageBalance && <button className="primary-button page-heading-action" type="button" onClick={() => setFormOpen(true)}><Plus size={18} /> Novo limite</button>}
      </header>
      <section className="limit-list" aria-label="Limites ativos">
        {activeLimits.length ? activeLimits.map((limit) => {
          const spent = spendByLimit.get(limit.id) ?? 0
          const ratio = spent / limit.amount_cents
          const percentage = Math.min(100, ratio * 100)
          const status = ratio >= 1 ? 'exceeded' : ratio >= 0.8 ? 'warning' : 'safe'
          const category = categories.find((entry) => entry.id === limit.category_id)
          const StatusIcon = status === 'safe' ? CheckCircle2 : status === 'warning' ? AlertTriangle : CircleGauge
          return (
            <article className={`content-card limit-card limit-${status}`} key={limit.id}>
              <div className="limit-card-top">
                <span className="limit-wallet-label">{getWalletLabel(limit.wallet_type)}</span>
                <StatusIcon size={20} aria-hidden="true" />
              </div>
              <h2>{category?.name ?? 'Limite geral da carteira'}</h2>
              <div className="limit-progress-wrap">
                <div className="limit-progress-ring" style={{ '--limit-progress': `${percentage}%` } as React.CSSProperties}><span>{Math.round(ratio * 100)}%</span></div>
                <div><span>Já gasto</span><strong>{formatCurrency(spent)}</strong><span>Restante</span><strong>{formatCurrency(Math.max(0, limit.amount_cents - spent))}</strong></div>
              </div>
              <div className="progress-track"><span style={{ width: `${percentage}%` }} /></div>
              <div className="limit-card-bottom">
                <span>Limite do mês · {formatCurrency(limit.amount_cents)}</span>
                {household.permissions.canManageBalance && <div className="limit-actions">
                  <button className="text-button" type="button" onClick={() => editLimit(limit)}><Pencil size={14} /> Editar</button>
                  <button className="text-button" type="button" onClick={() => void deactivateLimit(limit.id)}>Desativar</button>
                </div>}
              </div>
              <p className="limit-status-text">{status === 'safe' ? 'Dentro do limite' : status === 'warning' ? 'Atenção: acima de 80% do limite' : 'Limite ultrapassado'}</p>
            </article>
          )
        }) : <section className="content-card chart-empty-state">Nenhum limite ativo. {household.permissions.canManageBalance ? 'Crie um limite mensal para acompanhar os gastos.' : 'O administrador pode configurar os limites do casal.'}</section>}
      </section>
      {formOpen && (
        <Modal title={editingLimitId ? 'Editar limite mensal' : 'Novo limite mensal'} onClose={() => {
          setFormOpen(false)
          setEditingLimitId(null)
          setErrorMessage('')
        }}>
          <form className="modal-form" onSubmit={saveLimit}>
            <label className="form-field"><span>Carteira</span><select className="text-input" value={form.walletType} onChange={(event) => setForm((value) => ({ ...value, walletType: event.target.value as WalletType, categoryId: '' }))}>{walletTypeOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>
            <label className="form-field"><span>Categoria (opcional)</span><select className="text-input" value={form.categoryId} onChange={(event) => setForm((value) => ({ ...value, categoryId: event.target.value }))}><option value="">Limite geral da carteira</option>{availableCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label className="form-field"><span>Valor mensal</span><input className="text-input" inputMode="decimal" placeholder="0,00" value={form.amount} onChange={(event) => setForm((value) => ({ ...value, amount: event.target.value }))} required /></label>
            {errorMessage && <p className="field-error" role="alert">{errorMessage}</p>}
            <div className="modal-actions"><button className="quiet-button" type="button" onClick={() => {
              setFormOpen(false)
              setEditingLimitId(null)
              setErrorMessage('')
            }}>Cancelar</button><button className="primary-button" type="submit">Salvar limite</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}
