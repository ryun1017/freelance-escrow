import type { ReactNode } from 'react'
import type { OnChainMilestone } from '../contracts/escrowDetailAdapter'
import MilestoneEvidence from './MilestoneEvidence'

const milestoneStatus = {
  PENDING: { tone: 'cancelled', note: 'Payment is still held in escrow.' },
  SUBMITTED: { tone: 'completed', note: 'Payment is held while the submission is reviewed.' },
  PAID: { tone: 'active', note: 'Payment was released to the freelancer.' },
  DISPUTED: { tone: 'disputed', note: 'Payment is held pending dispute resolution.' },
  REFUNDED: { tone: 'completed', note: 'The milestone payment was refunded to the client.' },
} as const

export default function AgreementMilestoneCard({ milestone, isCancelled, actionsDisabled = false, children }: {
  milestone: OnChainMilestone
  isCancelled: boolean
  actionsDisabled?: boolean
  children: ReactNode
}) {
  const titleId = `milestone-${milestone.id}-title`
  const presentation = milestoneStatus[milestone.status]
  const activeDispute = !isCancelled && milestone.status === 'DISPUTED'
  return (
    <article className="card milestone-card" aria-labelledby={titleId}>
      <header className="detail-milestone-header">
        <div>
          <p className="detail-meta">Milestone {milestone.id + 1}</p>
          <h4 id={titleId}>{milestone.title}</h4>
        </div>
        <span className={`status-badge milestone-status status-${isCancelled ? 'cancelled' : presentation.tone}`}>
          {isCancelled ? 'Closed by agreement cancellation' : milestone.status}
        </span>
      </header>

      <div className="detail-milestone-amount">
        <p><span>Payment</span> <strong>{milestone.amountEth} ETH</strong></p>
        <p>{isCancelled ? 'The escrow refund was recorded at agreement level.' : presentation.note}</p>
      </div>

      <section className="detail-evidence" aria-labelledby={`evidence-${milestone.id}-title`}>
        <h5 id={`evidence-${milestone.id}-title`}>Evidence</h5>
        {milestone.evidenceCID.trim()
          ? <MilestoneEvidence evidenceCID={milestone.evidenceCID} />
          : <p className="field-hint">No evidence submitted yet.</p>}
      </section>

      {(activeDispute || milestone.disputeReason) && (
        <section className={`detail-dispute notice ${activeDispute ? 'notice-warning' : 'notice-neutral'}`}>
          <h5>{activeDispute ? 'Active dispute' : 'Historical dispute reason'}</h5>
          <p>{milestone.disputeReason || 'No dispute reason was recorded.'}</p>
        </section>
      )}

      {children && <div className="detail-milestone-action" inert={actionsDisabled}>{children}</div>}
    </article>
  )
}
