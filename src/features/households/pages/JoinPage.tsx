import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/providers/AuthProvider'
import { AuthLayout } from '@/components/layout/AuthLayout'
import {
  acceptHouseholdInvite,
  extractInviteToken,
  pendingInviteStorageKey,
} from '@/features/households/invites'

export function JoinPage() {
  const { user, loading } = useAuth()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [token, setToken] = useState(
    () =>
      extractInviteToken(window.location.hash) ??
      sessionStorage.getItem(pendingInviteStorageKey) ??
      '',
  )
  const [isAccepting, setIsAccepting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const automaticAttempt = useRef(false)

  useEffect(() => {
    if (loading) return

    if (!user) {
      if (token) sessionStorage.setItem(pendingInviteStorageKey, token)
      navigate('/login', { replace: true, state: { returnTo: '/join' } })
      return
    }

    if (!token || automaticAttempt.current) return
    automaticAttempt.current = true
    void submitInvite(token)
  }, [loading, user, token, navigate])

  const submitInvite = async (inviteToken: string) => {
    setIsAccepting(true)
    setErrorMessage('')

    try {
      await acceptHouseholdInvite(inviteToken)
      sessionStorage.removeItem(pendingInviteStorageKey)
      await queryClient.invalidateQueries({ queryKey: ['household', user?.id] })
      toast.success('Convite aceito. Bem-vindo ao ambiente!')
      navigate('/dashboard', { replace: true })
    } catch {
      setErrorMessage(
        'Não foi possível aceitar este convite. Ele pode ter expirado ou pertencer a outro e-mail.',
      )
      automaticAttempt.current = false
    } finally {
      setIsAccepting(false)
    }
  }

  if (loading || !user) {
    return (
      <AuthLayout title="Abrindo convite" description="Vamos levar você para sua conta.">
        <p className="form-notice" role="status">
          {loading ? 'Verificando sua sessão…' : 'Redirecionando para o acesso…'}
        </p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title="Convite do casal" description="Conecte-se ao ambiente financeiro compartilhado.">
      {isAccepting ? (
        <p className="form-notice" role="status">
          Validando seu convite…
        </p>
      ) : (
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault()
            void submitInvite(extractInviteToken(token) ?? '')
          }}
        >
          <label className="form-field">
            <span>Token do convite</span>
            <input
              className="text-input"
              type="text"
              autoComplete="off"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Cole o token ou link do convite"
            />
          </label>
          {errorMessage && (
            <p className="form-notice error-notice" role="alert">
              {errorMessage}
            </p>
          )}
          <button className="primary-button" type="submit" disabled={!token.trim()}>
            Aceitar convite
          </button>
          <Link className="text-link centered-link" to="/setup">
            Voltar para configuração do ambiente
          </Link>
        </form>
      )}
    </AuthLayout>
  )
}
