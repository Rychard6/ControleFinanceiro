import { useQuery } from '@tanstack/react-query'
import { useHousehold } from '@/features/households/hooks/useHousehold'
import { supabase } from '@/lib/supabase'

export function useCategories() {
  const householdQuery = useHousehold()
  const householdId = householdQuery.data?.household.id

  return useQuery({
    queryKey: ['categories', householdId],
    enabled: Boolean(householdId),
    queryFn: async () => {
      if (!householdId) throw new Error('Ambiente não encontrado.')

      const { data, error } = await supabase
        .from('categories')
        .select('*')
        .eq('household_id', householdId)
        .order('name')

      if (error) throw error
      return data
    },
  })
}
