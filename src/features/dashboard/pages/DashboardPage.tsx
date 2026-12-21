import { Link } from 'react-router-dom'
import { useAuth } from '@/app/providers/AuthProvider'
import { useHousehold } from '@/features/households/hooks/useHousehold'

export function DashboardPage() {
  const { user } = useAuth()
  const householdQuery = useHousehold()
  const household = householdQuery.data

  if (householdQuery.isPending) {
    return <p className="page-status">Carregando seu ambiente…</p>
  }

  if (householdQuery.error || !household) {
    return (
      <p className="page-status error-notice" role="alert">
        Não foi possível carregar os dados do ambiente.
      </p>
    )
  }

  const onlyOneMember = household.members.length === 1

  return (
    <div className="page-stack">
      <header className="page-heading">
        <p className="eyebrow">Seu espaço compartilhado</p>
        <h1>{household.household.name}</h1>
        <p>Acompanhe quem faz parte deste ambiente financeiro.</p>
      </header>

      {onlyOneMember && (
        <section className="notice-card">
          <div>
            <h2>Convide seu par</h2>
            <p>
              Seu ambiente ainda tem apenas um participante. Envie um convite para
              começar a organizar as finanças juntos.
            </p>
          </div>
          <Link className="secondary-button button-link" to="/settings">
            Configurar convite
          </Link>
        </section>
      )}

      <section className="content-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Ambiente financeiro</p>
            <h2>Participantes</h2>
          </div>
          <span className="count-badge">
            {household.members.length} {household.members.length === 1 ? 'pessoa' : 'pessoas'}
          </span>
        </div>

        <ul className="member-list">
          {household.members.map((member) => (
            <li className="member-row" key={member.user_id}>
              <span className="member-avatar" aria-hidden="true">
                {(member.profiles.display_name?.[0] ?? '?').toLocaleUpperCase('pt-BR')}
              </span>
              <div className="member-info">
                <strong>{member.profiles.display_name ?? 'Nome não informado'}</strong>
                <span>{member.role === 'admin' ? 'Administrador' : 'Membro'}</span>
              </div>
              {member.user_id === user?.id && (
                <span className="member-status">Você</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="content-card dashboard-tip">
        <span className="tip-icon" aria-hidden="true">
          ✦
        </span>
        <div>
          <h2>Um bom começo</h2>
          <p>
            Mantenha os dados do perfil e do ambiente atualizados em{' '}
            <Link className="text-link" to="/settings">
              Configurações
            </Link>
            .
          </p>
        </div>
      </section>
    </div>
  )
}
