import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Link } from 'react-router-dom'
import { useAuth } from '@/app/providers/AuthProvider'
import { useTheme } from '@/app/providers/ThemeProvider'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { supabase } from '@/lib/supabase'
import type { Tables } from '@/types/database'

const profileSchema = z.object({
  displayName: z.string().trim().min(2, 'O nome precisa ter pelo menos 2 caracteres.'),
})

const householdSchema = z.object({
  name: z.string().trim().min(2, 'O nome precisa ter pelo menos 2 caracteres.'),
})

const inviteSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
})

type ProfileValues = z.infer<typeof profileSchema>
type HouseholdValues = z.infer<typeof householdSchema>
type InviteValues = z.infer<typeof inviteSchema>
type HouseholdMember = Pick<
  Tables<'household_members'>,
  | 'user_id'
  | 'can_create_transactions'
  | 'can_edit_transactions'
  | 'can_manage_categories'
  | 'can_manage_balance'
>
type PermissionColumn =
  | 'can_create_transactions'
  | 'can_edit_transactions'
  | 'can_manage_categories'
  | 'can_manage_balance'

const permissionOptions: Array<{ key: PermissionColumn; label: string }> = [
  { key: 'can_create_transactions', label: 'Registrar lançamentos' },
  { key: 'can_edit_transactions', label: 'Editar e excluir lançamentos' },
  { key: 'can_manage_categories', label: 'Gerenciar categorias' },
  { key: 'can_manage_balance', label: 'Ajustar saldo inicial' },
]

function inviteStatus(
  invite: Pick<Tables<'household_invites'>, 'accepted_at' | 'expires_at' | 'revoked_at'>,
) {
  if (invite.accepted_at) return 'Aceito'
  if (invite.revoked_at) return 'Cancelado'
  if (new Date(invite.expires_at).getTime() <= Date.now()) return 'Expirado'
  return 'Pendente'
}

export function SettingsPage() {
  const { user } = useAuth()
  const { theme, setTheme } = useTheme()
  const householdQuery = useHousehold()
  const queryClient = useQueryClient()
  const [createdInviteLink, setCreatedInviteLink] = useState('')
  const householdData = householdQuery.data
  const household = householdData?.household
  const currentMember = householdData?.members.find((member) => member.user_id === user?.id)
  const isAdmin = householdQuery.isAdmin
  const invitedMember = householdData?.members.find((member) => member.role === 'member')
  const hasRoomForPartner = (householdData?.members.length ?? 0) < 2

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { displayName: '' },
  })
  const householdForm = useForm<HouseholdValues>({
    resolver: zodResolver(householdSchema),
    defaultValues: { name: '' },
  })
  const resetProfileForm = profileForm.reset
  const resetHouseholdForm = householdForm.reset
  const inviteForm = useForm<InviteValues>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { email: '' },
  })

  useEffect(() => {
    if (!householdData || !user) return
    resetProfileForm({
      displayName: currentMember?.profiles.display_name ?? '',
    })
    resetHouseholdForm({ name: householdData.household.name })
  }, [
    householdData?.household.id,
    householdData?.household.name,
    currentMember?.profiles.display_name,
    resetHouseholdForm,
    resetProfileForm,
    user?.id,
  ])

  const invitesQuery = useQuery({
    queryKey: ['household-invites', household?.id],
    enabled: Boolean(household && isAdmin),
    queryFn: async () => {
      if (!household || !isAdmin) {
        throw new Error('Apenas administradores podem consultar convites.')
      }

      const { data, error } = await supabase
        .from('household_invites')
        .select('id, invited_email, created_at, expires_at, accepted_at, revoked_at')
        .eq('household_id', household.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      return data
    },
  })

  const saveProfile = profileForm.handleSubmit(async ({ displayName }) => {
    if (!user) return
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ display_name: displayName })
        .eq('id', user.id)

      if (error) {
        toast.error('Não foi possível atualizar seu perfil.')
        return
      }

      await queryClient.invalidateQueries({ queryKey: ['household', user.id] })
      toast.success('Perfil atualizado.')
    } catch {
      toast.error('Não foi possível atualizar seu perfil.')
    }
  })

  const saveHousehold = householdForm.handleSubmit(async ({ name }) => {
    if (!household || !user || !isAdmin) return
    try {
      const { error } = await supabase
        .from('households')
        .update({ name })
        .eq('id', household.id)

      if (error) {
        toast.error('Não foi possível atualizar o nome do ambiente.')
        return
      }

      await queryClient.invalidateQueries({ queryKey: ['household', user.id] })
      toast.success('Nome do ambiente atualizado.')
    } catch {
      toast.error('Não foi possível atualizar o nome do ambiente.')
    }
  })

  const createInvite = useMutation({
    mutationFn: async ({ email }: InviteValues) => {
      if (!household) throw new Error('Ambiente não encontrado.')
      const { data, error } = await supabase.rpc('create_household_invite', {
        p_email: email,
        p_household_id: household.id,
      })
      if (error) throw error
      return data
    },
    onSuccess: async (token) => {
      const link = `${window.location.origin}/join#token=${encodeURIComponent(token)}`
      setCreatedInviteLink(link)
      inviteForm.reset()
      toast.success('Convite criado. Copie e envie o link para seu par.')
      await queryClient.invalidateQueries({
        queryKey: ['household-invites', household?.id],
      })
    },
    onError: () => {
      toast.error('Não foi possível criar o convite. Confira o e-mail e tente novamente.')
    },
  })

  const revokeInvite = useMutation({
    mutationFn: async (inviteId: string) => {
      const { error } = await supabase.rpc('revoke_household_invite', {
        p_invite_id: inviteId,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      toast.success('Convite cancelado.')
      await queryClient.invalidateQueries({
        queryKey: ['household-invites', household?.id],
      })
    },
    onError: () => {
      toast.error('Não foi possível cancelar o convite.')
    },
  })

  const updateMemberPermissions = useMutation({
    mutationFn: async ({
      member,
      field,
      enabled,
    }: {
      member: HouseholdMember
      field: PermissionColumn
      enabled: boolean
    }) => {
      if (!household) throw new Error('Ambiente não encontrado.')
      const permissions = {
        can_create_transactions: member.can_create_transactions,
        can_edit_transactions: member.can_edit_transactions,
        can_manage_categories: member.can_manage_categories,
        can_manage_balance: member.can_manage_balance,
        [field]: enabled,
      }

      const { error } = await supabase.rpc('update_member_permissions', {
        p_household_id: household.id,
        p_target_user_id: member.user_id,
        p_can_create_transactions: permissions.can_create_transactions,
        p_can_edit_transactions: permissions.can_edit_transactions,
        p_can_manage_categories: permissions.can_manage_categories,
        p_can_manage_balance: permissions.can_manage_balance,
      })
      if (error) throw error
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['household', user?.id] })
      toast.success('Permissão atualizada.')
    },
    onError: () => toast.error('Não foi possível atualizar a permissão.'),
  })

  const copyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(createdInviteLink)
      toast.success('Link copiado.')
    } catch {
      toast.error('Não foi possível copiar. Selecione e copie o link manualmente.')
    }
  }

  if (householdQuery.isPending) {
    return <p className="page-status">Carregando configurações…</p>
  }

  if (householdQuery.error || !householdData || !user) {
    return (
      <p className="page-status error-notice" role="alert">
        Não foi possível carregar as configurações do ambiente.
      </p>
    )
  }

  return (
    <div className="page-stack">
      <header className="page-heading">
        <p className="eyebrow">{householdData.household.name}</p>
        <h1>Perfil</h1>
        <p>Gerencie suas preferências pessoais e o espaço financeiro compartilhado.</p>
      </header>

      <section className="content-card settings-card">
        <div className="section-heading">
          <div><h2>Aparência</h2><p>A preferência acompanha sua conta e fica disponível neste navegador.</p></div>
        </div>
        <div className="theme-preference-options" role="group" aria-label="Tema do aplicativo">
          <button type="button" className={theme === 'dark' ? 'active' : ''} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}>Tema Escuro</button>
          <button type="button" className={theme === 'light' ? 'active' : ''} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}>Tema Claro</button>
        </div>
      </section>

      <section className="profile-shortcuts" aria-label="Configurações do ambiente">
        <Link className="content-card profile-shortcut" to="/perfil/limites"><strong>Limites de Gastos</strong><span>Defina limites mensais por carteira ou categoria</span></Link>
        <Link className="content-card profile-shortcut" to="/perfil/backup"><strong>Backup de Dados</strong><span>Exporte ou restaure os dados do casal</span></Link>
        <Link className="content-card profile-shortcut" to="/perfil/sobre"><strong>Sobre o App</strong><span>Informações da versão e suporte</span></Link>
      </section>

      <section className="content-card settings-card">
        <div className="section-heading">
          <div>
            <h2>Seu perfil</h2>
            <p>Este nome será mostrado aos participantes do ambiente.</p>
          </div>
        </div>
        <form className="settings-form" onSubmit={saveProfile} noValidate>
          <label className="form-field">
            <span>Nome de exibição</span>
            <input
              className="text-input"
              type="text"
              autoComplete="name"
              aria-invalid={Boolean(profileForm.formState.errors.displayName)}
              {...profileForm.register('displayName')}
            />
            {profileForm.formState.errors.displayName && (
              <span className="field-error">
                {profileForm.formState.errors.displayName.message}
              </span>
            )}
          </label>
          <button className="primary-button" type="submit" disabled={profileForm.formState.isSubmitting}>
            {profileForm.formState.isSubmitting ? 'Salvando…' : 'Salvar perfil'}
          </button>
        </form>
      </section>

      <section className="content-card settings-card">
        <div className="section-heading">
          <div>
            <h2>Ambiente financeiro</h2>
            <p>Nome compartilhado pelos participantes.</p>
          </div>
        </div>
        {isAdmin ? (
          <form className="settings-form" onSubmit={saveHousehold} noValidate>
            <label className="form-field">
              <span>Nome do ambiente</span>
              <input
                className="text-input"
                type="text"
                aria-invalid={Boolean(householdForm.formState.errors.name)}
                {...householdForm.register('name')}
              />
              {householdForm.formState.errors.name && (
                <span className="field-error">
                  {householdForm.formState.errors.name.message}
                </span>
              )}
            </label>
            <button
              className="primary-button"
              type="submit"
              disabled={householdForm.formState.isSubmitting}
            >
              {householdForm.formState.isSubmitting ? 'Salvando…' : 'Salvar ambiente'}
            </button>
          </form>
        ) : (
          <p className="form-notice">Somente um administrador pode alterar o nome do ambiente.</p>
        )}
      </section>

      {isAdmin && (
      <section className="content-card settings-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Convite do casal</p>
            <h2>Compartilhe o ambiente</h2>
            <p>
              {householdData.members.length} de 2 participantes no ambiente.
            </p>
            <p>A pessoa convidada entra como participante; você poderá gerenciar as permissões dela aqui.</p>
          </div>
        </div>

        {hasRoomForPartner && (
          <form
            className="settings-form invite-form"
            onSubmit={inviteForm.handleSubmit((values) => createInvite.mutate(values))}
            noValidate
          >
            <label className="form-field">
              <span>E-mail do seu par</span>
              <input
                className="text-input"
                type="email"
                autoComplete="email"
                placeholder="par@email.com"
                aria-invalid={Boolean(inviteForm.formState.errors.email)}
                {...inviteForm.register('email')}
              />
              {inviteForm.formState.errors.email && (
                <span className="field-error">{inviteForm.formState.errors.email.message}</span>
              )}
            </label>
            <button
              className="primary-button"
              type="submit"
              disabled={createInvite.isPending}
            >
              {createInvite.isPending ? 'Criando convite…' : 'Gerar convite'}
            </button>
          </form>
        )}

        {!hasRoomForPartner && (
          <p className="form-notice">
            O ambiente já possui dois participantes. Não é possível criar outro convite.
          </p>
        )}

        {createdInviteLink && (
          <div className="generated-invite">
            <label className="form-field">
              <span>Link do convite</span>
              <input
                className="text-input"
                type="text"
                readOnly
                value={createdInviteLink}
                onFocus={(event) => event.currentTarget.select()}
              />
            </label>
            <button className="secondary-button" type="button" onClick={copyInviteLink}>
              Copiar link
            </button>
          </div>
        )}

        <div className="invite-list-section">
            <h3>Convites existentes</h3>
            {invitesQuery.isPending ? (
              <p className="muted-text">Carregando convites…</p>
            ) : invitesQuery.error ? (
              <p className="field-error" role="alert">
                Não foi possível carregar os convites.
              </p>
            ) : invitesQuery.data?.length ? (
              <ul className="invite-list">
                {invitesQuery.data.map((invite) => {
                  const status = inviteStatus(invite)
                  const isActive = status === 'Pendente'

                  return (
                    <li className="invite-row" key={invite.id}>
                      <div className="invite-recipient">
                        <strong>{invite.invited_email}</strong>
                        <span>
                          Criado em{' '}
                          {new Intl.DateTimeFormat('pt-BR').format(
                            new Date(invite.created_at),
                          )}
                        </span>
                      </div>
                      <div className="invite-actions">
                        <span className={`invite-status status-${status.toLowerCase()}`}>
                          {status}
                        </span>
                        {isActive && (
                          <button
                            className="text-button danger-text"
                            type="button"
                            onClick={() => revokeInvite.mutate(invite.id)}
                            disabled={revokeInvite.isPending}
                          >
                            Cancelar
                          </button>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="muted-text">Ainda não há convites para este ambiente.</p>
            )}
        </div>
      </section>
      )}

      {isAdmin && invitedMember && (
        <section className="content-card settings-card permissions-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Acesso do participante</p>
              <h2>Permissões de {invitedMember.profiles.display_name ?? 'participante'}</h2>
              <p>Escolha quais ações essa pessoa pode realizar no ambiente.</p>
            </div>
          </div>
          <div className="permission-list">
            {permissionOptions.map(({ key, label }) => (
              <label className="permission-row" key={key}>
                <span>{label}</span>
                <input
                  type="checkbox"
                  role="switch"
                  checked={invitedMember[key]}
                  disabled={updateMemberPermissions.isPending}
                  onChange={(event) =>
                    updateMemberPermissions.mutate({
                      member: invitedMember,
                      field: key,
                      enabled: event.currentTarget.checked,
                    })
                  }
                />
              </label>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
