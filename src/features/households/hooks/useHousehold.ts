import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/app/providers/AuthProvider'
import { supabase } from '@/lib/supabase'

export function useHousehold() {
  const { user } = useAuth()

  const query = useQuery({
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
        .select(
          'user_id, role, can_create_transactions, can_edit_transactions, can_manage_categories, can_manage_balance, profiles!inner(display_name)',
        )
        .eq('household_id', membership.household_id)
        .order('joined_at', { ascending: true })

      if (membersError) throw membersError

      const { data: primaryAccountId, error: setupError } = await supabase.rpc(
        'ensure_household_setup',
        { p_household_id: membership.household_id },
      )

      if (setupError) throw setupError

      return {
        household: membership.households,
        role: membership.role,
        members,
        primaryAccountId,
      }
    },
  })

  const isAdmin = query.data?.role === 'admin'
  const currentMember = query.data?.members.find((member) => member.user_id === user?.id)
  const permissions = {
    canCreateTransactions: isAdmin || Boolean(currentMember?.can_create_transactions),
    canEditTransactions: isAdmin || Boolean(currentMember?.can_edit_transactions),
    canManageCategories: isAdmin || Boolean(currentMember?.can_manage_categories),
    canManageBalance: isAdmin || Boolean(currentMember?.can_manage_balance),
  }

  return {
    ...query,
    isAdmin,
    permissions,
    primaryAccountId: query.data?.primaryAccountId ?? null,
  }
}
