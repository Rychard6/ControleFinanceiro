const wholeNumberFormatter = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
})
const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

export function formatCurrency(cents: number): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('O valor em centavos precisa ser um inteiro seguro.')
  }

  const amount = BigInt(cents)
  const isNegative = amount < 0n
  const absoluteAmount = isNegative ? -amount : amount
  const whole = wholeNumberFormatter.format(Number(absoluteAmount / 100n))
  const fraction = (absoluteAmount % 100n).toString().padStart(2, '0')
  const pattern = currencyFormatter.formatToParts(isNegative ? -1 : 1)

  return pattern
    .map((part) => {
      if (part.type === 'integer') return whole
      if (part.type === 'fraction') return fraction
      return part.value
    })
    .join('')
}

export function parseCurrencyToCents(input: string): number {
  const value = input.trim().replace(/^R\$\s*/i, '').replace(/\s/g, '')
  const match = value.match(/^([+-]?)(.+)$/)
  if (!match) throw new TypeError('Informe um valor monetário válido.')

  const [, sign, amount] = match
  if (!/^\d[\d.,]*$/.test(amount)) {
    throw new TypeError('Informe um valor monetário válido.')
  }

  let wholePart = amount
  let fractionPart = ''

  if (amount.includes(',')) {
    const commaIndex = amount.lastIndexOf(',')
    if (amount.indexOf(',') !== commaIndex) {
      throw new TypeError('Informe um valor monetário válido.')
    }

    wholePart = amount.slice(0, commaIndex)
    fractionPart = amount.slice(commaIndex + 1)
    if (fractionPart.length > 2 || (fractionPart.length === 0 && commaIndex < amount.length)) {
      throw new TypeError('Use no máximo duas casas decimais.')
    }

    if (wholePart.includes('.') && !/^\d{1,3}(?:\.\d{3})+$/.test(wholePart)) {
      throw new TypeError('Informe um valor monetário válido.')
    }
    wholePart = wholePart.replace(/\./g, '')
  } else if (amount.includes('.')) {
    const dotIndex = amount.lastIndexOf('.')
    const dotCount = (amount.match(/\./g) ?? []).length
    const groupedWhole = /^\d{1,3}(?:\.\d{3})+$/.test(amount)

    if (dotCount > 1 || (dotCount === 1 && amount.length - dotIndex - 1 === 3)) {
      if (!groupedWhole) throw new TypeError('Informe um valor monetário válido.')
      wholePart = amount.replace(/\./g, '')
    } else {
      wholePart = amount.slice(0, dotIndex)
      fractionPart = amount.slice(dotIndex + 1)
      if (fractionPart.length < 1 || fractionPart.length > 2) {
        throw new TypeError('Use no máximo duas casas decimais.')
      }
    }
  }

  if (!/^\d+$/.test(wholePart) || !/^\d{0,2}$/.test(fractionPart)) {
    throw new TypeError('Informe um valor monetário válido.')
  }

  const cents = BigInt(wholePart) * 100n + BigInt(fractionPart.padEnd(2, '0') || '0')
  const signedCents = sign === '-' ? -cents : cents
  const result = Number(signedCents)

  if (!Number.isSafeInteger(result)) {
    throw new RangeError('O valor informado é grande demais.')
  }

  return result
}
