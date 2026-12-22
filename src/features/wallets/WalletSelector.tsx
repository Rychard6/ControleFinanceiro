import { walletOptions } from '@/features/wallets/wallet'
import type { WalletFilter } from '@/features/wallets/wallet'

export function WalletSelector({
  value,
  onChange,
  label = 'Filtrar por carteira',
}: {
  value: WalletFilter
  onChange: (wallet: WalletFilter) => void
  label?: string
}) {
  return (
    <div className="wallet-filter" role="group" aria-label={label}>
      {walletOptions.map((option) => (
        <button
          className={`wallet-filter-option${value === option.value ? ' active' : ''}`}
          type="button"
          key={option.value}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
