import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { useAuth } from '@/app/providers/AuthProvider'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { supabase } from '@/lib/supabase'

const resetPasswordSchema = z
  .object({
    password: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.'),
    confirmPassword: z.string().min(1, 'Confirme sua nova senha.'),
  })
  .refine(({ password, confirmPassword }) => password === confirmPassword, {
    message: 'As senhas não coincidem.',
    path: ['confirmPassword'],
  })

type ResetPasswordValues = z.infer<typeof resetPasswordSchema>

export function ResetPasswordPage() {
  const { session, loading, isPasswordRecovery, finishPasswordRecovery } = useAuth()
  const navigate = useNavigate()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({ resolver: zodResolver(resetPasswordSchema) })

  useEffect(() => {
    if (!loading && !session && isPasswordRecovery) finishPasswordRecovery()
  }, [loading, session, isPasswordRecovery, finishPasswordRecovery])

  const onSubmit = async ({ password }: ResetPasswordValues) => {
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) {
        toast.error('Não foi possível atualizar sua senha. Solicite um novo link e tente novamente.')
        return
      }

      finishPasswordRecovery()
      toast.success('Senha atualizada com sucesso.')
      navigate('/dashboard', { replace: true })
    } catch {
      toast.error('Não foi possível atualizar sua senha. Verifique sua conexão e tente novamente.')
    }
  }

  if (loading) {
    return (
      <main className="route-state" role="status">
        <span className="loading-indicator" aria-hidden="true" />
        <p>Validando link de recuperação…</p>
      </main>
    )
  }

  if (!session) {
    return (
      <AuthLayout
        title="Link inválido ou expirado"
        description="Solicite um novo link para redefinir sua senha."
      >
        <p className="auth-switch">
          <Link to="/forgot-password">Solicitar novo link de recuperação</Link>
        </p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Redefinir senha"
      description="Escolha uma nova senha para sua conta."
    >
      <form className="form-stack" onSubmit={handleSubmit(onSubmit)} noValidate>
        <label className="form-field">
          <span>Nova senha</span>
          <input
            className="text-input"
            type="password"
            autoComplete="new-password"
            placeholder="Pelo menos 8 caracteres"
            aria-invalid={Boolean(errors.password)}
            {...register('password')}
          />
          {errors.password && <span className="field-error">{errors.password.message}</span>}
        </label>
        <label className="form-field">
          <span>Confirmar nova senha</span>
          <input
            className="text-input"
            type="password"
            autoComplete="new-password"
            placeholder="Digite novamente a nova senha"
            aria-invalid={Boolean(errors.confirmPassword)}
            {...register('confirmPassword')}
          />
          {errors.confirmPassword && (
            <span className="field-error">{errors.confirmPassword.message}</span>
          )}
        </label>
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Atualizando…' : 'Salvar nova senha'}
        </button>
      </form>
    </AuthLayout>
  )
}
