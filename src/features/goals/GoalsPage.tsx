import { useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Check, Plus, Target, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/Modal'
import { useAuth } from '@/app/providers/AuthProvider'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { supabase } from '@/lib/supabase'
import { formatCurrency, parseCurrencyToCents } from '@/utils/currency'
import { getCurrentMonthKey, getTodayLocalDate } from '@/utils/date'

type GoalForm = {
  title: string
  target: string
  monthlyTarget: string
  targetDate: string
  color: string
}

const emptyGoal: GoalForm = {
  title: '',
  target: '',
  monthlyTarget: '',
  targetDate: '',
  color: '#22c55e',
}

export function GoalsPage() {
  const { user } = useAuth()
  const household = useHousehold()
  const householdId = household.data?.household.id
  const queryClient = useQueryClient()
  const [formOpen, setFormOpen] = useState(false)
  const [contributionGoal, setContributionGoal] = useState<string | null>(null)
  const [form, setForm] = useState(emptyGoal)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const goalsQuery = useQuery({
    queryKey: ['goals', householdId],
    enabled: Boolean(householdId),
    queryFn: async () => {
      if (!householdId) throw new Error('Ambiente não encontrado.')
      const { data, error } = await supabase.from('goals').select('*').eq('household_id', householdId).order('created_at')
      if (error) throw error
      return data
    },
  })
  const contributionsQuery = useQuery({
    queryKey: ['goal-contributions', householdId],
    enabled: Boolean(householdId),
    queryFn: async () => {
      if (!householdId) throw new Error('Ambiente não encontrado.')
      const { data, error } = await supabase
        .from('goal_contributions')
        .select('*')
        .eq('household_id', householdId)
        .order('occurred_on', { ascending: false })
      if (error) throw error
      return data
    },
  })

  const goals = goalsQuery.data ?? []
  const contributions = contributionsQuery.data ?? []
  const progressByGoal = useMemo(
    () =>
      new Map(
        goals.map((goal) => [
          goal.id,
          contributions
            .filter((contribution) => contribution.goal_id === goal.id)
            .reduce((total, contribution) => total + contribution.amount_cents, 0),
        ]),
      ),
    [contributions, goals],
  )
  const monthContributions = contributions
    .filter((item) => item.occurred_on.startsWith(getCurrentMonthKey()))
    .reduce((total, item) => total + item.amount_cents, 0)
  const monthlyTarget = goals
    .filter((goal) => !goal.is_completed)
    .reduce((total, goal) => total + (goal.monthly_target_cents ?? 0), 0)
  const monthlyProgress = monthlyTarget ? Math.min(100, (monthContributions / monthlyTarget) * 100) : 0

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['goals', householdId] }),
      queryClient.invalidateQueries({ queryKey: ['goal-contributions', householdId] }),
    ])
  }

  const saveGoal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage('')
    if (!householdId || !user) return
    try {
      const targetAmount = parseCurrencyToCents(form.target)
      const monthlyAmount = form.monthlyTarget ? parseCurrencyToCents(form.monthlyTarget) : null
      if (!form.title.trim() || targetAmount <= 0 || (monthlyAmount !== null && monthlyAmount <= 0)) {
        throw new Error('Informe um título e valores maiores que zero.')
      }
      const { error } = await supabase.from('goals').insert({
        household_id: householdId,
        title: form.title.trim(),
        target_amount_cents: targetAmount,
        monthly_target_cents: monthlyAmount,
        target_date: form.targetDate || null,
        color: form.color,
        icon: 'target',
        created_by: user.id,
        wallet_type: 'main',
      })
      if (error) throw error
      await invalidate()
      setForm(emptyGoal)
      setFormOpen(false)
      toast.success('Meta criada.')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível salvar a meta.')
    }
  }

  const addContribution = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!householdId || !user || !contributionGoal) return
    setErrorMessage('')
    try {
      const amountCents = parseCurrencyToCents(amount)
      if (amountCents <= 0) throw new Error('O aporte precisa ser maior que zero.')
      const { error } = await supabase.from('goal_contributions').insert({
        goal_id: contributionGoal,
        household_id: householdId,
        amount_cents: amountCents,
        occurred_on: getTodayLocalDate(),
        note: note.trim(),
        created_by: user.id,
        wallet_type: 'main',
      })
      if (error) throw error
      await invalidate()
      setContributionGoal(null)
      setAmount('')
      setNote('')
      toast.success('Aporte registrado em Dinheiro em Conta.')
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Não foi possível registrar o aporte.')
    }
  }

  const completeGoal = async (id: string, isCompleted: boolean) => {
    if (!householdId) return
    try {
      const { error } = await supabase.from('goals').update({ is_completed: !isCompleted }).eq('id', id).eq('household_id', householdId)
      if (error) throw error
      await invalidate()
      toast.success(isCompleted ? 'Meta reaberta.' : 'Meta concluída.')
    } catch {
      toast.error('Não foi possível atualizar a meta.')
    }
  }

  if (household.isPending || goalsQuery.isPending || contributionsQuery.isPending) {
    return <p className="page-status">Carregando metas…</p>
  }
  if (household.error || !householdId || goalsQuery.error || contributionsQuery.error) {
    return <p className="page-status error-notice" role="alert">Não foi possível carregar as metas.</p>
  }

  return (
    <div className="page-stack goals-page">
      <header className="page-heading page-heading-with-action">
        <div><p className="eyebrow">Planos do casal</p><h1>Metas</h1><p>Acompanhe objetivos compartilhados e registre aportes vinculados somente a Dinheiro em Conta.</p></div>
        <button className="primary-button page-heading-action" type="button" onClick={() => setFormOpen(true)}><Plus size={18} aria-hidden="true" /> Nova meta</button>
      </header>

      <section className="summary-card goals-month-card">
        <div>
          <span className="summary-card-label">Meta do mês</span>
          <strong>{formatCurrency(monthlyTarget)}</strong>
          <span className="summary-card-caption">{formatCurrency(monthContributions)} em aportes neste mês</span>
        </div>
        <div className="goal-progress-ring" style={{ '--goal-progress': `${monthlyProgress}%` } as React.CSSProperties}>
          <span>{Math.round(monthlyProgress)}%</span>
        </div>
      </section>

      <section className="goals-list" aria-label="Metas do casal">
        {goals.length ? goals.map((goal) => {
          const saved = progressByGoal.get(goal.id) ?? 0
          const percentage = Math.min(100, (saved / goal.target_amount_cents) * 100)
          return (
            <article className="content-card goal-card" key={goal.id}>
              <div className="goal-card-heading">
                <span className="goal-icon" style={{ color: goal.color, backgroundColor: `${goal.color}20` }}><Target size={21} aria-hidden="true" /></span>
                <div><h2>{goal.title}</h2><span className="goal-card-meta">{goal.target_date ? <><CalendarDays size={14} /> {goal.target_date}</> : 'Meta compartilhada'}</span></div>
                {goal.is_completed && <span className="count-badge"><Check size={14} /> Concluída</span>}
              </div>
              <div className="goal-amounts"><strong>{formatCurrency(saved)}</strong><span>de {formatCurrency(goal.target_amount_cents)}</span></div>
              <div className="progress-track"><span style={{ width: `${percentage}%`, backgroundColor: goal.color }} /></div>
              <div className="goal-footer">
                <span>{Math.round(percentage)}% alcançado{goal.monthly_target_cents ? ` · ${formatCurrency(goal.monthly_target_cents)}/mês` : ''}</span>
                <div>
                  <button className="quiet-button" type="button" onClick={() => void completeGoal(goal.id, goal.is_completed)}>
                    {goal.is_completed ? 'Reabrir' : 'Concluir'}
                  </button>
                  {!goal.is_completed && <button className="primary-button goal-contribute-button" type="button" onClick={() => setContributionGoal(goal.id)}><TrendingUp size={16} /> Registrar aporte</button>}
                </div>
              </div>
            </article>
          )
        }) : <section className="content-card chart-empty-state">Nenhuma meta ainda. Crie uma meta para começar a acompanhar o progresso do casal.</section>}
      </section>

      {formOpen && (
        <Modal title="Nova meta" description="As metas são acompanhadas apenas em Dinheiro em Conta." onClose={() => setFormOpen(false)}>
          <form className="modal-form" onSubmit={saveGoal}>
            <label className="form-field"><span>Nome da meta</span><input className="text-input" value={form.title} maxLength={100} onChange={(event) => setForm((value) => ({ ...value, title: event.target.value }))} required /></label>
            <label className="form-field"><span>Valor-alvo</span><input className="text-input" inputMode="decimal" placeholder="0,00" value={form.target} onChange={(event) => setForm((value) => ({ ...value, target: event.target.value }))} required /></label>
            <label className="form-field"><span>Objetivo mensal (opcional)</span><input className="text-input" inputMode="decimal" placeholder="0,00" value={form.monthlyTarget} onChange={(event) => setForm((value) => ({ ...value, monthlyTarget: event.target.value }))} /></label>
            <label className="form-field"><span>Data desejada (opcional)</span><input className="text-input" type="date" value={form.targetDate} onChange={(event) => setForm((value) => ({ ...value, targetDate: event.target.value }))} /></label>
            <label className="form-field"><span>Cor da meta</span><input className="color-input" type="color" value={form.color} onChange={(event) => setForm((value) => ({ ...value, color: event.target.value }))} /></label>
            {errorMessage && <p className="field-error" role="alert">{errorMessage}</p>}
            <div className="modal-actions"><button className="quiet-button" type="button" onClick={() => setFormOpen(false)}>Cancelar</button><button className="primary-button" type="submit">Criar meta</button></div>
          </form>
        </Modal>
      )}
      {contributionGoal && (
        <Modal title="Registrar aporte" description="O aporte fica vinculado à carteira Dinheiro em Conta." onClose={() => setContributionGoal(null)}>
          <form className="modal-form" onSubmit={addContribution}>
            <label className="form-field"><span>Valor</span><input className="text-input" inputMode="decimal" placeholder="0,00" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
            <label className="form-field"><span>Observação (opcional)</span><input className="text-input" value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} /></label>
            {errorMessage && <p className="field-error" role="alert">{errorMessage}</p>}
            <div className="modal-actions"><button className="quiet-button" type="button" onClick={() => setContributionGoal(null)}>Cancelar</button><button className="primary-button" type="submit">Salvar aporte</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}
