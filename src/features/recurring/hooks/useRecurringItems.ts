import { useQuery } from '@tanstack/react-query'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { parseRecurringKind, parseRecurringWalletType } from '@/features/recurring/recurrence'
import { supabase } from '@/lib/supabase'
import { getCurrentMonthKey } from '@/utils/date'

export function useRecurringItems() {
  const household = useHousehold()
  const householdId = household.data?.household.id

  return useQuery({
    queryKey: ['recurring-items', householdId],
    enabled: Boolean(householdId),
    queryFn: async () => {
      if (!householdId) throw new Error('Ambiente não encontrado.')

      const { error: materializeError } = await supabase.rpc('materialize_recurring_occurrences', {
        p_household_id: householdId,
        p_competence_month: `${getCurrentMonthKey()}-01`,
      })
      if (materializeError) throw materializeError

      const { data, error } = await supabase
        .from('recurring_items')
        .select('*')
        .eq('household_id', householdId)
        .order('starts_on')

      if (error) throw error
      return data.map((item) => ({
        ...item,
        kind: parseRecurringKind(item.kind),
        wallet_type: parseRecurringWalletType(item.wallet_type),
      }))
    },
  })
}
