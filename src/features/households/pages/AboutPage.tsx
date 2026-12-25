import { Info, ShieldCheck, Wallet } from 'lucide-react'

export function AboutPage() {
  return (
    <div className="page-stack about-page">
      <header className="page-heading"><p className="eyebrow">Controle Financeiro</p><h1>Sobre o App</h1><p>Finanças compartilhadas com clareza e autonomia.</p></header>
      <section className="content-card about-card">
        <div className="about-brand-icon"><Wallet size={28} aria-hidden="true" /></div>
        <h2>Controle Financeiro</h2>
        <p>Uma visão compartilhada para organizar o dinheiro da família, acompanhar objetivos e manter cada carteira no seu propósito.</p>
        <div className="about-version"><Info size={16} aria-hidden="true" /><span>Versão 0.1.0</span></div>
      </section>
      <section className="content-card about-privacy">
        <ShieldCheck size={22} aria-hidden="true" />
        <div><h2>Privacidade e segurança</h2><p>Seu espaço é isolado por household. Cada pessoa usa seu próprio acesso, e as permissões protegem as operações compartilhadas.</p></div>
      </section>
      <footer className="about-footer">Feito para cuidar juntos do que importa.</footer>
    </div>
  )
}
