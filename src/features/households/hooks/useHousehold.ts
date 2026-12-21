import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/app/providers/AuthProvider'
import { supabase } from '@/lib/supabase'

export function useHousehold() {
  const { user } = useAuth()

  return useQuery({
    queryKey: ['household', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      if (!user) {
        throw new Error('É necessário estar autenticado para buscar o ambiente.')
      }

      const { data: membership, error: membershipError } = await supabase
        .from('household_members')
        .select('household_id, role, households!inner(id, name)')
        .eq('user_id', user.id)
        .maybeSingle()

      if (membershipError) throw membershipError
      if (!membership) return null

      const { data: members, error: membersError } = await supabase
        .from('household_members')
        .select('user_id, role, profiles!inner(display_name)')
        .eq('household_id', membership.household_id)
        .order('joined_at', { ascending: true })

      if (membersError) throw membersError

      return {
        household: membership.households,
        role: membership.role,
        members,
      }
    },
  })
}
