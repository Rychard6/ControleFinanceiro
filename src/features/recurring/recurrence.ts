import type { Tables } from '@/types/database'
import { shiftMonth } from '@/utils/date'
import type { WalletType } from '@/features/wallets/wallet'

export type RecurringKind = 'income' | 'expense' | 'emergency_fund'
export type RecurringItem = Omit<Tables<'recurring_items'>, 'kind' | 'wallet_type'> & {
  kind: RecurringKind
  wallet_type: WalletType
}

export type RecurringOccurrence = RecurringItem & {
  due_on: string
}

export function parseRecurringKind(kind: string): RecurringKind {
  if (kind === 'income' || kind === 'expense' || kind === 'emergency_fund') return kind
  throw new TypeError('O banco retornou um tipo de recorrência inválido.')
}

export function parseRecurringWalletType(walletType: string): WalletType {
  if (walletType === 'main' || walletType === 'benefit') return walletType
  throw new TypeError('O banco retornou uma carteira recorrente inválida.')
}

export function getRecurringItemEndMonth(item: RecurringItem) {
  const durationEnd =
    item.duration_months === null
      ? null
      : shiftMonth(item.starts_on.slice(0, 7), item.duration_months - 1)
  const explicitEnd = item.ends_on?.slice(0, 7) ?? null
  if (!durationEnd) return explicitEnd
  if (!explicitEnd) return durationEnd
  return durationEnd < explicitEnd ? durationEnd : explicitEnd
}

export function getRecurringOccurrences(
  items: RecurringItem[],
  monthKey: string,
): RecurringOccurrence[] {
  return items.flatMap((item) => {
    const startsMonth = item.starts_on.slice(0, 7)
    const lastMonth = getRecurringItemEndMonth(item)
    if (monthKey < startsMonth) return []
    if (lastMonth && monthKey > lastMonth) return []

    const [year, month] = monthKey.split('-').map(Number)
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const day = String(Math.min(item.due_day, lastDay)).padStart(2, '0')

    return [{ ...item, due_on: `${monthKey}-${day}` }]
  })
}

export function getMonthDistance(fromMonth: string, toMonth: string) {
  const [fromYear, fromNumber] = fromMonth.split('-').map(Number)
  const [toYear, toNumber] = toMonth.split('-').map(Number)
  return (toYear - fromYear) * 12 + toNumber - fromNumber
}

export function getRecurringTotalThroughMonth(
  items: RecurringItem[],
  kind: RecurringKind,
  throughMonth: string,
) {
  return items.reduce((total, item) => {
    if (item.kind !== kind) return total
    const startsMonth = item.starts_on.slice(0, 7)
    const endsMonth = getRecurringItemEndMonth(item)
    const lastMonth = endsMonth && endsMonth < throughMonth ? endsMonth : throughMonth
    if (lastMonth < startsMonth) return total

    const count = getMonthDistance(startsMonth, lastMonth) + 1
    return total + item.amount_cents * count
  }, 0)
}
