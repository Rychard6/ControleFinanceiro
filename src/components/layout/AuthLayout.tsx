import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

type AuthLayoutProps = {
  title: string
  description: string
  children: ReactNode
}

export function AuthLayout({ title, description, children }: AuthLayoutProps) {
  return (
    <main className="auth-page">
      <Link className="brand-link" to="/" aria-label="Controle Financeiro do Casal">
        <span className="brand-mark" aria-hidden="true">
          $
        </span>
        <span>Finanças a dois</span>
      </Link>
      <section className="auth-card">
        <header className="auth-card-header">
          <h1>{title}</h1>
          <p>{description}</p>
        </header>
        {children}
      </section>
      <p className="auth-caption">Organização e tranquilidade para o casal.</p>
    </main>
  )
}
