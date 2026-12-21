const saoPauloTimeZone = 'America/Sao_Paulo'
const todayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: saoPauloTimeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
const localDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: saoPauloTimeZone,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const monthPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: saoPauloTimeZone,
  year: 'numeric',
  month: '2-digit',
})
const monthLabelFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: saoPauloTimeZone,
  month: 'long',
  year: 'numeric',
})

export function getTodayLocalDate(): string {
  const parts = todayFormatter.formatToParts(new Date())
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value

  if (!year || !month || !day) {
    throw new Error('Não foi possível determinar a data local.')
  }

  return `${year}-${month}-${day}`
}

export function formatLocalDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''

  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return ''
  }

  return localDateFormatter.format(date)
}

export function getCurrentMonthKey(date = new Date()): string {
  const parts = monthPartsFormatter.formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value

  if (!year || !month) {
    throw new Error('Não foi possível determinar o mês local.')
  }

  return `${year}-${month}`
}

export function shiftMonth(monthKey: string, offset: number): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/)
  if (!match || !Number.isInteger(offset)) {
    throw new TypeError('Informe um mês válido.')
  }

  const year = Number(match[1])
  const month = Number(match[2])
  if (month < 1 || month > 12) throw new TypeError('Informe um mês válido.')

  const shifted = new Date(Date.UTC(year, month - 1 + offset, 1))
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`
}

export function getMonthRange(monthKey: string): { start: string; end: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
    throw new TypeError('Informe um mês válido.')
  }

  const [year, month] = monthKey.split('-').map(Number)
  const nextMonth = shiftMonth(monthKey, 1)
  return {
    start: `${year}-${String(month).padStart(2, '0')}-01`,
    end: `${nextMonth}-01`,
  }
}

export function formatMonthLabel(monthKey: string): string {
  const range = getMonthRange(monthKey)
  return monthLabelFormatter.format(new Date(`${range.start}T12:00:00Z`))
}
