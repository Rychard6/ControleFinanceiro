import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { supabase } from '@/lib/supabase'

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome (mínimo de 2 caracteres).'),
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.'),
})

type RegisterValues = z.infer<typeof registerSchema>

export function RegisterPage() {
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({ resolver: zodResolver(registerSchema) })

  const onSubmit = async ({ name, email, password }: RegisterValues) => {
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name } },
      })

      if (error) {
        toast.error('Não foi possível criar sua conta. Confira os dados e tente novamente.')
        return
      }

      if (!data.session) {
        toast.success('Conta criada. Confira seu e-mail para confirmar o cadastro.')
      } else {
        toast.success('Conta criada com sucesso.')
      }
    } catch {
      toast.error('Não foi possível criar sua conta. Confira os dados e tente novamente.')
    }
  }

  return (
    <AuthLayout title="Criar conta" description="Comece sua organização financeira a dois.">
      <form className="form-stack" onSubmit={handleSubmit(onSubmit)} noValidate>
        <label className="form-field">
          <span>Nome</span>
          <input
            className="text-input"
            type="text"
            autoComplete="name"
            placeholder="Seu nome"
            aria-invalid={Boolean(errors.name)}
            {...register('name')}
          />
          {errors.name && <span className="field-error">{errors.name.message}</span>}
        </label>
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
            autoComplete="new-password"
            placeholder="Pelo menos 8 caracteres"
            aria-invalid={Boolean(errors.password)}
            {...register('password')}
          />
          {errors.password && <span className="field-error">{errors.password.message}</span>}
        </label>
        <button className="primary-button" type="submit" disabled={isSubmitting}>
          {isSubmitting ? 'Criando conta…' : 'Criar conta'}
        </button>
      </form>
      <p className="auth-switch">
        Já tem uma conta? <Link to="/login">Entrar</Link>
      </p>
    </AuthLayout>
  )
}
