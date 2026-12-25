import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Download, FileUp, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { supabase } from '@/lib/supabase'
import type { Json } from '@/types/database'

const backupTables = [
  'accounts',
  'categories',
  'transactions',
  'transaction_splits',
  'recurring_items',
  'spending_limits',
  'goals',
  'goal_contributions',
  'recurring_occurrences',
] as const

const maxBackupBytes = 20_000_000

async function fetchHouseholdRows(table: (typeof backupTables)[number], householdId: string) {
  const pageSize = 500
  const rows: unknown[] = []
  let page = 0

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('household_id', householdId)
      .order('id')
      .range(page * pageSize, (page + 1) * pageSize - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < pageSize) return rows
    page += 1
  }
}

function isBackupHeader(value: unknown): value is { household_id: string; version: number } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'household_id' in value &&
    typeof value.household_id === 'string' &&
    'version' in value &&
    value.version === 1
  )
}

export function BackupPage() {
  const household = useHousehold()
  const householdId = household.data?.household.id
  const queryClient = useQueryClient()
  const [exporting, setExporting] = useState(false)
  const [restoring, setRestoring] = useState(false)

  const exportBackup = async () => {
    if (!householdId || !household.data) return
    setExporting(true)
    try {
      const collections = await Promise.all(
        backupTables.map(async (table) => {
          return [table, await fetchHouseholdRows(table, householdId)] as const
        }),
      )
      const backup = {
        version: 1,
        household_id: householdId,
        exported_at: new Date().toISOString(),
        household: household.data.household,
        members: household.data.members,
        ...Object.fromEntries(collections),
      }
      const file = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
      if (file.size > maxBackupBytes) {
        throw new Error('O backup ultrapassa o limite de 20 MB e não pode ser restaurado por este app.')
      }
      const url = URL.createObjectURL(file)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `controle-financeiro-${householdId}-${new Date().toISOString().slice(0, 10)}.json`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('Backup JSON exportado.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível exportar todos os dados do ambiente.')
    } finally {
      setExporting(false)
    }
  }

  const restoreBackup = async (file?: File) => {
    if (!file || !householdId || !household.isAdmin) return
    setRestoring(true)
    try {
      if (file.size > maxBackupBytes) throw new Error('O arquivo ultrapassa o limite de 20 MB.')
      const parsed: unknown = JSON.parse(await file.text())
      if (!isBackupHeader(parsed) || parsed.household_id !== householdId) {
        throw new Error('O backup precisa pertencer a este ambiente e usar a versão 1.')
      }
      const { data, error } = await supabase.rpc('restore_household_backup', {
        p_household_id: householdId,
        p_payload: parsed as Json,
      })
      if (error) throw error
      await Promise.all([
        ...backupTables.map((table) => queryClient.invalidateQueries({ queryKey: [table.replaceAll('_', '-'), householdId] })),
        queryClient.invalidateQueries({ queryKey: ['transactions', householdId] }),
        queryClient.invalidateQueries({ queryKey: ['account-balances', householdId] }),
      ])
      toast.success(`${data} registros importados. Registros existentes foram mantidos.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível validar ou restaurar o backup.')
    } finally {
      setRestoring(false)
    }
  }

  if (household.isPending) return <p className="page-status">Carregando backup…</p>
  if (household.error || !household.data || !householdId) {
    return <p className="page-status error-notice" role="alert">Não foi possível carregar o ambiente.</p>
  }

  return (
    <div className="page-stack backup-page">
      <header className="page-heading"><p className="eyebrow">Seus dados, sob seu controle</p><h1>Backup de Dados</h1><p>Exporte as informações compartilhadas ou importe um arquivo deste mesmo ambiente.</p></header>
      <section className="content-card backup-hero">
        <span className="backup-cloud-icon"><ShieldCheck size={42} aria-hidden="true" /></span>
        <h2>Dados protegidos por household</h2>
        <p>O arquivo inclui carteiras, categorias, lançamentos, recorrências, metas, aportes e limites. Nunca inclui senhas ou chaves de acesso.</p>
        <button className="primary-button backup-action" type="button" onClick={() => void exportBackup()} disabled={exporting}>
          <Download size={18} aria-hidden="true" /> {exporting ? 'Preparando…' : 'Exportar backup JSON'}
        </button>
      </section>
      <section className="content-card backup-import-card">
        <div className="section-heading"><div><p className="eyebrow">Importação segura</p><h2>Restaurar backup</h2></div><FileUp size={23} aria-hidden="true" /></div>
        {household.isAdmin ? (
          <>
            <p>A importação é limitada ao mesmo household e adiciona registros ausentes sem apagar nem sobrescrever dados existentes.</p>
            <label className="secondary-button backup-file-button">
              <FileUp size={17} aria-hidden="true" /> {restoring ? 'Validando…' : 'Selecionar arquivo JSON'}
              <input type="file" accept="application/json,.json" disabled={restoring} onChange={(event) => {
                const file = event.currentTarget.files?.[0]
                event.currentTarget.value = ''
                void restoreBackup(file)
              }} />
            </label>
          </>
        ) : <p>A restauração está disponível somente para o administrador do ambiente.</p>}
      </section>
    </div>
  )
}
