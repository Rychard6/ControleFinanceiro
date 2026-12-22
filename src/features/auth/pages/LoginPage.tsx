import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { supabase } from '@/lib/supabase'

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.'),
  password: z.string().min(1, 'Informe sua senha.'),
})

type LoginValues = z.infer<typeof loginSchema>

export function LoginPage() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })

  const onSubmit = async ({ email, password }: LoginValues) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        toast.error('E-mail ou senha inválidos. Confira seus dados e tente novamente.')
        return
      }
      toast.success('Login realizado com sucesso.')
    } catch {
      toast.error('Não foi possível entrar. Verifique sua conexão e tente novamente.')
    }
  }

  return (
    <AuthLayout title="Boas-vindas" description="Entre para continuar organizando suas finanças.">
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
        <label className="form-field">
          <span>Senha</span>
          <input
            className="text-input"
            type="password"
            autoComplete="current-password"
            placeholder="Sua senha"
            aria-invalid={Boolean(errors.password)}
            {...register('password')}
          />
          {errors.password && <span className="field-error">{errors.password.message}</span>}
        </label>
        <div className="form-align-right">
          <Link className="text-link" to="/forgot-password">
            Esqueci minha senha
          </Link>
        </div>
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
      <p className="auth-switch">
        Ainda não tem conta? <Link to="/register">Criar conta</Link>
      </p>
    </AuthLayout>
  )
}
