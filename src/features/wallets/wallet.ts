export type WalletType = 'main' | 'va' | 'vr'
export type WalletFilter = WalletType | 'all'

export const walletTypeOptions: Array<{ value: WalletType; label: string }> = [
  { value: 'main', label: 'Dinheiro em Conta' },
  { value: 'va', label: 'Vale-Alimentação' },
  { value: 'vr', label: 'Vale-Refeição' },
]

export const walletOptions: Array<{ value: WalletFilter; label: string }> = [
  { value: 'main', label: 'Dinheiro' },
  { value: 'va', label: 'VA' },
  { value: 'vr', label: 'VR' },
  { value: 'all', label: 'Todas' },
]

export function parseWalletType(walletType: string): WalletType {
  if (walletType === 'benefit') return 'va'
  if (walletType === 'main' || walletType === 'va' || walletType === 'vr') return walletType
  throw new TypeError('O banco retornou uma carteira inválida.')
}

export function getWalletLabel(walletType: WalletType | string) {
  if (walletType === 'benefit' || walletType === 'va') return 'Vale-Alimentação'
  if (walletType === 'vr') return 'Vale-Refeição'
  if (walletType === 'main') return 'Dinheiro em Conta'
  throw new TypeError('Carteira inválida.')
}

export function matchesWallet(walletType: string, filter: WalletFilter) {
  const normalizedWallet = walletType === 'benefit' ? 'va' : walletType
  return filter === 'all' || normalizedWallet === filter
}
