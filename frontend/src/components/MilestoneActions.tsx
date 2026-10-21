
import type { Milestone } from '../data/mockMilestones'

export type DemoRole =
  | 'CLIENT'
  | 'FREELANCER'
  | 'ARBITER'
  | 'VISITOR'

interface MilestoneActionsProps {
  milestone: Milestone
  role: DemoRole
}

function MilestoneActions({
  milestone,
  role,
}: MilestoneActionsProps) {
  const { status } = milestone
  const actions: string[] = []

  // Freelancer can submit or update evidence
  if (role === 'FREELANCER') {
    if (status === 'PENDING') {
      actions.push('Submit Evidence')
    }

    if (status === 'SUBMITTED') {
      actions.push('Update Evidence')
      actions.push('Raise Dispute')
    }
  }

  // Client can approve payment or raise a dispute
  if (role === 'CLIENT' && status === 'SUBMITTED') {
    actions.push('Approve & Pay')
    actions.push('Raise Dispute')
  }

  // Arbiter can resolve an active dispute
  if (role === 'ARBITER' && status === 'DISPUTED') {
    actions.push('Pay Freelancer')
    actions.push('Refund Client')
  }

  if (actions.length === 0) {
    return (
      <p style={{ fontSize: 13, color: '#64748b' }}>
        No actions available for this role and status.
      </p>
    )
  }

  return (
    <div style={{ marginTop: 16 }}>
      <p style={{ fontSize: 12, color: '#64748b' }}>
        Available Actions — Demo Only
      </p>

      <div style={{
        display: 'flex',
        gap: 8,
        flexWrap: 'wrap',
      }}>
        {actions.map((action) => (
          <button
            key={action}
            type="button"
            disabled
            title="Requires smart contract integration"
            style={{
              padding: '10px 14px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#f1f5f9',
              color: '#64748b',
              cursor: 'not-allowed',
            }}
          >
            {action}
          </button>
        ))}
      </div>

      <p style={{ fontSize: 12, color: '#64748b' }}>
        Actions will be enabled after contract integration.
      </p>
    </div>
  )
}

export default MilestoneActions
