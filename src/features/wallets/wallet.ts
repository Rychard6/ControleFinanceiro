export type WalletType = 'main' | 'benefit'
export type WalletFilter = WalletType | 'all'

export const walletOptions: Array<{ value: WalletFilter; label: string }> = [
  { value: 'main', label: 'Conta / Salário' },
  { value: 'benefit', label: 'Ticket (VA / VR)' },
  { value: 'all', label: 'Geral (Tudo)' },
]

export function getWalletLabel(walletType: WalletType) {
  return walletType === 'benefit' ? 'VA/VR' : 'Conta'
}

export function matchesWallet(walletType: string, filter: WalletFilter) {
  return filter === 'all' || walletType === filter
}
