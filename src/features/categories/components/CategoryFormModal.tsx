import { zodResolver } from '@hookform/resolvers/zod'
import {
  Banknote,
  Car,
  CirclePlus,
  CreditCard,
  Ellipsis,
  Gamepad2,
  Gift,
  HeartPulse,
  Home,
  Plane,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
} from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { useAuth } from '@/app/providers/AuthProvider'
import { Modal } from '@/components/ui/Modal'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { supabase } from '@/lib/supabase'
import { useQueryClient } from '@tanstack/react-query'
import type { Tables } from '@/types/database'
import type { LucideIcon } from 'lucide-react'
import { walletTypeOptions, type WalletType } from '@/features/wallets/wallet'

const categoryTypes = ['expense', 'income'] as const
type CategoryType = (typeof categoryTypes)[number]

const categoryIcons: Array<{ value: string; label: string; Icon: LucideIcon }> = [
  { value: 'tag', label: 'Etiqueta', Icon: Tag },
  { value: 'home', label: 'Casa', Icon: Home },
  { value: 'shopping-cart', label: 'Mercado', Icon: ShoppingCart },
  { value: 'utensils', label: 'Alimentação', Icon: Utensils },
  { value: 'car', label: 'Transporte', Icon: Car },
  { value: 'receipt', label: 'Contas', Icon: Receipt },
  { value: 'heart-pulse', label: 'Saúde', Icon: HeartPulse },
  { value: 'gamepad-2', label: 'Lazer', Icon: Gamepad2 },
  { value: 'shopping-bag', label: 'Compras', Icon: ShoppingBag },
  { value: 'circle-ellipsis', label: 'Outros', Icon: Ellipsis },
  { value: 'wallet', label: 'Salário', Icon: Wallet },
  { value: 'credit-card', label: 'Benefícios', Icon: CreditCard },
  { value: 'trending-up', label: 'Renda extra', Icon: TrendingUp },
  { value: 'plus-circle', label: 'Entrada', Icon: CirclePlus },
  { value: 'banknote', label: 'Dinheiro', Icon: Banknote },
  { value: 'gift', label: 'Presente', Icon: Gift },
  { value: 'plane', label: 'Viagem', Icon: Plane },
]

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da categoria.'),
  type: z.enum(categoryTypes),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Escolha uma cor válida.'),
  icon: z.string().min(1, 'Selecione um ícone.'),
  allowedWallets: z.array(z.enum(['main', 'va', 'vr'])).min(1, 'Selecione ao menos uma carteira.'),
})

type CategoryValues = z.infer<typeof categorySchema>

type CategoryFormModalProps = {
  category?: Tables<'categories'>
  onClose: () => void
}

function getCategoryType(value: string): CategoryType {
  return value === 'income' ? 'income' : 'expense'
}

export function CategoryFormModal({ category, onClose }: CategoryFormModalProps) {
  const { user } = useAuth()
  const householdQuery = useHousehold()
  const queryClient = useQueryClient()
  const [formError, setFormError] = useState('')
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CategoryValues>({
    resolver: zodResolver(categorySchema),
    defaultValues: {
      name: category?.name ?? '',
      type: category ? getCategoryType(category.type) : 'expense',
      color: category?.color ?? '#7c3aed',
      icon: category?.icon ?? 'tag',
      allowedWallets: (category?.allowed_wallets as WalletType[] | undefined) ?? ['main'],
    },
  })

  const onSubmit = async (values: CategoryValues) => {
    const householdId = householdQuery.data?.household.id
    if (!householdId || !user) {
      setFormError('Não foi possível identificar seu ambiente. Atualize a página e tente novamente.')
      return
    }

    setFormError('')
    try {
      const result = category
        ? await supabase
            .from('categories')
            .update({
              name: values.name,
              type: values.type,
              color: values.color,
              icon: values.icon,
              allowed_wallets: values.allowedWallets,
            })
            .eq('id', category.id)
            .eq('household_id', householdId)
        : await supabase.from('categories').insert({
            household_id: householdId,
            name: values.name,
            type: values.type,
            color: values.color,
            icon: values.icon,
            allowed_wallets: values.allowedWallets,
          })

      if (result.error) throw result.error
      await queryClient.invalidateQueries({ queryKey: ['categories', householdId] })
      toast.success(category ? 'Categoria atualizada.' : 'Categoria criada.')
      onClose()
    } catch {
      setFormError('Não foi possível salvar. O nome talvez já esteja em uso.')
    }
  }

  const PreviewIcon = categoryIcons.find((option) => option.value === watch('icon'))?.Icon ?? Tag
  const previewColor = watch('color')
  const allowedWallets = watch('allowedWallets')

  return (
    <Modal title={category ? 'Editar categoria' : 'Nova categoria'} onClose={onClose}>
      <form className="modal-form" onSubmit={handleSubmit(onSubmit)} noValidate>
        <label className="form-field">
          <span>Nome</span>
          <input
            className="text-input"
            autoFocus
            placeholder="Ex.: Pets"
            aria-invalid={Boolean(errors.name)}
            {...register('name')}
          />
          {errors.name && <span className="field-error">{errors.name.message}</span>}
        </label>

        <label className="form-field">
          <span>Tipo</span>
          <select className="text-input" {...register('type')}>
            <option value="expense">Despesa</option>
            <option value="income">Entrada</option>
          </select>
        </label>

        <fieldset className="form-field wallet-permission-field">
          <legend>Carteiras permitidas</legend>
          <div className="wallet-permission-options">
            {walletTypeOptions.map((option) => (
              <label key={option.value}>
                <input
                  type="checkbox"
                  checked={allowedWallets.includes(option.value)}
                  onChange={(event) => {
                    const selected = event.target.checked
                      ? [...allowedWallets, option.value]
                      : allowedWallets.filter((wallet) => wallet !== option.value)
                    setValue('allowedWallets', selected, { shouldValidate: true })
                  }}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          {errors.allowedWallets && (
            <span className="field-error">{errors.allowedWallets.message}</span>
          )}
        </fieldset>

        <div className="category-style-fields">
          <label className="form-field">
            <span>Ícone</span>
            <select className="text-input" {...register('icon')}>
              {categoryIcons.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            <span>Cor</span>
            <input
              className="color-input"
              type="color"
              aria-label="Cor da categoria"
              {...register('color')}
            />
            {errors.color && <span className="field-error">{errors.color.message}</span>}
          </label>
        </div>

        <div className="category-preview">
          <span style={{ color: previewColor }}>
            <PreviewIcon size={20} aria-hidden="true" />
          </span>
          <span>Prévia do ícone</span>
        </div>

        {formError && (
          <p className="form-notice error-notice" role="alert">
            {formError}
          </p>
        )}

        <div className="modal-actions">
          <button className="quiet-button" type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary-button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Salvando…' : category ? 'Salvar alterações' : 'Criar categoria'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
