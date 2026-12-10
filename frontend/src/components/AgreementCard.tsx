import { formatEther } from 'viem'
import type { Agreement } from '../data/mockAgreements'
import BalanceBar from './BalanceBar'
import DashboardIcon from './DashboardIcon'

interface AgreementCardProps {
  agreement: Agreement
  onViewDetails: (agreementId: number) => void
}

export default function AgreementCard({ agreement, onViewDetails }: AgreementCardProps) {
  const { id, title, freelancer, status, depositedWei, completedMilestones, totalMilestones } = agreement
  const address = `${freelancer.slice(0, 6)}…${freelancer.slice(-4)}`
  const statusLabel = status[0] + status.slice(1).toLowerCase()

  return (
    <article className="card agreement-card" aria-labelledby={`agreement-title-${id}`}>
      <header className="agreement-card-header">
        <div className="agreement-card-meta">
          <p>Agreement #{id}</p>
          <span className={`status-badge status-${status.toLowerCase()}`}>{statusLabel}</span>
        </div>
        <h3 id={`agreement-title-${id}`}>{title}</h3>
        <p className="agreement-participant">
          <span>Freelancer</span>
          <code title={freelancer}>{address}</code>
        </p>
      </header>

      <div className="agreement-card-deposit">
        <span>Total Deposited</span>
        <strong>{formatEther(depositedWei)} ETH</strong>
      </div>

      <BalanceBar agreement={agreement} />

      <div className="agreement-card-settlement">
        {status === 'CANCELLED' ? (
          <div className="milestone-header">
            <span>Settlement Status</span>
            <strong>Cancelled</strong>
          </div>
        ) : (
          <>
            <div className="milestone-header">
              <span>Milestones Settled</span>
              <strong>{completedMilestones}/{totalMilestones}</strong>
            </div>
            <progress
              value={completedMilestones}
              max={totalMilestones}
              aria-label={`${title} milestones settled`}
            />
          </>
        )}
      </div>

      <button
        type="button"
        className="button button-secondary view-details-button"
        aria-label={`View details for agreement #${id}: ${title}`}
        onClick={() => onViewDetails(id)}
      >
        View Details<DashboardIcon name="arrow" />
      </button>
    </article>
  )
}
