import { useQueryClient } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, CalendarDays, Salad, Utensils, WalletCards } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { useAuth } from '@/app/providers/AuthProvider'
import { Modal } from '@/components/ui/Modal'
import { getCategoryIcon } from '@/features/categories/categoryIcons'
import { useCategories } from '@/features/categories/hooks/useCategories'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { parseWalletType, walletTypeOptions } from '@/features/wallets/wallet'
import type { WalletType } from '@/features/wallets/wallet'
import { supabase } from '@/lib/supabase'
import { formatCurrency, parseCurrencyToCents } from '@/utils/currency'
import { getTodayLocalDate } from '@/utils/date'
import type { Database } from '@/types/database'

type TransactionType = 'expense' | 'income'
type OwnershipType = 'shared' | 'individual'
type TransactionStatus = 'paid' | 'pending'

const transactionSchema = z.object({
  amount: z.string().trim().min(1, 'Informe o valor do lançamento.'),
  date: z.string().min(1, 'Selecione uma data.'),
})

const transactionTabs: Array<{
  value: TransactionType
  label: string
  Icon: typeof ArrowDownLeft
}> = [
  { value: 'expense', label: 'Despesa', Icon: ArrowUpRight },
  { value: 'income', label: 'Entrada', Icon: ArrowDownLeft },
]

type TransactionModalProps = {
  initialDate?: string
  onClose: () => void
}

export function TransactionModal({ initialDate, onClose }: TransactionModalProps) {
  const { user } = useAuth()
  const householdQuery = useHousehold()
  const categoriesQuery = useCategories()
  const queryClient = useQueryClient()
  const submitting = useRef(false)
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [type, setType] = useState<TransactionType>('expense')
  const [walletType, setWalletType] = useState<WalletType>('main')
  const [ownership, setOwnership] = useState<OwnershipType>('shared')
  const [status, setStatus] = useState<TransactionStatus>(() =>
    initialDate && initialDate > getTodayLocalDate() ? 'pending' : 'paid',
  )
  const [paidBy, setPaidBy] = useState(user?.id ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [occurredOn, setOccurredOn] = useState(initialDate ?? getTodayLocalDate)
  const [description, setDescription] = useState('')
  const canCreateTransactions = householdQuery.permissions.canCreateTransactions
  const canManageCategories = householdQuery.permissions.canManageCategories
  const categories = (categoriesQuery.data ?? []).filter(
    (category) =>
      !category.is_archived &&
      category.type === type &&
      category.allowed_wallets.includes(walletType),
  )
  const members = householdQuery.data?.members ?? []
  const selectedCategory = categories.find((category) => category.id === categoryId)
  const SelectedCategoryIcon = getCategoryIcon(selectedCategory?.icon)

  useEffect(() => {
    if (!categories.length) {
      setCategoryId('')
      return
    }
    if (!categories.some((category) => category.id === categoryId)) {
      setCategoryId(categories[0].id)
    }
  }, [categories, categoryId])

  useEffect(() => {
    if (occurredOn > getTodayLocalDate()) setStatus('pending')
  }, [occurredOn])

  useEffect(() => {
    if (user && members.some((member) => member.user_id === user.id) && !paidBy) {
      setPaidBy(user.id)
    }
  }, [members, paidBy, user])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting.current) return
    setFieldErrors({})
    setFormError('')

    if (!canCreateTransactions) {
      setFormError('Você não tem permissão para registrar lançamentos.')
      return
    }

    const parsedForm = transactionSchema.safeParse({ amount, date: occurredOn })
    if (!parsedForm.success) {
      const nextErrors: Record<string, string> = {}
      for (const issue of parsedForm.error.issues) {
        const key = issue.path[0]
        if (typeof key === 'string') nextErrors[key] = issue.message
      }
      setFieldErrors(nextErrors)
      return
    }

    let amountCents: number
    try {
      amountCents = parseCurrencyToCents(parsedForm.data.amount)
    } catch {
      setFieldErrors({ amount: 'Informe um valor em reais válido.' })
      return
    }
    if (amountCents <= 0) {
      setFieldErrors({ amount: 'O valor precisa ser maior que zero.' })
      return
    }

    const householdId = householdQuery.data?.household.id
    const primaryAccountId = householdQuery.primaryAccountId
    if (!householdId || !primaryAccountId || !user) {
      setFormError('Não foi possível identificar seu ambiente. Atualize a página e tente novamente.')
      return
    }
    if (!categoryId) {
      setFieldErrors({ categoryId: 'Cadastre ou selecione uma categoria.' })
      return
    }
    if (type === 'expense' && !paidBy) {
      setFieldErrors({ paidBy: 'Selecione quem pagou.' })
      return
    }

    const args: Database['public']['Functions']['create_wallet_transaction']['Args'] = {
      p_household_id: householdId,
      p_wallet_type: walletType,
      p_type: type,
      p_amount_cents: amountCents,
      p_account_id: primaryAccountId,
      p_occurred_on: occurredOn,
      p_description: description.trim(),
      p_category_id: categoryId,
      p_paid_by: type === 'expense' ? paidBy : user.id,
      p_ownership_type: type === 'expense' ? ownership : 'shared',
      p_status: status,
      p_idempotency_key: idempotencyKey,
    }

    submitting.current = true
    setIsSaving(true)
    try {
      const { error } = await supabase.rpc('create_wallet_transaction', args)
      if (error) throw error

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['account-balances'] }),
      ])
      toast.success(type === 'expense' ? 'Despesa registrada.' : 'Entrada registrada.')
      onClose()
    } catch {
      submitting.current = false
      setIsSaving(false)
      setFormError('Não foi possível salvar. Confira os dados e tente novamente.')
    }
  }

  const loadingData =
    householdQuery.isPending ||
    (Boolean(householdQuery.data) && categoriesQuery.isPending)

  return (
    <Modal
      title="Novo lançamento"
      description="Registre uma despesa ou entrada na carteira escolhida."
      onClose={onClose}
      size="wide"
    >
      {loadingData ? (
        <p className="page-status modal-loading">Carregando categorias e participantes…</p>
      ) : householdQuery.error ||
        !householdQuery.data ||
        !householdQuery.primaryAccountId ||
        categoriesQuery.error ? (
        <p className="form-notice error-notice" role="alert">
          Não foi possível carregar os dados necessários para o lançamento.
        </p>
      ) : !canCreateTransactions ? (
        <p className="form-notice">Você não tem permissão para registrar lançamentos.</p>
      ) : (
        <form className="transaction-form" onSubmit={submit} noValidate>
          <div className="transaction-tabs" role="tablist" aria-label="Tipo de lançamento">
            {transactionTabs.map(({ value, label, Icon }) => (
              <button
                className={`transaction-tab${type === value ? ' active' : ''}`}
                type="button"
                role="tab"
                aria-selected={type === value}
                key={value}
                onClick={() => setType(value)}
              >
                <Icon size={17} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <fieldset className="form-field wallet-choice-field">
            <legend>Origem / carteira</legend>
            <div className="wallet-choice-grid">
              {walletTypeOptions.map((option) => {
                const Icon =
                  option.value === 'main'
                    ? WalletCards
                    : option.value === 'va'
                      ? Salad
                      : Utensils
                return (
                  <button
                    className={`wallet-choice wallet-choice-${option.value}${walletType === option.value ? ' active' : ''}`}
                    type="button"
                    key={option.value}
                    aria-pressed={walletType === option.value}
                    onClick={() => setWalletType(parseWalletType(option.value))}
                  >
                    <Icon size={20} aria-hidden="true" />
                    <span>{option.label}</span>
                  </button>
                )
              })}
            </div>
            {(walletType === 'va' || walletType === 'vr') && (
              <span className="muted-text">
                Benefício exclusivo para despesas permitidas de alimentação/refeição.
              </span>
            )}
          </fieldset>

          <label className="form-field amount-field">
            <span>Valor</span>
            <div className="amount-input-wrap">
              <span>R$</span>
              <input
                className="amount-input"
                type="text"
                inputMode="decimal"
                autoFocus
                placeholder="0,00"
                value={amount}
                aria-invalid={Boolean(fieldErrors.amount)}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            {fieldErrors.amount && <span className="field-error">{fieldErrors.amount}</span>}
          </label>

          <label className="form-field">
            <span>Categoria</span>
            <span className="category-select-wrap">
              <span
                className="category-icon"
                style={{
                  color: selectedCategory?.color ?? '#78716c',
                  backgroundColor: selectedCategory ? `${selectedCategory.color}1A` : undefined,
                }}
              >
                <SelectedCategoryIcon size={18} aria-hidden="true" />
              </span>
              <select
                className="text-input"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                aria-invalid={Boolean(fieldErrors.categoryId)}
              >
                <option value="">Selecione uma categoria</option>
                {categories.map((category) => (
                  <option value={category.id} key={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </span>
            {fieldErrors.categoryId && <span className="field-error">{fieldErrors.categoryId}</span>}
            {!categories.length && (
              <span className="muted-text">
                {canManageCategories ? (
                  <Link className="text-link inline-form-link" to="/categories" onClick={onClose}>
                    Criar categorias
                  </Link>
                ) : (
                  'Peça ao administrador para criar categorias.'
                )}
              </span>
            )}
          </label>

          <div className="transaction-field-grid">
            <label className="form-field">
              <span>Data</span>
              <span className="input-icon-wrap">
                <CalendarDays size={16} aria-hidden="true" />
                <input
                  className="text-input"
                  type="date"
                  value={occurredOn}
                  onChange={(event) => setOccurredOn(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.date)}
                />
              </span>
              {fieldErrors.date && <span className="field-error">{fieldErrors.date}</span>}
            </label>
            <label className="form-field">
              <span>Status</span>
              <select
                className="text-input"
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value === 'pending' ? 'pending' : 'paid')
                }
              >
                <option value="paid">Pago</option>
                <option value="pending">Pendente</option>
              </select>
            </label>
          </div>

          <label className="form-field">
            <span>Descrição <span className="optional-label">opcional</span></span>
            <input
              className="text-input"
              type="text"
              maxLength={160}
              placeholder="Ex.: Conta de luz"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>

          {type === 'expense' && (
            <section className="expense-options">
              <label className="form-field">
                <span>Quem pagou?</span>
                <select
                  className="text-input"
                  value={paidBy}
                  onChange={(event) => setPaidBy(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.paidBy)}
                >
                  <option value="">Selecione quem pagou</option>
                  {members.map((member) => (
                    <option value={member.user_id} key={member.user_id}>
                      {member.profiles.display_name ?? 'Participante'}
                      {member.user_id === user?.id ? ' (você)' : ''}
                    </option>
                  ))}
                </select>
                {fieldErrors.paidBy && <span className="field-error">{fieldErrors.paidBy}</span>}
              </label>

              <fieldset className="ownership-fieldset">
                <legend>Classificação</legend>
                <div className="ownership-options">
                  <button
                    className={`ownership-option${ownership === 'shared' ? ' active' : ''}`}
                    type="button"
                    aria-pressed={ownership === 'shared'}
                    onClick={() => setOwnership('shared')}
                  >
                    <strong>Compartilhada 50/50</strong>
                    <span>Dividir igualmente</span>
                  </button>
                  <button
                    className={`ownership-option${ownership === 'individual' ? ' active' : ''}`}
                    type="button"
                    aria-pressed={ownership === 'individual'}
                    onClick={() => setOwnership('individual')}
                  >
                    <strong>Individual</strong>
                    <span>Fica com quem pagou</span>
                  </button>
                </div>
              </fieldset>
            </section>
          )}

          {formError && (
            <p className="form-notice error-notice" role="alert">
              {formError}
            </p>
          )}

          <div className="modal-actions transaction-modal-actions">
            <button className="quiet-button" type="button" onClick={onClose}>
              Cancelar
            </button>
            <button
              className="primary-button"
              type="submit"
              disabled={isSaving || !categories.length}
            >
              {isSaving ? 'Salvando…' : 'Salvar lançamento'}
            </button>
          </div>
          {amount && (
            <p className="muted-text transaction-account-note">
              Valor a registrar: {formatCurrency(parseAmountForPreview(amount))}
            </p>
          )}
        </form>
      )}
    </Modal>
  )
}

function parseAmountForPreview(value: string) {
  try {
    return parseCurrencyToCents(value)
  } catch {
    return 0
  }
}
