import { supabase } from '@/lib/supabase'

export const pendingInviteStorageKey = 'pending-household-invite'

export function extractInviteToken(value: string): string | null {
  const input = value.trim()
  if (!input) return null

  const hashIndex = input.indexOf('#')
  const fragment = hashIndex >= 0 ? input.slice(hashIndex + 1) : input
  const params = new URLSearchParams(fragment)
  const token = params.get('token')

  if (token) return token.trim() || null
  return hashIndex < 0 && !input.includes('=') ? input : null
}

export async function acceptHouseholdInvite(token: string) {
  const { data, error } = await supabase.rpc('accept_household_invite', {
    p_token: token,
  })
  if (error) throw error
  return data
}
