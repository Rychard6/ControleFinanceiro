import { useQuery } from '@tanstack/react-query'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import type { WalletType } from '@/features/wallets/wallet'
import { supabase } from '@/lib/supabase'

export function useTransactions(options?: {
  start?: string
  end?: string
  limit?: number
  walletType?: WalletType
}) {
  const household = useHousehold()
  const householdId = household.data?.household.id
  const primaryAccountId = household.primaryAccountId

  return useQuery({
    queryKey: [
      'transactions',
      householdId,
      primaryAccountId,
      options?.start,
      options?.end,
      options?.limit,
      options?.walletType,
    ],
    enabled: Boolean(householdId && primaryAccountId),
    queryFn: async () => {
      if (!householdId || !primaryAccountId) throw new Error('Conta principal não encontrada.')

      let request = supabase
        .from('transactions')
        .select(
          'id, household_id, account_id, category_id, type, amount_cents, description, occurred_on, paid_by, status, ownership_type, wallet_type, categories!transactions_category_id_fkey(id, name, color, icon), profiles!transactions_paid_by_fkey(display_name)',
        )
        .eq('household_id', householdId)
        .eq('account_id', primaryAccountId)
        .in('type', ['expense', 'income'])
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })

      if (options?.walletType) request = request.eq('wallet_type', options.walletType)
      if (options?.start) request = request.gte('occurred_on', options.start)
      if (options?.end) request = request.lt('occurred_on', options.end)
      if (options?.limit) request = request.limit(options.limit)

      const { data, error } = await request
      if (error) throw error
      return data
    },
  })
}
