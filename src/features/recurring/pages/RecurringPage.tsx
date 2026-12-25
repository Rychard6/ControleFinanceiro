import { useQueryClient } from '@tanstack/react-query'
import { CalendarClock, CircleDollarSign, Pause, Pencil, Play, Plus, StopCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/Modal'
import { useCategories } from '@/features/categories/hooks/useCategories'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { useRecurringItems } from '@/features/recurring/hooks/useRecurringItems'
import type { RecurringItem, RecurringKind } from '@/features/recurring/recurrence'
import { getRecurringItemEndMonth } from '@/features/recurring/recurrence'
import { getWalletLabel, parseWalletType, walletTypeOptions } from '@/features/wallets/wallet'
import type { WalletType } from '@/features/wallets/wallet'
import { supabase } from '@/lib/supabase'
import { formatCurrency, parseCurrencyToCents } from '@/utils/currency'
import { formatMonthLabel, getCurrentMonthKey } from '@/utils/date'

type FormValues = {
  kind: RecurringKind
  walletType: WalletType
  description: string
  amount: string
  categoryId: string
  dueDay: string
  effectiveMonth: string
  durationMonths: string
}

function createEmptyForm(month: string): FormValues {
  return {
    kind: 'expense',
    walletType: 'main',
    description: '',
    amount: '',
    categoryId: '',
    dueDay: '1',
    effectiveMonth: month,
    durationMonths: '',
  }
}

function getKindLabel(kind: string) {
  if (kind === 'income') return 'Receita'
  if (kind === 'emergency_fund') return 'Reserva de emergência'
  return 'Despesa fixa'
}

export function RecurringPage() {
  const currentMonth = getCurrentMonthKey()
  const household = useHousehold()
  const categoriesQuery = useCategories()
  const recurringQuery = useRecurringItems()
  const queryClient = useQueryClient()
  const householdId = household.data?.household.id
  const [form, setForm] = useState<FormValues>(() => createEmptyForm(currentMonth))
  const [editingItem, setEditingItem] = useState<RecurringItem | null>(null)
  const [formError, setFormError] = useState('')
  const [stoppingItem, setStoppingItem] = useState<RecurringItem | null>(null)
  const [stopMonth, setStopMonth] = useState(currentMonth)
  const [isSaving, setIsSaving] = useState(false)
  const [isStopping, setIsStopping] = useState(false)

  const categories = categoriesQuery.data ?? []
  const selectableCategories = useMemo(
    () =>
      categories.filter(
        (category) =>
          category.type === form.kind &&
          category.allowed_wallets.includes(form.walletType) &&
          (!category.is_archived || category.id === editingItem?.category_id),
      ),
    [categories, editingItem?.category_id, form.kind, form.walletType],
  )
  const activeItems = useMemo(
    () =>
      (recurringQuery.data ?? []).filter((item) => {
        const lastMonth = getRecurringItemEndMonth(item)
        return item.is_paused || lastMonth === null || lastMonth >= currentMonth
      }),
    [currentMonth, recurringQuery.data],
  )
  const canCreate = household.permissions.canCreateTransactions
  const canEdit = household.permissions.canEditTransactions

  const setPaused = async (item: RecurringItem, paused: boolean) => {
    if (!householdId || !canEdit) return
    try {
      const { error } = await supabase.rpc('set_recurring_item_paused', {
        p_item_id: item.id,
        p_paused: paused,
      })
      if (error) throw error
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['recurring-items', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      toast.success(paused ? 'Item pausado.' : 'Item retomado.')
    } catch {
      toast.error('Não foi possível alterar a pausa do item.')
    }
  }

  const updateForm = <Key extends keyof FormValues>(key: Key, value: FormValues[Key]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const startEditing = (item: RecurringItem) => {
    const effectiveMonth =
      item.starts_on.slice(0, 7) > currentMonth
        ? item.starts_on.slice(0, 7)
        : currentMonth
    setEditingItem(item)
    setForm({
      kind: item.kind,
      walletType: item.kind === 'income' ? item.wallet_type : 'main',
      description: item.description,
      amount: formatCurrency(item.amount_cents),
      categoryId: item.category_id ?? '',
      dueDay: String(item.due_day),
      effectiveMonth,
      durationMonths: item.duration_months?.toString() ?? '',
    })
    setFormError('')
    document.getElementById('recurring-form-heading')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  }

  const cancelEditing = () => {
    setEditingItem(null)
    setForm(createEmptyForm(currentMonth))
    setFormError('')
  }

  const saveItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError('')

    if (!householdId || (editingItem ? !canEdit : !canCreate)) {
      setFormError('Você não tem permissão para alterar itens recorrentes.')
      return
    }

    const amountCents = (() => {
      try {
        return parseCurrencyToCents(form.amount)
      } catch {
        return 0
      }
    })()
    const dueDay = Number(form.dueDay)
    const durationMonths = form.durationMonths ? Number(form.durationMonths) : null
    const isReserve = form.kind === 'emergency_fund'
    if (!form.description.trim()) {
      setFormError('Informe uma descrição.')
      return
    }
    if (amountCents <= 0) {
      setFormError('Informe um valor maior que zero.')
      return
    }
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      setFormError('Informe um dia de vencimento entre 1 e 31.')
      return
    }
    if (
      durationMonths !== null &&
      (!Number.isInteger(durationMonths) || durationMonths < 1 || durationMonths > 1200)
    ) {
      setFormError('A duração deve ser de 1 a 1.200 meses.')
      return
    }
    if (!isReserve && !form.categoryId) {
      setFormError('Selecione uma categoria.')
      return
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(form.effectiveMonth)) {
      setFormError('Selecione um mês válido.')
      return
    }

    setIsSaving(true)
    try {
      const { error } = await supabase.rpc('save_wallet_recurring_item', {
        p_household_id: householdId,
        p_item_id: editingItem?.id ?? null,
        p_effective_month: `${form.effectiveMonth}-01`,
        p_kind: form.kind,
        p_description: form.description.trim(),
        p_amount_cents: amountCents,
        p_category_id: isReserve ? null : form.categoryId,
        p_due_day: dueDay,
        p_duration_months: durationMonths,
        p_wallet_type: form.walletType,
      })
      if (error) throw error

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['recurring-items', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      toast.success(editingItem ? 'Planejamento atualizado a partir do mês escolhido.' : 'Item recorrente criado.')
      cancelEditing()
    } catch {
      setFormError('Não foi possível salvar. Verifique os dados e suas permissões.')
    } finally {
      setIsSaving(false)
    }
  }

  const openStopDialog = (item: RecurringItem) => {
    setStoppingItem(item)
    setStopMonth(
      item.starts_on.slice(0, 7) > currentMonth
        ? item.starts_on.slice(0, 7)
        : currentMonth,
    )
  }

  const stopItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!stoppingItem || !canEdit) return

    setIsStopping(true)
    try {
      const { error } = await supabase.rpc('stop_recurring_item', {
        p_item_id: stoppingItem.id,
        p_effective_month: `${stopMonth}-01`,
      })
      if (error) throw error

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['recurring-items', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ])
      toast.success(`Item encerrado a partir de ${formatMonthLabel(stopMonth)}.`)
      setStoppingItem(null)
    } catch {
      toast.error('Não foi possível encerrar o item. Confira o mês e suas permissões.')
    } finally {
      setIsStopping(false)
    }
  }

  if (
    household.isPending ||
    categoriesQuery.isPending ||
    recurringQuery.isPending
  ) {
    return <p className="page-status">Carregando planejamento…</p>
  }
  if (
    household.error ||
    !household.data ||
    categoriesQuery.error ||
    recurringQuery.error
  ) {
    return (
      <p className="page-status error-notice" role="alert">
        Não foi possível carregar os itens recorrentes.
      </p>
    )
  }

  return (
    <div className="page-stack recurring-page">
      <header className="page-heading recurring-heading">
        <div>
          <p className="eyebrow">Organize os próximos meses</p>
          <h1>Fixos e planejamento</h1>
          <p>Cadastre receitas, despesas fixas e aportes para prever seu orçamento.</p>
        </div>
        <nav className="recurring-quick-links" aria-label="Outras opções">
          <Link className="quiet-button" to="/categories">Categorias</Link>
          <Link className="quiet-button" to="/settings">Configurações</Link>
        </nav>
      </header>

      <section className="content-card recurring-form-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">{editingItem ? 'Alteração segura' : 'Novo compromisso'}</p>
            <h2 id="recurring-form-heading">
              {editingItem ? 'Editar planejamento' : 'Adicionar item fixo'}
            </h2>
          </div>
          {!editingItem && <CalendarClock size={23} aria-hidden="true" />}
        </div>
        {!canCreate && !editingItem ? (
          <p className="muted-text">Você não tem permissão para adicionar itens recorrentes.</p>
        ) : editingItem && !canEdit ? (
          <p className="muted-text">Você não tem permissão para editar itens recorrentes.</p>
        ) : (
          <form className="recurring-form" onSubmit={saveItem} noValidate>
            <label className="form-field">
              <span>Tipo</span>
              <select
                className="text-input"
                value={form.kind}
                onChange={(event) => {
                  const value = event.target.value
                  if (
                    value !== 'expense' &&
                    value !== 'income' &&
                    value !== 'emergency_fund'
                  ) {
                    return
                  }
                  const kind: RecurringKind = value
                  setForm((current) => ({
                    ...current,
                    kind,
                    categoryId: '',
                    walletType: kind !== 'income' ? 'main' : current.walletType,
                  }))
                }}
              >
                <option value="expense">Despesa fixa</option>
                <option value="income">Receita prevista</option>
                <option value="emergency_fund">Reserva de emergência</option>
              </select>
            </label>
            <label className="form-field">
              <span>Descrição</span>
              <input
                className="text-input"
                value={form.description}
                maxLength={120}
                placeholder={form.kind === 'emergency_fund' ? 'Aporte mensal' : 'Ex.: Aluguel ou salário'}
                onChange={(event) => updateForm('description', event.target.value)}
              />
            </label>
            <label className="form-field">
              <span>Valor mensal</span>
              <div className="amount-input-wrap">
                <span>R$</span>
                <input
                  className="amount-input"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={form.amount}
                  onChange={(event) => updateForm('amount', event.target.value)}
                />
              </div>
            </label>
            {form.kind === 'emergency_fund' ? (
              <p className="muted-text recurring-wallet-note">
                Reserva de emergência vinculada à Conta / Salário.
              </p>
            ) : form.kind === 'expense' ? (
              <p className="muted-text recurring-wallet-note">
                Despesas fixas da casa são planejadas em Dinheiro em Conta.
              </p>
            ) : (
              <label className="form-field">
                <span>Carteira / origem</span>
                <select
                  className="text-input"
                  value={form.walletType}
                  onChange={(event) => updateForm('walletType', parseWalletType(event.target.value))}
                >
                  {walletTypeOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
              </label>
            )}
            {form.kind !== 'emergency_fund' && (
              <label className="form-field">
                <span>Categoria</span>
                <select
                  className="text-input"
                  value={form.categoryId}
                  onChange={(event) => updateForm('categoryId', event.target.value)}
                >
                  <option value="">Selecione uma categoria</option>
                  {selectableCategories.map((category) => (
                    <option key={category.id} value={category.id}>{category.name}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="form-field">
              <span>Dia de vencimento</span>
              <input
                className="text-input"
                type="number"
                min={1}
                max={31}
                step={1}
                value={form.dueDay}
                onChange={(event) => updateForm('dueDay', event.target.value)}
              />
            </label>
            <label className="form-field">
              <span>{editingItem ? 'Aplicar alteração a partir de' : 'Mês de início'}</span>
              <input
                className="text-input"
                type="month"
                min={editingItem && editingItem.starts_on.slice(0, 7) > currentMonth
                  ? editingItem.starts_on.slice(0, 7)
                  : currentMonth}
                max={editingItem ? getRecurringItemEndMonth(editingItem) ?? undefined : undefined}
                value={form.effectiveMonth}
                onChange={(event) => updateForm('effectiveMonth', event.target.value)}
              />
            </label>
            <label className="form-field">
              <span>Duração em meses</span>
              <input
                className="text-input"
                type="number"
                min={1}
                max={1200}
                step={1}
                placeholder="Sem prazo: contínuo"
                value={form.durationMonths}
                onChange={(event) => updateForm('durationMonths', event.target.value)}
              />
              <span className="muted-text">Deixe vazio para recorrência contínua.</span>
            </label>
            {formError && <p className="field-error" role="alert">{formError}</p>}
            <div className="recurring-form-actions">
              {editingItem && (
                <button className="quiet-button" type="button" onClick={cancelEditing}>
                  Cancelar
                </button>
              )}
              <button className="primary-button" type="submit" disabled={isSaving}>
                {isSaving ? 'Salvando…' : editingItem ? 'Salvar a partir deste mês' : (
                  <><Plus size={17} aria-hidden="true" /> Adicionar ao planejamento</>
                )}
              </button>
            </div>
          </form>
        )}
      </section>

      <section className="content-card recurring-list-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Ativos neste mês ou no futuro</p>
            <h2>Compromissos programados</h2>
          </div>
          <span className="count-badge">{activeItems.length}</span>
        </div>
        {activeItems.length ? (
          <ul className="recurring-list">
            {activeItems.map((item) => {
              const category = categories.find((entry) => entry.id === item.category_id)
              const isReserve = item.kind === 'emergency_fund'
              const lastMonth = getRecurringItemEndMonth(item)
              const kindClass = isReserve
                ? 'recurring-kind-reserve'
                : item.kind === 'income'
                  ? 'recurring-kind-income'
                  : 'recurring-kind-expense'
              return (
                <li className="recurring-item" key={item.id}>
                  <span className={`recurring-item-icon ${kindClass}`} aria-hidden="true">
                    <CircleDollarSign size={20} />
                  </span>
                  <div className="recurring-item-main">
                    <div className="recurring-item-title">
                      <strong>{item.description}</strong>
                      <span className={`recurring-kind-label ${kindClass}`}>{getKindLabel(item.kind)}</span>
                      <span className="wallet-badge">{getWalletLabel(item.wallet_type)}</span>
                      {item.is_paused && <span className="count-badge">Pausado</span>}
                    </div>
                    <span className="recurring-item-meta">
                      {category?.name ?? (isReserve ? 'Aporte separado da despesa' : 'Categoria')}
                      {' · '}dia {item.due_day}
                      {' · '}desde {formatMonthLabel(item.starts_on.slice(0, 7))}
                      {lastMonth ? ` até ${formatMonthLabel(lastMonth)}` : ' · contínuo'}
                    </span>
                  </div>
                  <strong className={`recurring-item-amount ${kindClass}`}>
                    {formatCurrency(item.amount_cents)}
                  </strong>
                  {(canEdit || canCreate) && (
                    <div className="recurring-item-actions">
                      {canEdit && (
                        <>
                          <button
                            className="quiet-button recurring-action"
                            type="button"
                            onClick={() => void setPaused(item, !item.is_paused)}
                          >
                            {item.is_paused ? (
                              <><Play size={15} aria-hidden="true" /> Retomar</>
                            ) : (
                              <><Pause size={15} aria-hidden="true" /> Pausar</>
                            )}
                          </button>
                          <button
                            className="quiet-button recurring-action"
                            type="button"
                            onClick={() => startEditing(item)}
                          >
                            <Pencil size={15} aria-hidden="true" />
                            Editar
                          </button>
                          <button
                            className="quiet-button recurring-action"
                            type="button"
                            onClick={() => openStopDialog(item)}
                          >
                            <StopCircle size={15} aria-hidden="true" />
                            Encerrar
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="chart-empty-state">
            Nenhum compromisso fixo cadastrado. Adicione uma receita, despesa ou aporte para planejar os meses futuros.
          </div>
        )}
      </section>

      {stoppingItem && (
        <Modal
          title="Encerrar item recorrente"
          description="O planejamento dos meses anteriores será preservado."
          onClose={() => setStoppingItem(null)}
        >
          <form className="modal-form" onSubmit={stopItem}>
            <label className="form-field">
              <span>Parar a partir de</span>
              <input
                className="text-input"
                type="month"
                min={currentMonth}
                max={getRecurringItemEndMonth(stoppingItem) ?? undefined}
                value={stopMonth}
                onChange={(event) => setStopMonth(event.target.value)}
                required
              />
            </label>
            <p className="muted-text">
              {stoppingItem.description} deixará de aparecer nas projeções a partir desse mês.
            </p>
            <div className="modal-actions">
              <button className="quiet-button" type="button" onClick={() => setStoppingItem(null)}>
                Cancelar
              </button>
              <button className="primary-button" type="submit" disabled={isStopping}>
                {isStopping ? 'Encerrando…' : 'Confirmar encerramento'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
