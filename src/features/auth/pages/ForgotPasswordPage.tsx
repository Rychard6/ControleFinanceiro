import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { supabase } from '@/lib/supabase'

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.'),
})

type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>

export function ForgotPasswordPage() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
  })

  const onSubmit = async ({ email }: ForgotPasswordValues) => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/redefinir-senha`,
      })

      if (error) {
        toast.error('Não foi possível enviar o e-mail. Tente novamente mais tarde.')
        return
      }

      toast.success('Se o e-mail estiver cadastrado, você receberá as instruções de recuperação.')
    } catch {
      toast.error('Não foi possível enviar o e-mail. Tente novamente mais tarde.')
    }
  }

  return (
    <AuthLayout
      title="Recuperar senha"
      description="Enviaremos um link para você criar uma nova senha."
    >
      <form className="form-stack" onSubmit={handleSubmit(onSubmit)} noValidate>
        <label className="form-field">
          <span>E-mail</span>
          <input
            className="text-input"
            type="email"
            autoComplete="email"
            placeholder="voce@email.com"
            aria-invalid={Boolean(errors.email)}
            {...register('email')}
          />
          {errors.email && <span className="field-error">{errors.email.message}</span>}
        </label>
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Enviando…' : 'Enviar link de recuperação'}
        </button>
      </form>
      <p className="auth-switch">
        Lembrou a senha? <Link to="/login">Voltar para o login</Link>
      </p>
    </AuthLayout>
  )
}
