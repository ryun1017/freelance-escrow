
import { mockAgreements } from '../data/mockAgreements'
import { mockMilestones } from '../data/mockMilestones'
import { useState } from 'react'
import MilestoneActions, {
  type DemoRole,
} from '../components/MilestoneActions'

interface AgreementDetailProps {
  agreementId: number
  onBack: () => void
}

function AgreementDetail({
  agreementId,
  onBack,
}: AgreementDetailProps) {
  const agreement = mockAgreements.find(
    (item) => item.id === agreementId
  )
  const [role, setRole] = useState<DemoRole>('CLIENT')

  const milestones = mockMilestones.filter(
    (item) => item.agreementId === agreementId
  )

  if (!agreement) {
    return (
      <section>
        <h2>Agreement not found</h2>
        <button onClick={onBack}>Back to Dashboard</button>
      </section>
    )
  }

  return (
    <section style={{ marginTop: 40, textAlign: 'left' }}>
      <button type="button" onClick={onBack}>
        ← Back to Dashboard
      </button>

      <h2>{agreement.title}</h2>
      <p>Status: {agreement.status}</p>
      <p>Freelancer: {agreement.freelancer}</p>
      <p>Total Escrow: {agreement.totalEth.toFixed(2)} ETH</p>
      <p>Total Released: {agreement.releasedEth.toFixed(2)} ETH</p>

      
<div style={{ margin: '24px 0' }}>
  <label htmlFor="demo-role">
    Demo Role:
  </label>

  <select
    id="demo-role"
    value={role}
    onChange={(e) => setRole(e.target.value as DemoRole)}
    style={{
      marginLeft: 12,
      padding: '8px 12px',
      borderRadius: 8,
      border: '1px solid #cbd5e1',
    }}
  >
        <option value="CLIENT">Client</option>
        <option value="FREELANCER">Freelancer</option>
        <option value="ARBITER">Arbiter</option>
        <option value="VISITOR">Visitor</option>
    </select>

    <p style={{ fontSize: 12, color: '#64748b' }}>
        Demo only. Roles are not verified on-chain.
    </p>
    </div>

      <h3>Milestones</h3>

      {milestones.map((milestone, index) => (
        <article
          key={milestone.id}
          style={{
            border: '1px solid #e2e8f0',
            borderRadius: 12,
            padding: 20,
            marginBottom: 16,
            backgroundColor: '#fff',
          }}
        >
          <h4>
            Milestone {index + 1}: {milestone.title}
          </h4>

          <p>Payment: {milestone.amountEth} ETH</p>
          <p>Status: {milestone.status}</p>

          {milestone.status === 'DISPUTED' &&
            milestone.disputeReason && (
              <p>
                Dispute Reason: {milestone.disputeReason}
              </p>
            )}
            <MilestoneActions milestone={milestone} role={role} />
        </article>
      ))}

      {milestones.length === 0 && (
        <p>No milestones found.</p>
      )}

      <p style={{ color: '#64748b', fontSize: 12 }}>
        Demo data only. No blockchain transactions are sent.
      </p>
    </section>
  )
}

export default AgreementDetail
