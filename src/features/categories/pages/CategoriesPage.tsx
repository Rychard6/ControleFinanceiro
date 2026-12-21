import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Archive,
  CirclePlus,
  Pencil,
  Plus,
  RotateCcw,
  Tag,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { getCategoryIcon } from '@/features/categories/categoryIcons'
import { CategoryFormModal } from '@/features/categories/components/CategoryFormModal'
import { useCategories } from '@/features/categories/hooks/useCategories'
import { supabase } from '@/lib/supabase'
import type { Tables } from '@/types/database'

type Category = Tables<'categories'>
type CategoryTab = 'expense' | 'income'

export function CategoriesPage() {
  const householdQuery = useHousehold()
  const householdId = householdQuery.data?.household.id
  const categoriesQuery = useCategories()
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState<CategoryTab>('expense')
  const [formCategory, setFormCategory] = useState<Category | null | undefined>(undefined)
  const canManageCategories = householdQuery.permissions.canManageCategories

  const seedDefaults = useMutation({
    mutationFn: async () => {
      if (!householdId) throw new Error('Ambiente não encontrado.')
      const { error } = await supabase.rpc('seed_default_categories', {
        p_household_id: householdId,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['categories', householdId] })
      toast.success('Categorias padrão criadas.')
    },
    onError: () => toast.error('Não foi possível criar as categorias padrão.'),
  })

  const setArchived = useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      if (!householdId) throw new Error('Ambiente não encontrado.')
      const { error } = await supabase
        .from('categories')
        .update({ is_archived: archived })
        .eq('id', id)
        .eq('household_id', householdId)
      if (error) throw error
    },
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['categories', householdId] })
      toast.success(variables.archived ? 'Categoria arquivada.' : 'Categoria reativada.')
    },
    onError: () => toast.error('Não foi possível atualizar a categoria.'),
  })

  if (householdQuery.isPending) {
    return <p className="page-status">Carregando categorias…</p>
  }

  if (householdQuery.error || !householdQuery.data || !householdId) {
    return (
      <p className="page-status error-notice" role="alert">
        Não foi possível carregar as categorias deste ambiente.
      </p>
    )
  }
  if (categoriesQuery.isPending) {
    return <p className="page-status">Carregando categorias…</p>
  }
  if (categoriesQuery.error) {
    return (
      <p className="page-status error-notice" role="alert">
        Não foi possível carregar as categorias deste ambiente.
      </p>
    )
  }

  const categories = categoriesQuery.data ?? []
  const filteredCategories = categories.filter((category) => category.type === activeTab)
  const hasNoCategories = categories.length === 0

  return (
    <div className="page-stack">
      <header className="page-heading accounts-page-heading">
        <div>
          <p className="eyebrow">Organização dos lançamentos</p>
          <h1>Categorias</h1>
          <p>Personalize como as entradas e despesas são organizadas.</p>
        </div>
        {canManageCategories && (
          <button className="primary-button page-heading-action" type="button" onClick={() => setFormCategory(null)}>
            <Plus size={18} aria-hidden="true" />
            Nova categoria
          </button>
        )}
      </header>

      {hasNoCategories && canManageCategories && (
        <section className="notice-card category-seed-notice">
          <div className="tip-icon">
            <CirclePlus size={19} aria-hidden="true" />
          </div>
          <div>
            <h2>Comece com categorias padrão</h2>
            <p>
              Crie uma seleção inicial de categorias de despesas e entradas para este ambiente.
            </p>
          </div>
          <button
            className="secondary-button button-link"
            type="button"
            onClick={() => seedDefaults.mutate()}
            disabled={seedDefaults.isPending}
          >
            {seedDefaults.isPending ? 'Criando…' : 'Criar categorias padrão'}
          </button>
        </section>
      )}

      <section className="content-card category-list-card">
        <div className="category-tabs" role="tablist" aria-label="Tipo de categoria">
          <button
            className={`category-tab${activeTab === 'expense' ? ' active' : ''}`}
            type="button"
            role="tab"
            aria-selected={activeTab === 'expense'}
            onClick={() => setActiveTab('expense')}
          >
            Despesas
            <span>{categories.filter((category) => category.type === 'expense').length}</span>
          </button>
          <button
            className={`category-tab${activeTab === 'income' ? ' active' : ''}`}
            type="button"
            role="tab"
            aria-selected={activeTab === 'income'}
            onClick={() => setActiveTab('income')}
          >
            Entradas
            <span>{categories.filter((category) => category.type === 'income').length}</span>
          </button>
        </div>

        {filteredCategories.length ? (
          <ul className="category-list">
            {filteredCategories.map((category) => {
              const Icon = getCategoryIcon(category.icon)

              return (
                <li
                  className={`category-row${category.is_archived ? ' archived-category-row' : ''}`}
                  key={category.id}
                >
                  <span className="category-icon" style={{ color: category.color, backgroundColor: `${category.color}1A` }}>
                    <Icon size={19} aria-hidden="true" />
                  </span>
                  <div className="category-details">
                    <strong>{category.name}</strong>
                    <span>
                      {category.is_archived ? 'Arquivada' : activeTab === 'expense' ? 'Despesa' : 'Entrada'}
                    </span>
                  </div>
                  <span className="category-color" style={{ backgroundColor: category.color }} />
                  {canManageCategories && (
                    <div className="category-actions">
                      <button
                        className="icon-button"
                        type="button"
                        aria-label={`Editar ${category.name}`}
                        onClick={() => setFormCategory(category)}
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                      <button
                        className="icon-button"
                        type="button"
                        aria-label={`${category.is_archived ? 'Reativar' : 'Arquivar'} ${category.name}`}
                        onClick={() =>
                          setArchived.mutate({
                            id: category.id,
                            archived: !category.is_archived,
                          })
                        }
                        disabled={setArchived.isPending}
                      >
                        {category.is_archived ? (
                          <RotateCcw size={16} aria-hidden="true" />
                        ) : (
                          <Archive size={16} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="empty-state compact-empty-state">
            <span className="empty-state-icon">
              <Tag size={22} aria-hidden="true" />
            </span>
            <h3>Nenhuma categoria nesta aba</h3>
            <p>
              {canManageCategories
                ? 'Crie uma categoria personalizada para organizar seus lançamentos.'
                : 'Peça ao administrador para criar categorias neste ambiente.'}
            </p>
            {canManageCategories && (
              <button className="secondary-button" type="button" onClick={() => setFormCategory(null)}>
                <Plus size={16} aria-hidden="true" />
                Criar categoria
              </button>
            )}
          </div>
        )}
      </section>

      {formCategory !== undefined && (
        <CategoryFormModal
          category={formCategory ?? undefined}
          onClose={() => setFormCategory(undefined)}
        />
      )}
    </div>
  )
}
