import { formatEther } from 'viem'
import type { OnChainAgreementDetail } from '../contracts/escrowDetailAdapter'
import BalanceBar from './BalanceBar'
import DashboardIcon from './DashboardIcon'

export default function AgreementPaymentOverview({ agreement }: { agreement: OnChainAgreementDetail }) {
  const { depositedWei, releasedWei, refundedWei } = agreement
  const payments = [
    { icon: 'deposited', label: 'Total Deposited', amount: depositedWei },
    { icon: 'released', label: 'Total Released', amount: releasedWei },
    { icon: 'refunded', label: 'Total Refunded', amount: refundedWei },
    { icon: 'locked', label: 'Total Locked', amount: depositedWei - releasedWei - refundedWei },
  ] as const

  return (
    <section aria-labelledby="payment-overview-title">
      <h3 id="payment-overview-title">Payment Overview</h3>
      <dl className="detail-payment-grid">
        {payments.map(({ icon, label, amount }) => (
          <div key={icon} className={`card detail-payment detail-payment-${icon}`}>
            <dt><span className="detail-payment-icon"><DashboardIcon name={icon} /></span>{label}</dt>
            <dd>{formatEther(amount)} ETH</dd>
          </div>
        ))}
      </dl>
      <div className="panel detail-balance">
        <BalanceBar agreement={agreement} />
      </div>
    </section>
  )
}
