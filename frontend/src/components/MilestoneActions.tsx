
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
    const guidance = role === 'VISITOR' ? 'Only connected, verified agreement participants can act on this milestone.'
      : status === 'PENDING' ? 'Waiting for the freelancer to submit evidence.'
        : status === 'SUBMITTED' ? 'Waiting for the client to review the submitted evidence.'
          : 'Waiting for the arbiter to resolve the dispute.'
    return (
      <p className="field-hint">
        {guidance}
      </p>
    )
  }

  return (
    <div style={{ marginTop: 16 }}>
      <p className="field-hint">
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
          >
            {action}
          </button>
        ))}
      </div>

      <p className="field-hint">
        Actions will be enabled after contract integration.
      </p>
    </div>
  )
}

export default MilestoneActions
