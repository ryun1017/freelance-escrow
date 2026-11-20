
import type { Agreement } from '../data/mockAgreements'
import './BalanceBar.css'

interface BalanceBarProps {
  agreement: Agreement
}

function BalanceBar({ agreement }: BalanceBarProps) {
  const deposited = agreement.totalEth
  const released = agreement.releasedEth
  const refunded = agreement.refundedEth ?? 0

  const locked = Math.max(
    0,
    deposited - released - refunded
  )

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
        aria-label={`Locked ${locked.toFixed(2)} ETH, Released ${released.toFixed(2)} ETH, Refunded ${refunded.toFixed(2)} ETH`}
      >
        {balances.map((item) => (
          <div
            key={item.key}
            className={`escrow-balance-segment escrow-balance-${item.key}`}
            style={{
              width: `${
                deposited > 0
                  ? (item.amount / deposited) * 100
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
            />
            <span>{item.label}</span>
            <strong>{item.amount.toFixed(2)} ETH</strong>
          </div>
        ))}
      </div>
    </div>
  )
}

export default BalanceBar
