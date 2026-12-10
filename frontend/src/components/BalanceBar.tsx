
import { formatEther } from 'viem'
import type { Agreement } from '../data/mockAgreements'
import './BalanceBar.css'

interface BalanceBarProps {
  agreement: Pick<Agreement, 'depositedWei' | 'releasedWei' | 'refundedWei'>
}

function BalanceBar({ agreement }: BalanceBarProps) {
  const deposited = agreement.depositedWei
  const released = agreement.releasedWei
  const refunded = agreement.refundedWei
  const locked = deposited - released - refunded

  const balances = [
    { key: 'locked', label: 'Locked', amount: locked },
    { key: 'released', label: 'Released', amount: released },
    { key: 'refunded', label: 'Refunded', amount: refunded },
  ]

  return (
    <div className="escrow-balance">
      <h4>Escrow Balance</h4>

      <div
        className="escrow-balance-track"
        role="img"
        aria-label={`Locked ${formatEther(locked)} ETH, Released ${formatEther(released)} ETH, Refunded ${formatEther(refunded)} ETH`}
      >
        {balances.map((item) => (
          <div
            key={item.key}
            className={`escrow-balance-segment escrow-balance-${item.key}`}
            style={{
              width: `${
                // Approximate only the visual width, to four decimal places
                // of a percent. Balances remain exact wei throughout.
                deposited > 0n
                  ? Number((item.amount * 1000000n) / deposited) / 10000
                  : 0
              }%`,
            }}
          />
        ))}
      </div>

      <div className="escrow-balance-legend">
        {balances.map((item) => (
          <div key={item.key} className="escrow-balance-item">
            <span
              className={`escrow-balance-dot escrow-balance-${item.key}`}
              aria-hidden="true"
            />
            <span>{item.label}</span>
            <strong>{formatEther(item.amount)} ETH</strong>
          </div>
        ))}
      </div>
    </div>
  )
}

export default BalanceBar
