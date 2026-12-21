import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { useTheme } from '@/app/providers/ThemeProvider'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { acceptHouseholdInvite, extractInviteToken } from '@/features/households/invites'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { supabase } from '@/lib/supabase'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/app/providers/AuthProvider'

const householdSchema = z.object({
  name: z.string().trim().min(2, 'Informe um nome com pelo menos 2 caracteres.'),
})

type HouseholdValues = z.infer<typeof householdSchema>

export function SetupPage() {
  const { user, signOut } = useAuth()
  const { theme, setTheme } = useTheme()
  const household = useHousehold()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [inviteValue, setInviteValue] = useState('')
  const [isAcceptingInvite, setIsAcceptingInvite] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<HouseholdValues>({ resolver: zodResolver(householdSchema) })

  const createHousehold = async ({ name }: HouseholdValues) => {
    try {
      const { error } = await supabase.rpc('create_household', { p_name: name })
      if (error) {
        toast.error('Não foi possível criar o ambiente. Tente novamente.')
        return
      }

      await queryClient.invalidateQueries({ queryKey: ['household', user?.id] })
      toast.success('Ambiente criado com sucesso.')
      navigate('/dashboard', { replace: true })
    } catch {
      toast.error('Não foi possível criar o ambiente. Tente novamente.')
    }
  }

  const acceptInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const token = extractInviteToken(inviteValue)
    if (!token) {
      toast.error('Cole um link de convite válido ou o token recebido.')
      return
    }

    setIsAcceptingInvite(true)
    try {
      await acceptHouseholdInvite(token)
      await queryClient.invalidateQueries({ queryKey: ['household', user?.id] })
      toast.success('Convite aceito. Bem-vindo ao ambiente!')
      navigate('/dashboard', { replace: true })
    } catch {
      toast.error('Não foi possível aceitar o convite. Confira o link e o e-mail da sua conta.')
    } finally {
      setIsAcceptingInvite(false)
    }
  }

  const handleSignOut = async () => {
    setIsSigningOut(true)
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch {
      toast.error('Não foi possível sair agora. Tente novamente.')
    } finally {
      setIsSigningOut(false)
    }
  }

  return (
    <AuthLayout
      title="Prepare seu ambiente"
      description="Crie um ambiente financeiro ou aceite o convite do seu par."
    >
      <div className="setup-toolbar">
        <button
          className="quiet-button"
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? '☀ Tema claro' : '☾ Tema escuro'}
        </button>
        <button
          className="quiet-button"
          type="button"
          onClick={handleSignOut}
          disabled={isSigningOut}
        >
          {isSigningOut ? 'Saindo…' : 'Sair'}
        </button>
      </div>

      {household.error && (
        <p className="form-notice error-notice" role="alert">
          Não foi possível consultar seu ambiente. Atualize a página e tente novamente.
        </p>
      )}

      <form className="form-stack" onSubmit={handleSubmit(createHousehold)} noValidate>
        <h2>Criar novo ambiente</h2>
        <label className="form-field">
          <span>Nome do ambiente</span>
          <input
            className="text-input"
            type="text"
            placeholder="Ex.: Nossa casa"
            aria-invalid={Boolean(errors.name)}
            {...register('name')}
          />
          {errors.name && <span className="field-error">{errors.name.message}</span>}
        </label>
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Criando…' : 'Criar ambiente'}
        </button>
      </form>

      <div className="form-divider">
        <span>ou</span>
      </div>

      <form className="form-stack" onSubmit={acceptInvite}>
        <h2>Já recebeu um convite?</h2>
        <label className="form-field">
          <span>Link ou token do convite</span>
          <input
            className="text-input"
            type="text"
            autoComplete="off"
            placeholder="Cole aqui o link ou token"
            value={inviteValue}
            onChange={(event) => setInviteValue(event.target.value)}
          />
        </label>
        <button
          className="secondary-button"
          type="submit"
          disabled={isAcceptingInvite || !inviteValue.trim()}
        >
          {isAcceptingInvite ? 'Validando convite…' : 'Aceitar convite'}
        </button>
      </form>
    </AuthLayout>
  )
}
